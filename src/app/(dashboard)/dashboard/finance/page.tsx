import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import {
  Landmark,
  Plus,
  ArrowUpRight,
  TrendingUp,
  ReceiptText,
  CreditCard,
  WalletCards,
  FileBarChart,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import {
  getServerDivisionContext,
  runDivisionScopedQuery,
} from '@/lib/divisions/division-server'
import {
  getDivisionScopedFinanceSummary,
  getDualDivisionFinanceComparison,
} from '@/lib/finance/division-finance-service'
import { DivisionBadge } from '@/components/divisions/division-badge'
import { OverallDivisionSummaryCard } from '@/components/finance/overall-division-summary-card'
import { RecordPaymentButton } from '@/components/finance/record-payment-button'
import { NewExpenseButton } from '@/components/finance/new-expense-button'
import { FinancePeriodFilter } from '@/components/finance/finance-period-filter'
import { RecentInvoicesCard } from '@/components/finance/recent-invoices-card'
import type { InvoiceListRow } from '@/components/finance/invoice-row-quick-actions'

interface PageProps {
  searchParams: Promise<{ period?: string }>
}

export default async function FinanceDashboardPage({ searchParams }: PageProps) {
  const { period = 'this_month' } = await searchParams
  const supabase = await createClient()
  const divCtx = await getServerDivisionContext(supabase, { allowOverall: true })

  const [
    kpis,
    divisionComparison,
    recentInvoicesRes,
    recentPaymentsRes,
    recentExpensesRes,
    recentReceiptsRes,
  ] = await Promise.all([
    getDivisionScopedFinanceSummary(supabase, period, divCtx.activeView),
    divCtx.activeView === 'overall'
      ? getDualDivisionFinanceComparison(supabase, period)
      : Promise.resolve(null),
    runDivisionScopedQuery(async (withDivision) => {
      if (!withDivision && divCtx.activeView === 'hiring') {
        return { data: [], error: null }
      }
      let q = supabase
        .from('invoices')
        .select(
          'id, invoice_number, invoice_date, due_date, currency, grand_total, amount_paid, balance_due, status, customer_id, customer_snapshot, rental_vehicle_snapshot, customer:customers(full_name, mobile, whatsapp), booking:bookings(booking_number, booking_vehicles(vehicle:vehicles(brand, model, vehicle_name, registration_number)))'
        )
        .eq('is_archived', false)
        .order('created_at', { ascending: false })
        .limit(5)
      if (withDivision && divCtx.activeView !== 'overall') {
        q = q.eq('business_division', divCtx.activeView)
      }
      return q
    }),
    runDivisionScopedQuery(async (withDivision) => {
      if (!withDivision && divCtx.activeView === 'hiring') {
        return { data: [], error: null }
      }
      let q = supabase
        .from('payments')
        .select('id, payment_number, amount, currency, payment_for, allocation_label, payment_method, payment_date, reference_number, customer:customers(full_name), invoice:invoices(invoice_number)')
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(5)
      if (withDivision && divCtx.activeView !== 'overall') {
        q = q.eq('business_division', divCtx.activeView)
      }
      return q
    }),
    runDivisionScopedQuery(async (withDivision) => {
      if (!withDivision && divCtx.activeView === 'hiring') {
        return { data: [], error: null }
      }
      let q = supabase
        .from('expenses')
        .select('id, expense_number, category, description, amount, expense_date')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(5)
      if (withDivision && divCtx.activeView !== 'overall') {
        q = q.eq('business_division', divCtx.activeView)
      }
      return q
    }),
    runDivisionScopedQuery(async (withDivision) => {
      if (!withDivision && divCtx.activeView === 'hiring') {
        return { data: [], error: null }
      }
      let q = supabase
        .from('receipts')
        .select('id, receipt_number, amount, payment_method, created_at, customer:customers(full_name)')
        .order('created_at', { ascending: false })
        .limit(5)
      if (withDivision && divCtx.activeView !== 'overall') {
        q = q.eq('business_division', divCtx.activeView)
      }
      return q
    }),
  ])

  const recentInvoices = recentInvoicesRes.data || []
  const recentPayments = recentPaymentsRes.data || []
  const recentExpenses = recentExpensesRes.data || []
  const recentReceipts = recentReceiptsRes.data || []

  const toSafeNumber = (value: unknown): number => {
    const num = Number(value ?? 0)
    return Number.isFinite(num) ? num : 0
  }

  const getCustomerName = (customer: unknown): string => {
    if (!customer) return 'Customer'
    if (Array.isArray(customer)) {
      const first = customer[0]
      if (first && typeof first === 'object' && 'full_name' in first && typeof first.full_name === 'string' && first.full_name.trim()) {
        return first.full_name
      }
      return 'Customer'
    }
    if (typeof customer === 'object' && 'full_name' in customer && typeof customer.full_name === 'string' && customer.full_name.trim()) {
      return customer.full_name
    }
    return 'Customer'
  }

  const getInvoiceNumber = (invoice: unknown): string | null => {
    if (!invoice) return null
    if (Array.isArray(invoice)) {
      const first = invoice[0]
      if (first && typeof first === 'object' && 'invoice_number' in first && typeof first.invoice_number === 'string' && first.invoice_number.trim()) {
        return first.invoice_number
      }
      return null
    }
    if (typeof invoice === 'object' && 'invoice_number' in invoice && typeof invoice.invoice_number === 'string' && invoice.invoice_number.trim()) {
      return invoice.invoice_number
    }
    return null
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* HEADER & PERIOD FILTER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-400/10 text-amber-500 dark:text-amber-400">
              <Landmark size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-black text-slate-900 dark:text-white">Finance Dashboard</h1>
                <DivisionBadge division={divCtx.activeView} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">Authoritative cash flow, billing ledger, expenses, and collections overview.</p>
            </div>
          </div>
        </div>

        {/* Period Selector Client Component */}
        <FinancePeriodFilter initialPeriod={period} />
      </div>

      {/* QUICK ACTIONS TOOLBAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Quick Actions:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/invoices/new?division=${divCtx.concreteDivision}`}
            className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus size={14} />
            <span>+ New Invoice</span>
          </Link>

          <RecordPaymentButton
            activeDivision={divCtx.concreteDivision}
            divisionAccess={divCtx.divisionAccess}
          />

          <NewExpenseButton
            activeDivision={divCtx.concreteDivision}
            divisionAccess={divCtx.divisionAccess}
          />

          <Link
            href="/dashboard/invoices?status=overdue"
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400 font-bold text-xs hover:bg-rose-500/10 transition-all flex items-center gap-1.5"
          >
            <AlertCircle size={14} />
            <span>View Outstanding ({kpis.overdueCount})</span>
          </Link>

          <Link
            href="/dashboard/finance/reports"
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5"
          >
            <FileBarChart size={14} />
            <span>Reports &amp; Statements</span>
          </Link>
        </div>
      </div>

      {divisionComparison && (
        <OverallDivisionSummaryCard
          comparison={divisionComparison}
          periodLabel={period.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
        />
      )}

      {/* PRIMARY FINANCE KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Today&apos;s Collections</span>
          <span className="font-mono font-black text-emerald-500 text-xl block mt-1">LKR {toSafeNumber(kpis.todaysCollections).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 block mt-1">Real-time daily cash inflow</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">This Month Collections</span>
          <span className="font-mono font-black text-emerald-500 text-xl block mt-1">LKR {toSafeNumber(kpis.thisMonthsCollections).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 block mt-1">Monthly total received</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Invoiced</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl block mt-1">LKR {toSafeNumber(kpis.totalInvoiced).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 block mt-1">Valid non-cancelled invoices</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Outstanding Balance</span>
          <span className="font-mono font-black text-amber-500 text-xl block mt-1">LKR {toSafeNumber(kpis.outstandingBalance).toLocaleString()}</span>
          <span className="text-[10px] text-amber-500/80 block mt-1">{toSafeNumber(kpis.partiallyPaidCount)} partial / {toSafeNumber(kpis.issuedCount)} issued</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-500 block">Overdue Amount</span>
          <span className="font-mono font-black text-rose-500 text-xl block mt-1">LKR {toSafeNumber(kpis.overdueBalance).toLocaleString()}</span>
          <span className="text-[10px] text-rose-500/80 block mt-1">{toSafeNumber(kpis.overdueCount)} overdue invoices</span>
        </div>
      </div>

      {/* SECONDARY METRICS: CASH FLOW & EXPENSES */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Total Collected</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <span className="font-mono font-black text-emerald-500 text-2xl block mt-1">LKR {toSafeNumber(kpis.totalCollected).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 block mt-1">Completed payment records</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Operating Expenses</span>
            <ReceiptText size={16} className="text-rose-500" />
          </div>
          <span className="font-mono font-black text-rose-500 text-2xl block mt-1">LKR {toSafeNumber(kpis.totalExpenses).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 block mt-1">Fuel, maintenance, repairs, etc.</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Net Cash Flow</span>
            <TrendingUp size={16} className={toSafeNumber(kpis.netCashFlow) >= 0 ? 'text-emerald-500' : 'text-rose-500'} />
          </div>
          <span className={`font-mono font-black text-2xl block mt-1 ${toSafeNumber(kpis.netCashFlow) >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
            LKR {toSafeNumber(kpis.netCashFlow).toLocaleString()}
          </span>
          <span className="text-[10px] text-slate-400 block mt-1">Completed Collections - Expenses</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Collection Rate</span>
            <span className="font-mono text-xs font-bold text-amber-500">{toSafeNumber(kpis.collectionRate)}%</span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
            <div className="bg-amber-400 h-full rounded-full transition-all" style={{ width: `${Math.min(100, toSafeNumber(kpis.collectionRate))}%` }} />
          </div>
          <span className="text-[10px] text-slate-400 block mt-2">Collected vs Invoiced</span>
        </div>
      </div>

      {/* RECENT ACTIVITY GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* RECENT INVOICES */}
        <RecentInvoicesCard invoices={(recentInvoices || []) as InvoiceListRow[]} />

        {/* RECENT PAYMENTS */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-emerald-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">Recent Payments</h2>
            </div>
            <Link href="/dashboard/payments" className="text-xs font-bold text-emerald-500 hover:underline flex items-center gap-0.5">
              <span>View All</span>
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {recentPayments && recentPayments.length > 0 ? (
            <div className="space-y-2.5">
              {recentPayments.map((p) => {
                const invNum = getInvoiceNumber(p.invoice)
                const methodStr = p.payment_method ? String(p.payment_method).replace('_', ' ').toUpperCase() : 'PAYMENT'
                const pDateStr = p.payment_date ? String(p.payment_date).slice(0, 10) : ''
                const cur = (p.currency || 'LKR').toUpperCase()
                return (
                  <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{getCustomerName(p.customer)}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {p.allocation_label || (invNum ? `Invoice ${invNum}` : `Via ${methodStr}`)} • {methodStr}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-emerald-500">{cur} {toSafeNumber(p.amount).toLocaleString()}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{pDateStr}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-6 text-center">No recent payments recorded.</p>
          )}
        </div>

        {/* RECENT EXPENSES */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ReceiptText size={16} className="text-rose-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">Recent Expenses</h2>
            </div>
            <Link href="/dashboard/expenses" className="text-xs font-bold text-rose-500 hover:underline flex items-center gap-0.5">
              <span>View All</span>
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {recentExpenses && recentExpenses.length > 0 ? (
            <div className="space-y-2.5">
              {recentExpenses.map((exp) => (
                <div key={exp.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{exp.description || 'Expense'}</div>
                    <div className="text-[11px] text-slate-400 font-mono">{exp.expense_number || 'EXP'} • {exp.category ? String(exp.category).toUpperCase() : 'GENERAL'}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-rose-500">LKR {toSafeNumber(exp.amount).toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{exp.expense_date || ''}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-6 text-center">No recent expenses recorded.</p>
          )}
        </div>

        {/* RECENT RECEIPTS */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <WalletCards size={16} className="text-amber-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">Recent Receipts</h2>
            </div>
            <Link href="/dashboard/receipts" className="text-xs font-bold text-amber-500 hover:underline flex items-center gap-0.5">
              <span>View All</span>
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {recentReceipts && recentReceipts.length > 0 ? (
            <div className="space-y-2.5">
              {recentReceipts.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-bold text-amber-500">{r.receipt_number || 'RCPT'}</div>
                    <div className="text-[11px] text-slate-500">{getCustomerName(r.customer)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-emerald-500">LKR {toSafeNumber(r.amount).toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{r.payment_method ? String(r.payment_method).toUpperCase() : 'RECEIPT'}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-6 text-center">No recent receipts generated.</p>
          )}
        </div>
      </div>
    </div>
  )
}
