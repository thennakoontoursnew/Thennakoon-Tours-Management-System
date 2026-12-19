'use client'

import Link from 'next/link'
import { ArrowUpRight, FileSpreadsheet } from 'lucide-react'
import { toSafeNumber } from '@/lib/utils/relation-utils'
import {
  extractInvoiceCustomerInfo,
  extractInvoiceVehicleInfo,
  type InvoiceListRow,
} from '@/lib/finance/invoice-list-utils'
import {
  InvoiceQuickModalsHost,
  InvoiceRowQuickActions,
  renderLightInvoiceStatusBadge,
  useInvoiceQuickActionState,
} from './invoice-row-quick-actions'

interface RecentInvoicesCardProps {
  invoices: InvoiceListRow[]
}

export function RecentInvoicesCard({ invoices }: RecentInvoicesCardProps) {
  const {
    previewInvoiceId,
    setPreviewInvoiceId,
    paymentTarget,
    setPaymentTarget,
    downloadingId,
    duplicatingId,
    handleDownloadPdf,
    handleDuplicateInvoice,
  } = useInvoiceQuickActionState()

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={16} className="text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Recent Invoices
            </h2>
          </div>
          <Link
            href="/dashboard/invoices"
            className="text-xs font-bold text-amber-700 hover:underline flex items-center gap-0.5"
          >
            <span>View All</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>

        {invoices.length > 0 ? (
          <div className="space-y-2.5">
            {invoices.map((inv) => {
              const currency = inv.currency || 'LKR'
              const { name: customerName } = extractInvoiceCustomerInfo(inv)
              const { vehicleName, plateNumber } = extractInvoiceVehicleInfo(inv)
              const netAmount = toSafeNumber(inv.grand_total)
              const balanceDue = toSafeNumber(inv.balance_due)
              const isSettled = balanceDue <= 0.01

              return (
                <div
                  key={inv.id}
                  className="p-3 rounded-xl bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/dashboard/invoices/${inv.id}`}
                        className="font-mono font-bold text-amber-800 hover:underline"
                      >
                        {inv.invoice_number || 'INV'}
                      </Link>
                      {renderLightInvoiceStatusBadge(inv.status)}
                    </div>
                    <div className="text-slate-800 font-semibold truncate">{customerName}</div>
                    {(vehicleName || plateNumber) && (
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        {vehicleName && <span>{vehicleName}</span>}
                        {plateNumber && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                            {plateNumber}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="font-mono font-bold text-slate-900">
                        {currency} {netAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </div>
                      <div
                        className={`text-[11px] font-mono font-bold ${
                          isSettled ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        Bal: {currency}{' '}
                        {(isSettled ? 0 : balanceDue).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                        })}
                      </div>
                    </div>

                    <InvoiceRowQuickActions
                      invoice={inv}
                      downloading={downloadingId === inv.id}
                      duplicating={duplicatingId === inv.id}
                      onRecordPayment={(target) => setPaymentTarget(target)}
                      onPreview={(id) => setPreviewInvoiceId(id)}
                      onDownloadPdf={handleDownloadPdf}
                      onDuplicate={handleDuplicateInvoice}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-500 py-6 text-center">No recent invoices recorded.</p>
        )}
      </div>

      <InvoiceQuickModalsHost
        previewInvoiceId={previewInvoiceId}
        paymentTarget={paymentTarget}
        onClosePreview={() => setPreviewInvoiceId(null)}
        onOpenPayment={(target) => setPaymentTarget(target)}
        onClosePayment={() => setPaymentTarget(null)}
      />
    </>
  )
}
