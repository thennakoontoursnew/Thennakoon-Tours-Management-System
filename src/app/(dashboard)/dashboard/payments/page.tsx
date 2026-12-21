import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { CreditCard, Printer } from 'lucide-react'
import {
  getServerDivisionContext,
  runDivisionScopedQuery,
} from '@/lib/divisions/division-server'
import { DivisionBadge } from '@/components/divisions/division-badge'
import { RecordPaymentButton } from '@/components/finance/record-payment-button'
import { PaymentFilters } from '@/components/finance/payment-filters'
import {
  PAYMENT_FOR_MAP,
  type PaymentForType,
  type PaymentModalAgreementOption,
  type PaymentModalBookingOption,
  type PaymentModalCustomerOption,
  type PaymentModalExtensionOption,
  type PaymentModalInvoiceOption,
} from '@/lib/finance/payment-constants'
import {
  toSafeNumber,
  toSafeDateString,
  getCustomerName,
  getCustomerMobile,
  getInvoiceNumber,
  getReceiptId,
  getReceiptNumber,
  unwrapSingleRelation,
} from '@/lib/utils/relation-utils'

interface PageProps {
  searchParams: Promise<{ q?: string; method?: string; purpose?: string }>
}

export default async function PaymentsPage({ searchParams }: PageProps) {
  const { q, method, purpose } = await searchParams
  const supabase = await createClient()
  const divCtx = await getServerDivisionContext(supabase, { allowOverall: true })
  const lockedDiv = divCtx.divisionAccess !== 'both' ? divCtx.divisionAccess : null

  const [paymentsRes, customersRes, invoicesRes, bookingsRes, agreementsRes, extensionsRes, settingsRes] =
    await Promise.all([
      runDivisionScopedQuery(async (withDivision) => {
        if (!withDivision && divCtx.activeView === 'hiring') {
          return { data: [], error: null }
        }
        let pq = supabase
          .from('payments')
          .select(
            '*, customer:customers(full_name, mobile), invoice:invoices(invoice_number), booking:bookings(booking_number), agreement:rental_agreements(agreement_number), extension:agreement_extensions(extension_number), receipt:receipts(id, receipt_number)'
          )
          .order('payment_date', { ascending: false })
          .order('created_at', { ascending: false })

        if (withDivision && divCtx.activeView !== 'overall') {
          pq = pq.eq('business_division', divCtx.activeView)
        }
        if (method && method !== 'all') {
          pq = pq.eq('payment_method', method)
        }
        if (purpose && purpose !== 'all') {
          pq = pq.eq('payment_for', purpose)
        }
        return pq
      }),
      supabase
        .from('customers')
        .select('id, full_name, mobile, customer_code, nic')
        .eq('is_archived', false)
        .order('full_name', { ascending: true })
        .limit(300),
      runDivisionScopedQuery(async (withDivision) => {
        let iq = withDivision
          ? supabase
              .from('invoices')
              .select(
                'id, business_division, invoice_number, customer_id, booking_id, grand_total, amount_paid, balance_due, status, currency, exchange_rate, customer:customers(full_name)'
              )
              .eq('is_archived', false)
              .neq('status', 'cancelled')
              .gt('balance_due', 0)
              .order('created_at', { ascending: false })
              .limit(200)
          : supabase
              .from('invoices')
              .select(
                'id, invoice_number, customer_id, booking_id, grand_total, amount_paid, balance_due, status, currency, exchange_rate, customer:customers(full_name)'
              )
              .eq('is_archived', false)
              .neq('status', 'cancelled')
              .gt('balance_due', 0)
              .order('created_at', { ascending: false })
              .limit(200)
        if (withDivision && lockedDiv) {
          iq = iq.eq('business_division', lockedDiv)
        }
        return iq
      }),
      runDivisionScopedQuery(async (withDivision) => {
        let bq = withDivision
          ? supabase
              .from('bookings')
              .select(
                'id, business_division, booking_number, customer_id, grand_total, advance_required, advance_paid, balance_due, refundable_deposit, status, currency, exchange_rate, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))'
              )
              .eq('is_archived', false)
              .not('status', 'in', '(cancelled,no_show)')
              .order('created_at', { ascending: false })
              .limit(200)
          : supabase
              .from('bookings')
              .select(
                'id, booking_number, customer_id, grand_total, advance_required, advance_paid, balance_due, refundable_deposit, status, currency, exchange_rate, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))'
              )
              .eq('is_archived', false)
              .not('status', 'in', '(cancelled,no_show)')
              .order('created_at', { ascending: false })
              .limit(200)
        if (withDivision && lockedDiv) {
          bq = bq.eq('business_division', lockedDiv)
        }
        return bq
      }),
      runDivisionScopedQuery(async (withDivision) => {
        let aq = withDivision
          ? supabase
              .from('rental_agreements')
              .select('id, business_division, agreement_number, booking_id, customer_id, status, vehicle_snapshot, customer:customers(full_name)')
              .neq('status', 'cancelled')
              .order('created_at', { ascending: false })
              .limit(200)
          : supabase
              .from('rental_agreements')
              .select('id, agreement_number, booking_id, customer_id, status, vehicle_snapshot, customer:customers(full_name)')
              .neq('status', 'cancelled')
              .order('created_at', { ascending: false })
              .limit(200)
        if (withDivision && lockedDiv) {
          aq = aq.eq('business_division', lockedDiv)
        }
        return aq
      }),
      supabase
        .from('agreement_extensions')
        .select(
          'id, extension_number, agreement_type, user_agreement_id, vehicle_reg_no, recipient_name, renewal_amount, currency, extension_duration_label'
        )
        .eq('agreement_type', 'user_agreement')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('company_settings').select('default_exchange_rates').limit(1).maybeSingle(),
    ])

  const rawPayments = paymentsRes.data || []

  const searchLower = q ? q.trim().toLowerCase() : ''
  const payments = searchLower
    ? rawPayments.filter((p) => {
        const custName = getCustomerName(p.customer, '').toLowerCase()
        const invNo = (getInvoiceNumber(p.invoice) || '').toLowerCase()
        const bkObj = unwrapSingleRelation<{ booking_number?: string | null }>(p.booking)
        const bkNo = (bkObj?.booking_number || '').toLowerCase()
        const rcptNo = (getReceiptNumber(p.receipt) || '').toLowerCase()
        return [
          p.payment_number,
          p.reference_number,
          p.allocation_label,
          p.notes,
          custName,
          invNo,
          bkNo,
          rcptNo,
        ]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(searchLower))
      })
    : rawPayments

  // KPI Metrics in LKR (convert foreign currency via exchange_rate)
  const totalCount = payments.length
  let totalCompletedLkr = 0
  let cashTotalLkr = 0
  let bankTotalLkr = 0
  let cardOnlineTotalLkr = 0

  payments.forEach((p) => {
    if (p.status === 'completed') {
      const rate = toSafeNumber(p.exchange_rate) || 1
      const amtLkr = toSafeNumber(p.amount) * rate
      totalCompletedLkr += amtLkr
      if (p.payment_method === 'cash') cashTotalLkr += amtLkr
      else if (p.payment_method === 'bank_transfer') bankTotalLkr += amtLkr
      else if (['card', 'online'].includes(p.payment_method)) cardOnlineTotalLkr += amtLkr
    }
  })

  // Modal option mapping
  const initialCustomers = (customersRes.data || []) as PaymentModalCustomerOption[]
  const initialInvoices: PaymentModalInvoiceOption[] = (invoicesRes.data || []).map((inv) => ({
    id: inv.id,
    business_division: (inv as { business_division?: string | null }).business_division || 'rent_a_car',
    invoice_number: inv.invoice_number,
    customer_id: inv.customer_id,
    booking_id: inv.booking_id,
    grand_total: toSafeNumber(inv.grand_total),
    amount_paid: toSafeNumber(inv.amount_paid),
    balance_due: toSafeNumber(inv.balance_due),
    status: inv.status,
    currency: inv.currency || 'LKR',
    exchange_rate: toSafeNumber(inv.exchange_rate) || 1,
    customer_name: getCustomerName(inv.customer, ''),
  }))

  const initialBookings: PaymentModalBookingOption[] = (bookingsRes.data || []).map((bk) => {
    const bvList = Array.isArray(bk.booking_vehicles) ? bk.booking_vehicles : []
    const firstVeh = bvList[0]?.vehicle
    const vehObj = unwrapSingleRelation<{ vehicle_name?: string | null; registration_number?: string | null }>(firstVeh)
    const vehicleLabel = vehObj
      ? `${vehObj.vehicle_name || ''} (${vehObj.registration_number || ''})`.trim()
      : null
    return {
      id: bk.id,
      business_division: (bk as { business_division?: string | null }).business_division || 'rent_a_car',
      booking_number: bk.booking_number,
      customer_id: bk.customer_id,
      grand_total: toSafeNumber(bk.grand_total),
      advance_required: toSafeNumber(bk.advance_required),
      advance_paid: toSafeNumber(bk.advance_paid),
      balance_due: toSafeNumber(bk.balance_due),
      refundable_deposit: toSafeNumber(bk.refundable_deposit),
      status: bk.status,
      currency: bk.currency || 'LKR',
      exchange_rate: toSafeNumber(bk.exchange_rate) || 1,
      vehicle_label: vehicleLabel,
      customer_name: getCustomerName(bk.customer, ''),
    }
  })

  const initialAgreements: PaymentModalAgreementOption[] = (agreementsRes.data || []).map((agr) => {
    const snap = agr.vehicle_snapshot as { registration_number?: string } | null
    return {
      id: agr.id,
      business_division: (agr as { business_division?: string | null }).business_division || 'rent_a_car',
      agreement_number: agr.agreement_number,
      booking_id: agr.booking_id,
      customer_id: agr.customer_id,
      status: agr.status,
      vehicle_reg_no: snap?.registration_number || null,
      customer_name: getCustomerName(agr.customer, ''),
    }
  })

  const initialExtensions = (extensionsRes.data || []) as PaymentModalExtensionOption[]
  const defaultExchangeRates = (settingsRes.data?.default_exchange_rates || undefined) as
    | Record<string, number>
    | undefined

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* HEADER & TOP ACTIONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500">
            <CreditCard size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-slate-900 dark:text-white">Payments & Collections</h1>
              <DivisionBadge division={divCtx.activeView} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Record customer payments, allocate invoices/bookings/deposits, and issue official receipts.
            </p>
          </div>
        </div>

        <RecordPaymentButton
          initialCustomers={initialCustomers}
          initialInvoices={initialInvoices}
          initialBookings={initialBookings}
          initialAgreements={initialAgreements}
          initialExtensions={initialExtensions}
          defaultExchangeRates={defaultExchangeRates}
          activeDivision={divCtx.concreteDivision}
          divisionAccess={divCtx.divisionAccess}
        />
      </div>

      {/* SUMMARY KPI CARDS (Converted to LKR via exchange_rate) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Completed (LKR)</span>
          <span className="font-mono font-black text-emerald-500 text-xl block mt-1">
            LKR {Math.round(totalCompletedLkr).toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 block mt-1">{totalCount} transaction records</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Cash Collections (LKR)</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl block mt-1">
            LKR {Math.round(cashTotalLkr).toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 block mt-1">Physical cash payments</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Bank Transfers (LKR)</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl block mt-1">
            LKR {Math.round(bankTotalLkr).toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 block mt-1">Direct deposit & wire</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Card / Online (LKR)</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl block mt-1">
            LKR {Math.round(cardOnlineTotalLkr).toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 block mt-1">POS card & web gateway</span>
        </div>
      </div>

      {/* FILTER BAR CLIENT COMPONENT */}
      <PaymentFilters initialSearch={q} initialMethod={method} initialPurpose={purpose} />

      {/* PAYMENTS TABLE */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {payments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Payment # & Date</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Paid For (Allocation)</th>
                  <th className="py-3.5 px-4">Method & Ref #</th>
                  <th className="py-3.5 px-4">Amount</th>
                  <th className="py-3.5 px-4 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                {payments.map((p) => {
                  const custName = getCustomerName(p.customer)
                  const custMobile = getCustomerMobile(p.customer)
                  const invNo = getInvoiceNumber(p.invoice)
                  const bookingObj = unwrapSingleRelation<{ booking_number?: string | null }>(p.booking)
                  const bookingNo = bookingObj?.booking_number || null
                  const rcptId = getReceiptId(p.receipt)
                  const rcptNo = getReceiptNumber(p.receipt)
                  const methodStr = p.payment_method
                    ? String(p.payment_method).replace('_', ' ').toUpperCase()
                    : 'PAYMENT'

                  const pFor = (p.payment_for || (p.invoice_id ? 'invoice' : 'other')) as PaymentForType
                  const meta = PAYMENT_FOR_MAP[pFor] || PAYMENT_FOR_MAP.other
                  const cur = (p.currency || 'LKR').toUpperCase()
                  const amt = toSafeNumber(p.amount)
                  const rate = toSafeNumber(p.exchange_rate) || 1
                  const lkrEq = amt * rate

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {p.payment_number || `PAY-${String(p.id).slice(0, 6).toUpperCase()}`}
                          </span>
                          <DivisionBadge division={p.business_division} size="xs" />
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {toSafeDateString(p.payment_date)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{custName}</div>
                        {custMobile && (
                          <div className="text-[11px] text-slate-400 font-mono">{custMobile}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                          {invNo && p.invoice_id && (
                            <Link
                              href={`/dashboard/invoices/${p.invoice_id}`}
                              className="font-mono font-bold text-amber-500 hover:underline text-[11px]"
                            >
                              #{invNo}
                            </Link>
                          )}
                          {bookingNo && p.booking_id && !p.invoice_id && (
                            <Link
                              href={`/dashboard/bookings/${p.booking_id}`}
                              className="font-mono font-bold text-blue-500 hover:underline text-[11px]"
                            >
                              #{bookingNo}
                            </Link>
                          )}
                        </div>
                        {p.allocation_label && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                            {p.allocation_label}
                          </div>
                        )}
                        {p.notes && (
                          <div className="text-[10px] text-slate-400 truncate max-w-xs" title={p.notes}>
                            {p.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="uppercase font-bold text-[11px] text-slate-800 dark:text-slate-200">
                          {methodStr}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {p.reference_number ? `Ref: ${p.reference_number}` : 'No Ref'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-mono font-bold text-emerald-500">
                          {cur} {amt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        {cur !== 'LKR' && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            ≈ LKR {Math.round(lkrEq).toLocaleString()}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {rcptId ? (
                          <Link
                            href={`/dashboard/receipts/${rcptId}/preview`}
                            title={rcptNo ? `Receipt ${rcptNo}` : 'View Receipt PDF'}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Printer size={12} />
                            <span>View / Print Receipt</span>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Pending receipt</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center space-y-3">
            <CreditCard size={36} className="mx-auto text-slate-400" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No Payments Found</p>
            <p className="text-xs text-slate-400">
              Click &quot;+ Record Payment&quot; above to record an invoice, booking, deposit, or extension collection.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
