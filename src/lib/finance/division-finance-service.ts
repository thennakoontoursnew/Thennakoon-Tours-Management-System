import { createClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActiveDivisionView, BusinessDivision } from '@/lib/divisions/division-config'
import { isMissingColumnError } from '@/lib/divisions/division-server'
import type {
  DualDivisionComparisonData,
  DivisionAccountTotals,
} from '@/components/finance/overall-division-summary-card'
import {
  getPeriodDateRange,
  getFinanceSummaryKPIs,
  getPaymentMethodBreakdown,
  getCustomerStatementLedger,
  getAccountsReceivableAging,
  type FinanceKPIs,
  type PaymentMethodBreakdown,
  type AgingBucketItem,
  type CustomerStatementItem,
} from './finance-service'
import {
  getDashboardKPIs,
  getRevenueSeries,
  getFleetStatus,
  getTodayOperations,
  getBookingCalendar,
  getDashboardAlerts,
  getRecentBookings,
  type KPIOverview,
  type RevenueSeriesPoint,
  type RevenueSummary,
  type TodayOperationsData,
  type DashboardAlert,
} from '@/lib/dashboard/dashboard-service'
import { toColomboDateOnly } from '@/lib/dashboard/calendar-utils'
import { getColomboDayBounds, getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import {
  getFleetAndBusinessAnalytics,
  type AnalyticsDashboardData,
  type ExpenseCategoryBreakdownItem,
  type MonthlyRevenueExpensePoint,
  type TopCustomerRow,
  type VehicleProfitabilityRow,
} from '@/lib/analytics/analytics-service'

function toNum(v: unknown): number {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

function inDateRange(dateStr: string | null | undefined, startStr?: string, endStr?: string): boolean {
  if (!startStr || !endStr) return true
  if (!dateStr) return false
  const day = String(dateStr).slice(0, 10)
  return day >= startStr && day <= endStr
}

function rowDiv(row: { business_division?: string | null }): BusinessDivision {
  return row.business_division === 'hiring' ? 'hiring' : 'rent_a_car'
}

/**
 * Computes isolated account totals for Rent-a-Car, Hiring (W/D), and Combined Company Totals.
 */
export async function getDualDivisionFinanceComparison(
  supabase: SupabaseClient,
  period: string = 'this_month'
): Promise<DualDivisionComparisonData> {
  const range = getPeriodDateRange(period)

  const runFetch = async (withDivisionCol: boolean) => {
    if (withDivisionCol) {
      return Promise.all([
        supabase
          .from('invoices')
          .select('grand_total, balance_due, exchange_rate, status, invoice_date, created_at, business_division')
          .neq('status', 'cancelled')
          .eq('is_archived', false),
        supabase
          .from('payments')
          .select('amount, exchange_rate, payment_date, status, business_division')
          .eq('status', 'completed'),
        supabase
          .from('expenses')
          .select('amount, net_balance, expense_date, status, business_division')
          .neq('status', 'cancelled'),
      ])
    }
    return Promise.all([
      supabase
        .from('invoices')
        .select('grand_total, balance_due, exchange_rate, status, invoice_date, created_at')
        .neq('status', 'cancelled')
        .eq('is_archived', false),
      supabase
        .from('payments')
        .select('amount, exchange_rate, payment_date, status')
        .eq('status', 'completed'),
      supabase
        .from('expenses')
        .select('amount, net_balance, expense_date, status')
        .neq('status', 'cancelled'),
    ])
  }

  let [invRes, payRes, expRes] = await runFetch(true)
  if (
    isMissingColumnError(invRes.error) ||
    isMissingColumnError(payRes.error) ||
    isMissingColumnError(expRes.error)
  ) {
    ;[invRes, payRes, expRes] = await runFetch(false)
  }

  const init = (): DivisionAccountTotals => ({
    invoiced: 0,
    collected: 0,
    expenses: 0,
    netProfit: 0,
    balanceDue: 0,
  })
  const rentACar = init()
  const hiring = init()

  const pickTarget = (div: BusinessDivision) => (div === 'hiring' ? hiring : rentACar)

  for (const inv of (invRes.data || []) as Array<Record<string, unknown>>) {
    const target = pickTarget(rowDiv(inv as { business_division?: string | null }))
    const rate = toNum(inv.exchange_rate) || 1
    const balLkr = toNum(inv.balance_due) * rate
    if (balLkr > 0) target.balanceDue += balLkr
    const dStr = (inv.invoice_date as string) || (inv.created_at as string)
    if (inDateRange(dStr, range.startStr, range.endStr)) {
      target.invoiced += toNum(inv.grand_total) * rate
    }
  }

  for (const pay of (payRes.data || []) as Array<Record<string, unknown>>) {
    const target = pickTarget(rowDiv(pay as { business_division?: string | null }))
    if (inDateRange(pay.payment_date as string, range.startStr, range.endStr)) {
      const rate = toNum(pay.exchange_rate) || 1
      target.collected += toNum(pay.amount) * rate
    }
  }

  for (const exp of (expRes.data || []) as Array<Record<string, unknown>>) {
    const target = pickTarget(rowDiv(exp as { business_division?: string | null }))
    if (inDateRange(exp.expense_date as string, range.startStr, range.endStr)) {
      const amt = exp.net_balance !== null && exp.net_balance !== undefined ? toNum(exp.net_balance) : toNum(exp.amount)
      target.expenses += Math.max(0, amt)
    }
  }

  rentACar.netProfit = rentACar.collected - rentACar.expenses
  hiring.netProfit = hiring.collected - hiring.expenses

  const combined: DivisionAccountTotals = {
    invoiced: rentACar.invoiced + hiring.invoiced,
    collected: rentACar.collected + hiring.collected,
    expenses: rentACar.expenses + hiring.expenses,
    netProfit: rentACar.netProfit + hiring.netProfit,
    balanceDue: rentACar.balanceDue + hiring.balanceDue,
  }

  return { rentACar, hiring, combined }
}

/**
 * Computes Finance Dashboard KPIs & reports scoped cleanly by divisionFilter.
 */
export async function getDivisionScopedFinanceSummary(
  supabase: SupabaseClient,
  period: string,
  divisionFilter: ActiveDivisionView
): Promise<FinanceKPIs> {
  if (divisionFilter === 'overall') {
    return getFinanceSummaryKPIs(supabase, period)
  }

  const todayStr = getColomboTodayString()
  const monthStart = `${todayStr.slice(0, 7)}-01`
  const range = getPeriodDateRange(period)

  const runFetch = async (withDiv: boolean) => {
    let invQ = supabase
      .from('invoices')
      .select('id, grand_total, amount_paid, balance_due, exchange_rate, status, invoice_date, created_at')
      .eq('is_archived', false)
    let payQ = supabase
      .from('payments')
      .select('id, amount, exchange_rate, payment_date, status')
      .eq('status', 'completed')
    let expQ = supabase
      .from('expenses')
      .select('id, amount, net_balance, expense_date, status')
      .neq('status', 'cancelled')

    if (withDiv) {
      invQ = invQ.eq('business_division', divisionFilter)
      payQ = payQ.eq('business_division', divisionFilter)
      expQ = expQ.eq('business_division', divisionFilter)
    }
    return Promise.all([invQ, payQ, expQ])
  }

  let [invRes, payRes, expRes] = await runFetch(true)
  if (
    isMissingColumnError(invRes.error) ||
    isMissingColumnError(payRes.error) ||
    isMissingColumnError(expRes.error)
  ) {
    if (divisionFilter === 'hiring') {
      return {
        todaysCollections: 0,
        thisMonthsCollections: 0,
        totalInvoiced: 0,
        totalCollected: 0,
        outstandingBalance: 0,
        overdueBalance: 0,
        totalExpenses: 0,
        netCashFlow: 0,
        depositsHeld: 0,
        collectionRate: 0,
        draftCount: 0,
        issuedCount: 0,
        partiallyPaidCount: 0,
        paidCount: 0,
        overdueCount: 0,
        cancelledCount: 0,
      }
    }
    ;[invRes, payRes, expRes] = await runFetch(false)
  }

  let todaysCollections = 0
  let thisMonthsCollections = 0
  let totalInvoiced = 0
  let totalCollected = 0
  let outstandingBalance = 0
  let overdueBalance = 0
  let totalExpenses = 0
  let draftCount = 0
  let issuedCount = 0
  let partiallyPaidCount = 0
  let paidCount = 0
  let overdueCount = 0
  let cancelledCount = 0

  for (const inv of (invRes.data || []) as Array<Record<string, unknown>>) {
    const st = String(inv.status || 'draft')
    if (st === 'draft') draftCount++
    else if (st === 'issued') issuedCount++
    else if (st === 'partially_paid') partiallyPaidCount++
    else if (st === 'paid') paidCount++
    else if (st === 'overdue') overdueCount++
    else if (st === 'cancelled') cancelledCount++

    if (st === 'cancelled') continue
    const rate = toNum(inv.exchange_rate) || 1
    const grandLkr = toNum(inv.grand_total) * rate
    const balLkr = toNum(inv.balance_due) * rate
    const dStr = (inv.invoice_date as string) || (inv.created_at as string)

    if (inDateRange(dStr, range.startStr, range.endStr)) {
      totalInvoiced += grandLkr
    }
    if (['issued', 'partially_paid', 'overdue'].includes(st) && balLkr > 0) {
      outstandingBalance += balLkr
    }
    if (st === 'overdue' && balLkr > 0) {
      overdueBalance += balLkr
    }
  }

  for (const pay of (payRes.data || []) as Array<Record<string, unknown>>) {
    const rate = toNum(pay.exchange_rate) || 1
    const amtLkr = toNum(pay.amount) * rate
    const dayStr = String(pay.payment_date || '').slice(0, 10)
    if (dayStr === todayStr) todaysCollections += amtLkr
    if (dayStr >= monthStart) thisMonthsCollections += amtLkr
    if (inDateRange(dayStr, range.startStr, range.endStr)) {
      totalCollected += amtLkr
    }
  }

  for (const exp of (expRes.data || []) as Array<Record<string, unknown>>) {
    const dStr = String(exp.expense_date || '').slice(0, 10)
    if (inDateRange(dStr, range.startStr, range.endStr)) {
      const amt = exp.net_balance !== null && exp.net_balance !== undefined ? toNum(exp.net_balance) : toNum(exp.amount)
      totalExpenses += Math.max(0, amt)
    }
  }

  const netCashFlow = totalCollected - totalExpenses
  const collectionRate = totalInvoiced > 0 ? Math.min(100, Number(((totalCollected / totalInvoiced) * 100).toFixed(1))) : 0

  return {
    todaysCollections,
    thisMonthsCollections,
    totalInvoiced,
    totalCollected,
    outstandingBalance,
    overdueBalance,
    totalExpenses,
    netCashFlow,
    depositsHeld: 0,
    collectionRate,
    draftCount,
    issuedCount,
    partiallyPaidCount,
    paidCount,
    overdueCount,
    cancelledCount,
  }
}

export async function getDivisionScopedPaymentMethods(
  supabase: SupabaseClient,
  period: string,
  divisionFilter: ActiveDivisionView
): Promise<PaymentMethodBreakdown[]> {
  if (divisionFilter === 'overall') {
    return getPaymentMethodBreakdown(supabase, period)
  }

  const range = getPeriodDateRange(period)
  let res = await supabase
    .from('payments')
    .select('amount, exchange_rate, payment_method, payment_date, status')
    .eq('status', 'completed')
    .eq('business_division', divisionFilter)

  if (isMissingColumnError(res.error)) {
    if (divisionFilter === 'hiring') return []
    res = await supabase
      .from('payments')
      .select('amount, exchange_rate, payment_method, payment_date, status')
      .eq('status', 'completed')
  }

  const labels: Record<string, string> = {
    cash: 'Cash',
    bank_transfer: 'Bank Transfer',
    card: 'Card Payment',
    online: 'Online Transfer',
    cheque: 'Cheque',
    other: 'Other',
  }
  const map = new Map<string, { amount: number; count: number }>()
  let total = 0

  for (const row of (res.data || []) as Array<Record<string, unknown>>) {
    if (!inDateRange(row.payment_date as string, range.startStr, range.endStr)) continue
    const method = String(row.payment_method || 'other').toLowerCase()
    const amtLkr = toNum(row.amount) * (toNum(row.exchange_rate) || 1)
    total += amtLkr
    const cur = map.get(method) || { amount: 0, count: 0 }
    cur.amount += amtLkr
    cur.count += 1
    map.set(method, cur)
  }

  return Array.from(map.entries())
    .map(([method, stats]) => ({
      method,
      methodLabel: labels[method] || method.replace(/_/g, ' ').toUpperCase(),
      amount: stats.amount,
      count: stats.count,
      percentage: total > 0 ? Number(((stats.amount / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
}

export async function getDivisionScopedAgingReport(
  supabase: SupabaseClient,
  divisionFilter: ActiveDivisionView
) {
  if (divisionFilter === 'overall') {
    return getAccountsReceivableAging(supabase)
  }

  const todayStr = getColomboTodayString()
  let res = await supabase
    .from('invoices')
    .select('id, customer_id, invoice_number, due_date, grand_total, balance_due, exchange_rate, status, customer:customers(id, full_name)')
    .in('status', ['issued', 'partially_paid', 'overdue'])
    .gt('balance_due', 0)
    .eq('is_archived', false)
    .eq('business_division', divisionFilter)

  if (isMissingColumnError(res.error)) {
    if (divisionFilter === 'hiring') {
      return {
        summary: { notDue: 0, bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0, totalOutstanding: 0 },
        items: [] as AgingBucketItem[],
      }
    }
    res = await supabase
      .from('invoices')
      .select('id, customer_id, invoice_number, due_date, grand_total, balance_due, exchange_rate, status, customer:customers(id, full_name)')
      .in('status', ['issued', 'partially_paid', 'overdue'])
      .gt('balance_due', 0)
      .eq('is_archived', false)
  }

  const summary = { notDue: 0, bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0, totalOutstanding: 0 }
  const items: AgingBucketItem[] = []
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`)

  for (const inv of (res.data || []) as Array<Record<string, unknown>>) {
    const rate = toNum(inv.exchange_rate) || 1
    const balLkr = toNum(inv.balance_due) * rate
    const invLkr = toNum(inv.grand_total) * rate
    const dueStr = String(inv.due_date || todayStr).slice(0, 10)
    const dueMs = Date.parse(`${dueStr}T00:00:00Z`)
    const daysOverdue = Number.isFinite(dueMs) ? Math.max(0, Math.floor((todayMs - dueMs) / 86_400_000)) : 0
    const cust = Array.isArray(inv.customer) ? inv.customer[0] : inv.customer
    const custName = (cust as { full_name?: string } | null)?.full_name || 'N/A'

    let bucket: AgingBucketItem['bucket'] = 'not_due'
    if (daysOverdue === 0) summary.notDue += balLkr
    else if (daysOverdue <= 30) {
      bucket = '0_30'
      summary.bucket0_30 += balLkr
    } else if (daysOverdue <= 60) {
      bucket = '31_60'
      summary.bucket31_60 += balLkr
    } else if (daysOverdue <= 90) {
      bucket = '61_90'
      summary.bucket61_90 += balLkr
    } else {
      bucket = '90_plus'
      summary.bucket90Plus += balLkr
    }
    summary.totalOutstanding += balLkr

    items.push({
      id: String(inv.id),
      invoiceNumber: String(inv.invoice_number || ''),
      customerName: custName,
      customerId: String(inv.customer_id || (cust as { id?: string } | null)?.id || ''),
      dueDate: dueStr,
      daysOverdue,
      invoiceAmount: invLkr,
      balanceDue: balLkr,
      bucket,
    })
  }

  return { summary, items: items.sort((a, b) => b.daysOverdue - a.daysOverdue) }
}

export async function getDivisionScopedCustomerStatement(
  supabase: SupabaseClient,
  customerId: string,
  divisionFilter: ActiveDivisionView
) {
  if (divisionFilter === 'overall') {
    return getCustomerStatementLedger(supabase, customerId)
  }

  const [custRes, invRes, payRes] = await Promise.all([
    supabase.from('customers').select('*').eq('id', customerId).maybeSingle(),
    supabase
      .from('invoices')
      .select('id, invoice_number, invoice_date, grand_total, balance_due, exchange_rate, status')
      .eq('customer_id', customerId)
      .neq('status', 'cancelled')
      .eq('business_division', divisionFilter),
    supabase
      .from('payments')
      .select('id, payment_number, payment_date, amount, exchange_rate, payment_method, allocation_label, status')
      .eq('customer_id', customerId)
      .eq('status', 'completed')
      .eq('business_division', divisionFilter),
  ])

  const customer = custRes.data
  if (!customer) return undefined
  if (isMissingColumnError(invRes.error) || isMissingColumnError(payRes.error)) {
    if (divisionFilter === 'hiring') {
      return { customer, totalInvoiced: 0, totalCollected: 0, outstandingBalance: 0, overdueBalance: 0, items: [] as CustomerStatementItem[] }
    }
    return getCustomerStatementLedger(supabase, customerId)
  }

  const rawItems: Array<{ date: string; type: 'invoice' | 'payment'; id: string; reference: string; description: string; debit: number; credit: number }> = []
  let totalInvoiced = 0
  let totalCollected = 0
  let outstandingBalance = 0
  let overdueBalance = 0

  for (const inv of (invRes.data || []) as Array<Record<string, unknown>>) {
    const rate = toNum(inv.exchange_rate) || 1
    const amt = toNum(inv.grand_total) * rate
    const bal = toNum(inv.balance_due) * rate
    totalInvoiced += amt
    if (['issued', 'partially_paid', 'overdue'].includes(String(inv.status))) outstandingBalance += bal
    if (inv.status === 'overdue') overdueBalance += bal
    rawItems.push({
      id: String(inv.id),
      date: String(inv.invoice_date || '').slice(0, 10),
      type: 'invoice',
      reference: String(inv.invoice_number || ''),
      description: 'Commercial Invoice',
      debit: amt,
      credit: 0,
    })
  }

  for (const pay of (payRes.data || []) as Array<Record<string, unknown>>) {
    const rate = toNum(pay.exchange_rate) || 1
    const amt = toNum(pay.amount) * rate
    totalCollected += amt
    rawItems.push({
      id: String(pay.id),
      date: String(pay.payment_date || '').slice(0, 10),
      type: 'payment',
      reference: String(pay.payment_number || 'PAY'),
      description: String(pay.allocation_label || pay.payment_method || 'Payment Received'),
      debit: 0,
      credit: amt,
    })
  }

  rawItems.sort((a, b) => a.date.localeCompare(b.date))
  let running = 0
  const items: CustomerStatementItem[] = rawItems.map((it) => {
    running += it.debit - it.credit
    return { ...it, runningBalance: running }
  })

  return { customer, totalInvoiced, totalCollected, outstandingBalance, overdueBalance, items }
}

/**
 * Computes Main Dashboard data scoped cleanly to divisionFilter (Rent-a-Car, Hiring, or Overall).
 */
export async function getDivisionScopedDashboardBundle(
  userRole: string,
  divisionFilter: ActiveDivisionView
): Promise<{
  kpis: KPIOverview
  revenueData: { series: RevenueSeriesPoint[]; summary: RevenueSummary }
  fleetData: { items: Awaited<ReturnType<typeof getFleetStatus>>['items']; totalFleet: number }
  operationsData: TodayOperationsData
  calendarEvents: Awaited<ReturnType<typeof getBookingCalendar>>
  alertsData: DashboardAlert[]
  recentBookings: Awaited<ReturnType<typeof getRecentBookings>>
}> {
  const supabase = await createClient()

  if (divisionFilter === 'overall') {
    const [kpis, revenueData, fleetData, operationsData, calendarEvents, alertsData, recentBookings] =
      await Promise.all([
        getDashboardKPIs(userRole),
        getRevenueSeries('30d'),
        getFleetStatus(),
        getTodayOperations(),
        getBookingCalendar(),
        getDashboardAlerts(),
        getRecentBookings(5),
      ])
    return { kpis, revenueData, fleetData, operationsData, calendarEvents, alertsData, recentBookings }
  }

  const todayStr = getColomboTodayString()
  const todayBounds = getColomboDayBounds(todayStr)
  const isFinanceAuthorized = ['owner', 'admin', 'manager', 'finance_staff'].includes(userRole)

  const [
    fleetData,
    calendarEvents,
    bookingsRes,
    vehiclesCountRes,
    customersCountRes,
    driversCountRes,
    invoicesRes,
    paymentsRes,
  ] = await Promise.all([
    getFleetStatus(),
    getBookingCalendar(),
    supabase
      .from('bookings')
      .select(
        'id, booking_number, rental_start_at, rental_end_at, pickup_location, dropoff_location, grand_total, status, created_at, customer:customers(full_name), booking_vehicles(driver_id, vehicle:vehicles(vehicle_name, registration_number), driver:drivers(full_name))'
      )
      .eq('is_archived', false)
      .eq('business_division', divisionFilter)
      .order('created_at', { ascending: false }),
    supabase.from('vehicles').select('id, status').eq('is_archived', false),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('is_archived', false),
    supabase.from('drivers').select('id', { count: 'exact', head: true }).eq('is_archived', false),
    isFinanceAuthorized
      ? supabase
          .from('invoices')
          .select('id, invoice_number, grand_total, balance_due, exchange_rate, status, invoice_date, created_at, customer:customers(full_name)')
          .eq('is_archived', false)
          .neq('status', 'cancelled')
          .eq('business_division', divisionFilter)
      : Promise.resolve({ data: [], error: null }),
    isFinanceAuthorized
      ? supabase
          .from('payments')
          .select('amount, exchange_rate, payment_date, status')
          .eq('status', 'completed')
          .eq('business_division', divisionFilter)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (
    isMissingColumnError(bookingsRes.error) ||
    isMissingColumnError(invoicesRes.error) ||
    isMissingColumnError(paymentsRes.error)
  ) {
    if (divisionFilter === 'rent_a_car') {
      return getDivisionScopedDashboardBundle(userRole, 'overall')
    }
    // Empty Hiring before migration is applied
    return {
      kpis: {
        totalRevenue: 0,
        monthRevenue: 0,
        revenueGrowthPct: null,
        activeBookingsCount: 0,
        todayPickupsCount: 0,
        availableVehiclesCount: fleetData.items.find((i) => i.status === 'available')?.count || 0,
        totalFleetCount: fleetData.totalFleet,
        outstandingBalance: 0,
        overdueBalance: 0,
        totalCustomersCount: customersCountRes.count || 0,
        activeDriversCount: driversCountRes.count || 0,
      },
      revenueData: {
        series: [],
        summary: { totalInvoiced: 0, totalCollected: 0, outstanding: 0, collectionRate: 0 },
      },
      fleetData,
      operationsData: { pickups: [], returns: [], activeTrips: [], driverMissing: [] },
      calendarEvents,
      alertsData: [],
      recentBookings: [],
    }
  }

  const vehiclesList = (vehiclesCountRes.data || []) as Array<{ status?: string }>
  const availableVehiclesCount = vehiclesList.filter(
    (v) => v.status === 'available' || v.status === 'available_on_call'
  ).length

  const bookings = (bookingsRes.data || []) as Array<Record<string, unknown>>
  const activeStatuses = new Set(['pending', 'confirmed', 'ready', 'in_progress', 'on_trip'])
  const activeBookingsCount = bookings.filter((b) => activeStatuses.has(String(b.status))).length

  const pickups: TodayOperationsData['pickups'] = []
  const returns: TodayOperationsData['returns'] = []
  const activeTrips: TodayOperationsData['activeTrips'] = []
  const driverMissing: TodayOperationsData['driverMissing'] = []

  const toOpRow = (b: Record<string, unknown>) => {
    const cust = Array.isArray(b.customer) ? b.customer[0] : b.customer
    const bvs = Array.isArray(b.booking_vehicles) ? b.booking_vehicles : []
    const bv0 = bvs[0] as Record<string, unknown> | undefined
    const vObj = bv0 ? (Array.isArray(bv0.vehicle) ? bv0.vehicle[0] : bv0.vehicle) : null
    const dObj = bv0 ? (Array.isArray(bv0.driver) ? bv0.driver[0] : bv0.driver) : null
    return {
      id: String(b.id),
      booking_number: String(b.booking_number || ''),
      customer_name: String((cust as { full_name?: string } | null)?.full_name || 'N/A'),
      vehicle_name: vObj
        ? `${(vObj as { vehicle_name?: string }).vehicle_name || ''} (${(vObj as { registration_number?: string }).registration_number || ''})`
        : 'Vehicle Unassigned',
      start_date: toColomboDateOnly(b.rental_start_at as string),
      end_date: toColomboDateOnly(b.rental_end_at as string),
      pickup_location: String(b.pickup_location || 'Colombo HQ'),
      dropoff_location: String(b.dropoff_location || 'Colombo HQ'),
      driver_name: String((dObj as { full_name?: string } | null)?.full_name || 'Not assigned'),
      status: String(b.status || 'pending'),
    }
  }

  for (const b of bookings) {
    const sAt = String(b.rental_start_at || '')
    const eAt = String(b.rental_end_at || '')
    if (sAt >= todayBounds.startIso && sAt <= todayBounds.endIso) {
      pickups.push(toOpRow(b))
      const bvs = Array.isArray(b.booking_vehicles) ? (b.booking_vehicles as Array<{ driver_id?: string | null }>) : []
      if (bvs.some((bv) => !bv.driver_id)) {
        driverMissing.push({ ...toOpRow(b), driver_name: 'DRIVER MISSING' })
      }
    }
    if (eAt >= todayBounds.startIso && eAt <= todayBounds.endIso) returns.push(toOpRow(b))
    if (sAt <= todayBounds.endIso && eAt >= todayBounds.startIso) activeTrips.push(toOpRow(b))
  }

  const invoices = (invoicesRes.data || []) as Array<Record<string, unknown>>
  const payments = (paymentsRes.data || []) as Array<Record<string, unknown>>

  let totalRevenue = 0
  let monthRevenue = 0
  let totalInvoiced = 0
  let outstandingBalance = 0
  let overdueBalance = 0
  const alertsData: DashboardAlert[] = []
  const monthPrefix = todayStr.slice(0, 7)

  for (const p of payments) {
    const amt = toNum(p.amount) * (toNum(p.exchange_rate) || 1)
    totalRevenue += amt
    if (String(p.payment_date || '').slice(0, 7) === monthPrefix) {
      monthRevenue += amt
    }
  }

  for (const inv of invoices) {
    const rate = toNum(inv.exchange_rate) || 1
    totalInvoiced += toNum(inv.grand_total) * rate
    const bal = toNum(inv.balance_due) * rate
    if (['issued', 'partially_paid', 'overdue'].includes(String(inv.status)) && bal > 0) {
      outstandingBalance += bal
    }
    if (inv.status === 'overdue' && bal > 0) {
      overdueBalance += bal
      const cust = Array.isArray(inv.customer) ? inv.customer[0] : inv.customer
      if (alertsData.length < 5) {
        alertsData.push({
          id: `overdue-${inv.id}`,
          priority: 'warning',
          title: `Overdue Invoice (${inv.invoice_number})`,
          description: `LKR ${bal.toLocaleString()} outstanding from ${(cust as { full_name?: string } | null)?.full_name || 'Customer'}.`,
          invoiceId: String(inv.id),
        })
      }
    }
  }

  const dayMap = new Map<string, { invoiced: number; collected: number }>()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)
    dayMap.set(d, { invoiced: 0, collected: 0 })
  }
  for (const inv of invoices) {
    const d = String(inv.invoice_date || inv.created_at || '').slice(0, 10)
    const pt = dayMap.get(d)
    if (pt) pt.invoiced += toNum(inv.grand_total) * (toNum(inv.exchange_rate) || 1)
  }
  for (const pay of payments) {
    const d = String(pay.payment_date || '').slice(0, 10)
    const pt = dayMap.get(d)
    if (pt) pt.collected += toNum(pay.amount) * (toNum(pay.exchange_rate) || 1)
  }
  const series: RevenueSeriesPoint[] = Array.from(dayMap.entries()).map(([date, vals]) => ({
    date,
    label: date.slice(5),
    invoiced: vals.invoiced,
    collected: vals.collected,
  }))
  const collectionRate = totalInvoiced > 0 ? Math.min(100, Number(((totalRevenue / totalInvoiced) * 100).toFixed(1))) : 0

  const recentBookings = bookings.slice(0, 5).map((b) => {
    const op = toOpRow(b)
    return {
      id: op.id,
      booking_number: op.booking_number,
      customer_name: op.customer_name,
      vehicle_name: op.vehicle_name,
      rental_start_date: op.start_date,
      rental_end_date: op.end_date,
      grand_total: toNum(b.grand_total),
      status: op.status,
      created_at: String(b.created_at || ''),
    }
  })

  return {
    kpis: {
      totalRevenue,
      monthRevenue,
      revenueGrowthPct: null,
      activeBookingsCount,
      todayPickupsCount: pickups.length,
      availableVehiclesCount,
      totalFleetCount: vehiclesList.length,
      outstandingBalance,
      overdueBalance,
      totalCustomersCount: customersCountRes.count || 0,
      activeDriversCount: driversCountRes.count || 0,
    },
    revenueData: {
      series,
      summary: {
        totalInvoiced,
        totalCollected: totalRevenue,
        outstanding: outstandingBalance,
        collectionRate,
      },
    },
    fleetData,
    operationsData: { pickups, returns, activeTrips, driverMissing },
    calendarEvents,
    alertsData,
    recentBookings,
  }
}

/**
 * Computes Analytics & Charts scoped cleanly to divisionFilter (Rent-a-Car, Hiring, or Overall).
 */
export async function getDivisionScopedAnalytics(
  supabase: SupabaseClient,
  period: string,
  divisionFilter: ActiveDivisionView
): Promise<AnalyticsDashboardData> {
  if (divisionFilter === 'overall') {
    return getFleetAndBusinessAnalytics(supabase, period)
  }

  const baseOverall = await getFleetAndBusinessAnalytics(supabase, period)
  const range = getPeriodDateRange(period)

  const [agreementsRes, bookingsRes, quotationsRes, invoicesRes, paymentsRes, expensesRes, bookingVehiclesRes] =
    await Promise.all([
      supabase
        .from('rental_agreements')
        .select('id, status, booking_id, agreement_date, created_at')
        .eq('business_division', divisionFilter),
      supabase
        .from('bookings')
        .select('id, status, booking_date, grand_total, created_at')
        .eq('is_archived', false)
        .eq('business_division', divisionFilter),
      supabase
        .from('quotations')
        .select('id, status, quotation_date, created_at')
        .eq('is_archived', false)
        .eq('business_division', divisionFilter),
      supabase
        .from('invoices')
        .select('id, customer_id, grand_total, exchange_rate, status, invoice_date, created_at, customer:customers(full_name, customer_type)')
        .neq('status', 'cancelled')
        .eq('is_archived', false)
        .eq('business_division', divisionFilter),
      supabase
        .from('payments')
        .select('amount, payment_date, exchange_rate, status')
        .eq('status', 'completed')
        .eq('business_division', divisionFilter),
      supabase
        .from('expenses')
        .select('category, amount, net_balance, expense_date, status')
        .neq('status', 'cancelled')
        .eq('business_division', divisionFilter),
      supabase
        .from('booking_vehicles')
        .select('vehicle_id, booking_id, vehicle_rate, rental_start_at, status, booking:bookings!inner(business_division)')
        .eq('booking.business_division', divisionFilter),
    ])

  if (
    isMissingColumnError(bookingsRes.error) ||
    isMissingColumnError(invoicesRes.error) ||
    isMissingColumnError(paymentsRes.error)
  ) {
    if (divisionFilter === 'rent_a_car') return baseOverall
    return {
      ...baseOverall,
      fleet: { ...baseOverall.fleet, activeAgreementsCount: 0 },
      bookingsFunnel: {
        quotationsTotal: 0,
        quotationsAccepted: 0,
        bookingsTotal: 0,
        bookingsConfirmedOrActive: 0,
        bookingsCompleted: 0,
        agreementsTotal: 0,
        conversionRatePct: 0,
      },
      customers: { ...baseOverall.customers, topCustomers: [] },
      monthlyTrend: baseOverall.monthlyTrend.map((pt) => ({ ...pt, revenue: 0, expenses: 0, net: 0 })),
      expenseBreakdown: [],
    }
  }

  const agreements = (agreementsRes.data || []) as Array<Record<string, unknown>>
  const bookings = (bookingsRes.data || []) as Array<Record<string, unknown>>
  const quotations = (quotationsRes.data || []) as Array<Record<string, unknown>>
  const invoices = (invoicesRes.data || []) as Array<Record<string, unknown>>
  const payments = (paymentsRes.data || []) as Array<Record<string, unknown>>
  const expenses = (expensesRes.data || []) as Array<Record<string, unknown>>
  const bVehicles = (bookingVehiclesRes.data || []) as Array<Record<string, unknown>>

  const pQuotes = quotations.filter((q) => inDateRange((q.quotation_date || q.created_at) as string, range.startStr, range.endStr))
  const pBookings = bookings.filter((b) => inDateRange((b.booking_date || b.created_at) as string, range.startStr, range.endStr))
  const pAgreements = agreements.filter((a) => inDateRange((a.agreement_date || a.created_at) as string, range.startStr, range.endStr))

  const quotationsTotal = pQuotes.length
  const quotationsAccepted = pQuotes.filter((q) => q.status === 'accepted' || q.status === 'converted').length
  const trendMap = new Map<string, MonthlyRevenueExpensePoint>(
    baseOverall.monthlyTrend.map((pt) => [pt.monthKey, { ...pt, revenue: 0, expenses: 0, net: 0 }])
  )
  for (const p of payments) {
    const pt = trendMap.get(String(p.payment_date || '').slice(0, 7))
    if (pt) pt.revenue += toNum(p.amount) * (toNum(p.exchange_rate) || 1)
  }
  for (const e of expenses) {
    const pt = trendMap.get(String(e.expense_date || '').slice(0, 7))
    if (pt) pt.expenses += toNum(e.net_balance ?? e.amount)
  }
  const monthlyTrend = Array.from(trendMap.values()).map((pt) => ({ ...pt, net: pt.revenue - pt.expenses }))

  const pExpenses = expenses.filter((e) => inDateRange(e.expense_date as string, range.startStr, range.endStr))
  const catMap = new Map<string, { amount: number; count: number }>()
  let expTotal = 0
  for (const e of pExpenses) {
    const cat = String(e.category || 'other').toLowerCase()
    const amt = toNum(e.net_balance ?? e.amount)
    expTotal += amt
    const cur = catMap.get(cat) || { amount: 0, count: 0 }
    cur.amount += amt
    cur.count += 1
    catMap.set(cat, cur)
  }
  const expenseBreakdown: ExpenseCategoryBreakdownItem[] = Array.from(catMap.entries())
    .map(([category, st]) => ({
      category,
      label: category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      amount: st.amount,
      count: st.count,
      percentage: expTotal > 0 ? Math.round((st.amount / expTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  const custMap = new Map<string, TopCustomerRow>()
  for (const inv of invoices) {
    if (!inDateRange((inv.invoice_date || inv.created_at) as string, range.startStr, range.endStr)) continue
    const cid = String(inv.customer_id || '')
    if (!cid) continue
    const custObj = Array.isArray(inv.customer) ? inv.customer[0] : inv.customer
    const cur = custMap.get(cid) || {
      customerId: cid,
      fullName: String((custObj as { full_name?: string } | null)?.full_name || 'Customer'),
      customerType: String((custObj as { customer_type?: string } | null)?.customer_type || 'individual'),
      totalBilled: 0,
      invoicesCount: 0,
    }
    cur.totalBilled += toNum(inv.grand_total) * (toNum(inv.exchange_rate) || 1)
    cur.invoicesCount += 1
    custMap.set(cid, cur)
  }

  const divRevByVeh = new Map<string, { trips: number; rev: number }>()
  for (const bv of bVehicles) {
    if (bv.status === 'cancelled') continue
    if (!inDateRange(bv.rental_start_at as string, range.startStr, range.endStr)) continue
    const vid = String(bv.vehicle_id || '')
    if (!vid) continue
    const cur = divRevByVeh.get(vid) || { trips: 0, rev: 0 }
    cur.trips += 1
    cur.rev += toNum(bv.vehicle_rate)
    divRevByVeh.set(vid, cur)
  }

  const vehicleProfitability: VehicleProfitabilityRow[] = baseOverall.vehicleProfitability.map((row) => {
    const dv = divRevByVeh.get(row.vehicleId)
    const rev = dv ? dv.rev : 0
    return {
      ...row,
      tripsCount: dv ? dv.trips : 0,
      revenue: rev,
      netContribution: rev - row.fuelCost - row.maintenanceCost,
    }
  })

  return {
    fleet: {
      ...baseOverall.fleet,
      activeAgreementsCount: agreements.filter((a) => ['active', 'extended', 'signed'].includes(String(a.status))).length,
    },
    bookingsFunnel: {
      quotationsTotal,
      quotationsAccepted,
      bookingsTotal: pBookings.length,
      bookingsConfirmedOrActive: pBookings.filter((b) => ['confirmed', 'in_progress', 'active'].includes(String(b.status))).length,
      bookingsCompleted: pBookings.filter((b) => b.status === 'completed').length,
      agreementsTotal: pAgreements.length,
      conversionRatePct: quotationsTotal > 0 ? Math.round((quotationsAccepted / quotationsTotal) * 100) : 0,
    },
    customers: {
      totalCustomers: baseOverall.customers.totalCustomers,
      newCustomersInPeriod: baseOverall.customers.newCustomersInPeriod,
      topCustomers: Array.from(custMap.values()).sort((a, b) => b.totalBilled - a.totalBilled).slice(0, 5),
    },
    monthlyTrend,
    expenseBreakdown,
    vehicleProfitability,
  }
}
