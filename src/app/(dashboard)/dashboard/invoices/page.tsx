import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { FileSpreadsheet, Plus } from 'lucide-react'
import {
  getServerDivisionContext,
  runDivisionScopedQuery,
} from '@/lib/divisions/division-server'
import { getDivisionScopedFinanceSummary } from '@/lib/finance/division-finance-service'
import { DivisionBadge } from '@/components/divisions/division-badge'
import { InvoiceFilters } from '@/components/finance/invoice-filters'
import { InvoicesClientWrapper } from '@/components/finance/invoices-client-wrapper'
import {
  extractInvoiceCustomerInfo,
  extractInvoiceVehicleInfo,
  type InvoiceListRow,
} from '@/lib/finance/invoice-list-utils'
import { toSafeNumber } from '@/lib/utils/relation-utils'

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string }>
}

export default async function InvoicesPage({ searchParams }: PageProps) {
  const { q, status } = await searchParams
  const supabase = await createClient()
  const divCtx = await getServerDivisionContext(supabase, { allowOverall: true })

  const [kpis, invoicesRes] = await Promise.all([
    getDivisionScopedFinanceSummary(supabase, 'all', divCtx.activeView),
    runDivisionScopedQuery(async (withDivision) => {
      if (!withDivision && divCtx.activeView === 'hiring') {
        return { data: [], error: null }
      }
      let query = withDivision
        ? supabase
            .from('invoices')
            .select(
              'id, business_division, invoice_number, invoice_date, due_date, currency, grand_total, amount_paid, balance_due, status, customer_id, customer_snapshot, rental_vehicle_snapshot, customer:customers(full_name, mobile, whatsapp), booking:bookings(booking_number, booking_vehicles(vehicle:vehicles(brand, model, vehicle_name, registration_number)))'
            )
            .eq('is_archived', false)
            .order('created_at', { ascending: false })
        : supabase
            .from('invoices')
            .select(
              'id, invoice_number, invoice_date, due_date, currency, grand_total, amount_paid, balance_due, status, customer_id, customer_snapshot, rental_vehicle_snapshot, customer:customers(full_name, mobile, whatsapp), booking:bookings(booking_number, booking_vehicles(vehicle:vehicles(brand, model, vehicle_name, registration_number)))'
            )
            .eq('is_archived', false)
            .order('created_at', { ascending: false })

      if (withDivision && divCtx.activeView !== 'overall') {
        query = query.eq('business_division', divCtx.activeView)
      }

      if (status && status !== 'all') {
        if (status === 'cancelled') {
          query = query.in('status', ['cancelled', 'void'])
        } else {
          query = query.eq('status', status)
        }
      }

      return query
    }),
  ])
  const invoiceRows = (invoicesRes.data || []) as InvoiceListRow[]

  const normalizedQuery = (q || '').trim().toLowerCase()
  const filteredInvoices = normalizedQuery
    ? invoiceRows.filter((row) => {
        const invNo = (row.invoice_number || '').toLowerCase()
        const { name, phone } = extractInvoiceCustomerInfo(row)
        const { vehicleName, plateNumber } = extractInvoiceVehicleInfo(row)
        return (
          invNo.includes(normalizedQuery) ||
          name.toLowerCase().includes(normalizedQuery) ||
          phone.toLowerCase().includes(normalizedQuery) ||
          vehicleName.toLowerCase().includes(normalizedQuery) ||
          plateNumber.toLowerCase().includes(normalizedQuery)
        )
      })
    : invoiceRows

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-600">
            <FileSpreadsheet size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-slate-900">Invoices &amp; Accounts Receivable</h1>
              <DivisionBadge division={divCtx.activeView} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Fast billing ledger with instant payment receipts, live quick preview, PDF download, and editing.
            </p>
          </div>
        </div>

        <Link
          href={`/dashboard/invoices/new?division=${divCtx.concreteDivision}`}
          className="px-4 py-2.5 bg-amber-400 text-slate-900 font-bold rounded-xl text-xs hover:bg-amber-300 transition-all inline-flex items-center gap-1.5 shadow-xs cursor-pointer w-fit"
        >
          <Plus size={15} />
          <span>Create New Invoice</span>
        </Link>
      </div>

      {/* KPI Summary Grid (Clean Light Theme) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Total Invoiced
          </span>
          <span className="font-mono font-black text-slate-900 text-xl block mt-1">
            LKR {toSafeNumber(kpis.totalInvoiced).toLocaleString()}
          </span>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
            Total Collected
          </span>
          <span className="font-mono font-black text-emerald-700 text-xl block mt-1">
            LKR {toSafeNumber(kpis.totalCollected).toLocaleString()}
          </span>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">
            Outstanding Balance
          </span>
          <span className="font-mono font-black text-amber-700 text-xl block mt-1">
            LKR {toSafeNumber(kpis.outstandingBalance).toLocaleString()}
          </span>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">
            Overdue Balance
          </span>
          <span className="font-mono font-black text-rose-700 text-xl block mt-1">
            LKR {toSafeNumber(kpis.overdueBalance).toLocaleString()}
          </span>
        </div>
      </div>

      {/* Filter Bar Client Component */}
      <InvoiceFilters initialSearch={q} initialStatus={status} />

      {/* Clean Light-Theme Invoices Table with Inline Quick Actions */}
      <InvoicesClientWrapper invoices={filteredInvoices} />
    </div>
  )
}
