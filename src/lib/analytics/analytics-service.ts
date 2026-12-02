import type { SupabaseClient } from '@supabase/supabase-js'
import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { getPeriodDateRange } from '@/lib/finance/finance-service'

export interface MonthlyRevenueExpensePoint {
  monthKey: string
  label: string
  revenue: number
  expenses: number
  net: number
}

export interface ExpenseCategoryBreakdownItem {
  category: string
  label: string
  amount: number
  count: number
  percentage: number
}

export interface VehicleProfitabilityRow {
  vehicleId: string
  vehicleName: string
  registrationNumber: string
  ownershipType: string
  status: string
  tripsCount: number
  revenue: number
  fuelCost: number
  fuelLiters: number
  maintenanceCost: number
  netContribution: number
}

export interface TopCustomerRow {
  customerId: string
  fullName: string
  customerType: string
  totalBilled: number
  invoicesCount: number
}

export interface AnalyticsDashboardData {
  fleet: {
    totalActiveFleet: number
    currentlyOnTrip: number
    maintenanceCount: number
    availableCount: number
    utilizationPct: number
    activeAgreementsCount: number
    totalFuelCostPeriod: number
    totalFuelLitersPeriod: number
    avgFleetKmPerLiter: number
  }
  bookingsFunnel: {
    quotationsTotal: number
    quotationsAccepted: number
    bookingsTotal: number
    bookingsConfirmedOrActive: number
    bookingsCompleted: number
    agreementsTotal: number
    conversionRatePct: number
  }
  customers: {
    totalCustomers: number
    newCustomersInPeriod: number
    topCustomers: TopCustomerRow[]
  }
  monthlyTrend: MonthlyRevenueExpensePoint[]
  expenseBreakdown: ExpenseCategoryBreakdownItem[]
  vehicleProfitability: VehicleProfitabilityRow[]
}

interface VehicleRow {
  id: string
  vehicle_name: string
  registration_number: string
  status: string
  ownership_type: string | null
  daily_rate: number | null
}

interface AgreementRow {
  id: string
  status: string
  booking_id: string | null
  agreement_date: string | null
  rental_start_at: string | null
  rental_end_at: string | null
  created_at: string
}

interface BookingRow {
  id: string
  status: string
  booking_date: string | null
  grand_total: number | null
  created_at: string
}

interface QuotationRow {
  id: string
  status: string
  quotation_date: string | null
  created_at: string
}

interface CustomerRow {
  id: string
  full_name: string
  customer_type: string | null
  created_at: string
}

interface InvoiceRow {
  id: string
  customer_id: string
  grand_total: number | null
  exchange_rate: number | null
  status: string
  invoice_date: string | null
  created_at: string
}

interface InvoiceItemRow {
  vehicle_id: string | null
  line_total: number | null
  invoice:
    | {
        status?: string
        exchange_rate?: number | null
        invoice_date?: string | null
        created_at?: string
      }
    | Array<{
        status?: string
        exchange_rate?: number | null
        invoice_date?: string | null
        created_at?: string
      }>
    | null
}

interface BookingVehicleRow {
  vehicle_id: string
  booking_id: string
  vehicle_rate: number | null
  rental_start_at: string | null
  rental_end_at: string | null
  status: string
}

interface FuelLogRow {
  vehicle_id: string
  log_date: string | null
  liters: number | null
  total_cost: number | null
  km_since_last_refuel: number | null
  km_per_liter: number | null
}

interface MaintenanceTaskRow {
  vehicle_id: string
  total_cost: number | null
  completion_date: string | null
  scheduled_date: string | null
  status: string
}

interface PaymentRow {
  amount: number | null
  payment_date: string | null
  exchange_rate: number | null
  status: string
}

interface ExpenseRow {
  category: string | null
  amount: number | null
  expense_date: string | null
  status: string
}

function getLastNMonthKeys(count: number): Array<{ monthKey: string; label: string }> {
  const todayStr = getColomboTodayString()
  const baseYear = parseInt(todayStr.slice(0, 4), 10)
  const baseMonth = parseInt(todayStr.slice(5, 7), 10)
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const result: Array<{ monthKey: string; label: string }> = []

  for (let i = count - 1; i >= 0; i--) {
    let m = baseMonth - i
    let y = baseYear
    while (m <= 0) {
      m += 12
      y -= 1
    }
    const mm = String(m).padStart(2, '0')
    result.push({
      monthKey: `${y}-${mm}`,
      label: `${monthNames[m - 1]} ${String(y).slice(2)}`,
    })
  }
  return result
}

function inDateRange(dateStr: string | null | undefined, startStr?: string, endStr?: string): boolean {
  if (!startStr || !endStr) return true
  if (!dateStr) return false
  const day = String(dateStr).slice(0, 10)
  return day >= startStr && day <= endStr
}

export async function getFleetAndBusinessAnalytics(
  supabase: SupabaseClient,
  period: string = 'this_month'
): Promise<AnalyticsDashboardData> {
  const range = getPeriodDateRange(period)
  const monthBuckets = getLastNMonthKeys(6)
  const trendStartStr = `${monthBuckets[0].monthKey}-01`

  const [
    vehiclesRes,
    agreementsRes,
    bookingsRes,
    quotationsRes,
    customersRes,
    invoicesRes,
    invoiceItemsRes,
    bookingVehiclesRes,
    fuelLogsRes,
    maintenanceRes,
    paymentsTrendRes,
    expensesAllRes,
  ] = await Promise.all([
    supabase
      .from('vehicles')
      .select('id, vehicle_name, registration_number, status, ownership_type, daily_rate')
      .eq('is_archived', false),
    supabase
      .from('rental_agreements')
      .select('id, status, booking_id, agreement_date, rental_start_at, rental_end_at, created_at'),
    supabase
      .from('bookings')
      .select('id, status, booking_date, grand_total, created_at')
      .eq('is_archived', false),
    supabase
      .from('quotations')
      .select('id, status, quotation_date, created_at')
      .eq('is_archived', false),
    supabase
      .from('customers')
      .select('id, full_name, customer_type, created_at')
      .eq('is_archived', false),
    supabase
      .from('invoices')
      .select('id, customer_id, grand_total, exchange_rate, status, invoice_date, created_at')
      .neq('status', 'cancelled')
      .eq('is_archived', false),
    supabase
      .from('invoice_items')
      .select('vehicle_id, line_total, invoice:invoices(status, exchange_rate, invoice_date, created_at)')
      .not('vehicle_id', 'is', null),
    supabase
      .from('booking_vehicles')
      .select('vehicle_id, booking_id, vehicle_rate, rental_start_at, rental_end_at, status'),
    supabase
      .from('fuel_logs')
      .select('vehicle_id, log_date, liters, total_cost, km_since_last_refuel, km_per_liter'),
    supabase
      .from('maintenance_tasks')
      .select('vehicle_id, total_cost, completion_date, scheduled_date, status'),
    supabase
      .from('payments')
      .select('amount, payment_date, exchange_rate, status')
      .eq('status', 'completed')
      .gte('payment_date', `${trendStartStr}T00:00:00.000Z`),
    supabase
      .from('expenses')
      .select('category, amount, expense_date, status')
      .neq('status', 'cancelled'),
  ])

  const vehicles = (vehiclesRes.data || []) as VehicleRow[]
  const agreements = (agreementsRes.data || []) as AgreementRow[]
  const bookings = (bookingsRes.data || []) as BookingRow[]
  const quotations = (quotationsRes.data || []) as QuotationRow[]
  const customers = (customersRes.data || []) as CustomerRow[]
  const invoices = (invoicesRes.data || []) as InvoiceRow[]
  const invoiceItems = (invoiceItemsRes.data || []) as InvoiceItemRow[]
  const bookingVehicles = (bookingVehiclesRes.data || []) as BookingVehicleRow[]
  const fuelLogs = (fuelLogsRes.data || []) as FuelLogRow[]
  const maintenanceTasks = (maintenanceRes.data || []) as MaintenanceTaskRow[]
  const paymentsTrend = (paymentsTrendRes.data || []) as PaymentRow[]
  const expensesAll = (expensesAllRes.data || []) as ExpenseRow[]

  // 1. Fleet Snapshot & Utilization
  const excludedStatuses = new Set([
    'pending_inspection',
    'pending_management_approval',
    'inspection_failed',
    'rejected',
    'retired',
  ])
  const activeFleet = vehicles.filter((v) => !excludedStatuses.has(v.status))
  const totalActiveFleet = activeFleet.length
  const currentlyOnTrip = activeFleet.filter((v) => v.status === 'on_trip' || v.status === 'rented').length
  const maintenanceCount = activeFleet.filter((v) => v.status === 'maintenance').length
  const availableCount = activeFleet.filter((v) => v.status === 'available' || v.status === 'available_on_call').length

  const activeAgreementsCount = agreements.filter((a) => ['active', 'extended', 'signed'].includes(a.status)).length

  const periodBookingVehicles = bookingVehicles.filter((bv) => {
    if (bv.status === 'cancelled') return false
    return inDateRange(bv.rental_start_at, range.startStr, range.endStr)
  })
  const utilizedVehicleIds = new Set<string>([
    ...activeFleet.filter((v) => v.status === 'on_trip' || v.status === 'rented').map((v) => v.id),
    ...periodBookingVehicles.map((bv) => bv.vehicle_id),
  ])
  const utilizationPct =
    totalActiveFleet > 0 ? Math.min(100, Math.round((utilizedVehicleIds.size / totalActiveFleet) * 100)) : 0

  // Fuel metrics in selected period
  const periodFuelLogs = fuelLogs.filter((f) => inDateRange(f.log_date, range.startStr, range.endStr))
  const totalFuelCostPeriod = periodFuelLogs.reduce((s, f) => s + Number(f.total_cost || 0), 0)
  const totalFuelLitersPeriod = periodFuelLogs.reduce((s, f) => s + Number(f.liters || 0), 0)
  const effLogs = periodFuelLogs.filter((f) => Number(f.km_per_liter || 0) > 0 && Number(f.km_since_last_refuel || 0) > 0)
  const trackedKm = effLogs.reduce((s, f) => s + Number(f.km_since_last_refuel || 0), 0)
  const trackedLiters = effLogs.reduce((s, f) => s + Number(f.liters || 0), 0)
  const avgFleetKmPerLiter = trackedLiters > 0 ? Number((trackedKm / trackedLiters).toFixed(2)) : 0

  // 2. Bookings & Agreements Funnel
  const periodQuotes = quotations.filter((q) => inDateRange(q.quotation_date || q.created_at, range.startStr, range.endStr))
  const periodBookings = bookings.filter((b) => inDateRange(b.booking_date || b.created_at, range.startStr, range.endStr))
  const periodAgreements = agreements.filter((a) =>
    inDateRange(a.agreement_date || a.created_at, range.startStr, range.endStr)
  )
  const quotationsTotal = periodQuotes.length
  const quotationsAccepted = periodQuotes.filter((q) => q.status === 'accepted' || q.status === 'converted').length
  const bookingsTotal = periodBookings.length
  const bookingsConfirmedOrActive = periodBookings.filter((b) =>
    ['confirmed', 'in_progress', 'active'].includes(b.status)
  ).length
  const bookingsCompleted = periodBookings.filter((b) => b.status === 'completed').length
  const conversionRatePct = quotationsTotal > 0 ? Math.round((quotationsAccepted / quotationsTotal) * 100) : 0

  // 3. 6-Month Revenue vs Expenses Trend
  const trendMap = new Map<string, MonthlyRevenueExpensePoint>()
  for (const b of monthBuckets) {
    trendMap.set(b.monthKey, { monthKey: b.monthKey, label: b.label, revenue: 0, expenses: 0, net: 0 })
  }

  for (const p of paymentsTrend) {
    const mKey = String(p.payment_date || '').slice(0, 7)
    const entry = trendMap.get(mKey)
    if (entry) {
      const rate = Number(p.exchange_rate || 1.0) || 1.0
      entry.revenue += Number(p.amount || 0) * rate
    }
  }
  for (const e of expensesAll) {
    const mKey = String(e.expense_date || '').slice(0, 7)
    const entry = trendMap.get(mKey)
    if (entry) {
      entry.expenses += Number(e.amount || 0)
    }
  }
  const monthlyTrend = Array.from(trendMap.values()).map((pt) => ({
    ...pt,
    net: pt.revenue - pt.expenses,
  }))

  // 4. Period Expense Breakdown by Category
  const periodExpenses = expensesAll.filter((e) => inDateRange(e.expense_date, range.startStr, range.endStr))
  const catMap = new Map<string, { amount: number; count: number }>()
  let expTotal = 0
  for (const e of periodExpenses) {
    const cat = String(e.category || 'other').toLowerCase()
    const amt = Number(e.amount || 0)
    expTotal += amt
    const cur = catMap.get(cat) || { amount: 0, count: 0 }
    cur.amount += amt
    cur.count += 1
    catMap.set(cat, cur)
  }
  const expenseBreakdown: ExpenseCategoryBreakdownItem[] = Array.from(catMap.entries())
    .map(([category, stats]) => ({
      category,
      label: category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      amount: stats.amount,
      count: stats.count,
      percentage: expTotal > 0 ? Math.round((stats.amount / expTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  // 5. Vehicle Profitability & ROI
  const vehStats = new Map<string, VehicleProfitabilityRow>()
  for (const v of activeFleet) {
    vehStats.set(v.id, {
      vehicleId: v.id,
      vehicleName: v.vehicle_name,
      registrationNumber: v.registration_number,
      ownershipType: v.ownership_type || 'company',
      status: v.status,
      tripsCount: 0,
      revenue: 0,
      fuelCost: 0,
      fuelLiters: 0,
      maintenanceCost: 0,
      netContribution: 0,
    })
  }

  const vehiclesWithInvoicedRevenue = new Set<string>()
  for (const item of invoiceItems) {
    if (!item.vehicle_id || !vehStats.has(item.vehicle_id)) continue
    const inv = Array.isArray(item.invoice) ? item.invoice[0] : item.invoice
    if (!inv || inv.status === 'cancelled') continue
    if (!inDateRange(inv.invoice_date || inv.created_at, range.startStr, range.endStr)) continue
    const rate = Number(inv.exchange_rate || 1.0) || 1.0
    vehStats.get(item.vehicle_id)!.revenue += Number(item.line_total || 0) * rate
    vehiclesWithInvoicedRevenue.add(item.vehicle_id)
  }

  for (const bv of periodBookingVehicles) {
    const row = vehStats.get(bv.vehicle_id)
    if (!row) continue
    row.tripsCount += 1
    if (!vehiclesWithInvoicedRevenue.has(bv.vehicle_id)) {
      row.revenue += Number(bv.vehicle_rate || 0)
    }
  }

  for (const f of periodFuelLogs) {
    const row = vehStats.get(f.vehicle_id)
    if (!row) continue
    row.fuelCost += Number(f.total_cost || 0)
    row.fuelLiters += Number(f.liters || 0)
  }

  for (const m of maintenanceTasks) {
    if (m.status !== 'completed') continue
    const dateVal = m.completion_date || m.scheduled_date
    if (!inDateRange(dateVal, range.startStr, range.endStr)) continue
    const row = vehStats.get(m.vehicle_id)
    if (!row) continue
    row.maintenanceCost += Number(m.total_cost || 0)
  }

  const vehicleProfitability = Array.from(vehStats.values())
    .map((r) => ({
      ...r,
      netContribution: r.revenue - r.fuelCost - r.maintenanceCost,
    }))
    .sort((a, b) => b.netContribution - a.netContribution || b.revenue - a.revenue)

  // 6. Customer Metrics & Top Customers
  const newCustomersInPeriod = customers.filter((c) => inDateRange(c.created_at, range.startStr, range.endStr)).length
  const custMap = new Map<string, TopCustomerRow>()
  const custLookup = new Map<string, CustomerRow>(customers.map((c) => [c.id, c]))

  for (const inv of invoices) {
    if (!inDateRange(inv.invoice_date || inv.created_at, range.startStr, range.endStr)) continue
    const cObj = custLookup.get(inv.customer_id)
    if (!cObj) continue
    const cur = custMap.get(inv.customer_id) || {
      customerId: inv.customer_id,
      fullName: cObj.full_name,
      customerType: cObj.customer_type || 'individual',
      totalBilled: 0,
      invoicesCount: 0,
    }
    const rate = Number(inv.exchange_rate || 1.0) || 1.0
    cur.totalBilled += Number(inv.grand_total || 0) * rate
    cur.invoicesCount += 1
    custMap.set(inv.customer_id, cur)
  }

  const topCustomers = Array.from(custMap.values())
    .sort((a, b) => b.totalBilled - a.totalBilled)
    .slice(0, 5)

  return {
    fleet: {
      totalActiveFleet,
      currentlyOnTrip,
      maintenanceCount,
      availableCount,
      utilizationPct,
      activeAgreementsCount,
      totalFuelCostPeriod,
      totalFuelLitersPeriod,
      avgFleetKmPerLiter,
    },
    bookingsFunnel: {
      quotationsTotal,
      quotationsAccepted,
      bookingsTotal,
      bookingsConfirmedOrActive,
      bookingsCompleted,
      agreementsTotal: periodAgreements.length,
      conversionRatePct,
    },
    customers: {
      totalCustomers: customers.length,
      newCustomersInPeriod,
      topCustomers,
    },
    monthlyTrend,
    expenseBreakdown,
    vehicleProfitability,
  }
}
