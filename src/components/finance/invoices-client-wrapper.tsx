'use client'

import Link from 'next/link'
import { FileSpreadsheet, Car } from 'lucide-react'
import { toSafeDateString, toSafeNumber } from '@/lib/utils/relation-utils'
import { DivisionBadge } from '@/components/divisions/division-badge'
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

interface InvoicesClientWrapperProps {
  invoices: InvoiceListRow[]
}

function formatMoneyAmount(amount: unknown, currency: string = 'LKR'): string {
  return `${currency} ${toSafeNumber(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function InvoicesClientWrapper({ invoices }: InvoicesClientWrapperProps) {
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
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {invoices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-4 whitespace-nowrap">Invoice #</th>
                  <th className="py-3.5 px-4">Customer Name</th>
                  <th className="py-3.5 px-4">Vehicle / Details</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Net Amount</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Balance Due</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 bg-white">
                {invoices.map((item) => {
                  const currency = item.currency || 'LKR'
                  const { name: customerName, phone: customerPhone } =
                    extractInvoiceCustomerInfo(item)
                  const { vehicleName, plateNumber } = extractInvoiceVehicleInfo(item)
                  const netAmount = toSafeNumber(item.grand_total)
                  const balanceDue = toSafeNumber(item.balance_due)
                  const isSettled = balanceDue <= 0.01

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/90 transition-colors align-middle"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <Link
                            href={`/dashboard/invoices/${item.id}`}
                            className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100 font-mono font-bold text-xs transition-colors"
                          >
                            {item.invoice_number || 'INV'}
                          </Link>
                          <DivisionBadge division={item.business_division} size="xs" />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[170px]">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {customerName}
                        </div>
                        {customerPhone && (
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {customerPhone}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 min-w-[175px]">
                        {vehicleName || plateNumber ? (
                          <div className="space-y-1">
                            <div className="font-medium text-slate-800 leading-snug inline-flex items-center gap-1.5">
                              <Car size={13} className="text-slate-400 shrink-0" />
                              <span>{vehicleName || 'Assigned Vehicle'}</span>
                            </div>
                            {plateNumber && (
                              <div>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-bold">
                                  {plateNumber}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">General Rental / Custom</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {toSafeDateString(item.invoice_date)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoneyAmount(netAmount, currency)}
                      </td>

                      <td
                        className={`py-3.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                          isSettled ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {formatMoneyAmount(isSettled ? 0 : balanceDue, currency)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderLightInvoiceStatusBadge(item.status)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <InvoiceRowQuickActions
                          invoice={item}
                          downloading={downloadingId === item.id}
                          duplicating={duplicatingId === item.id}
                          onRecordPayment={(target) => setPaymentTarget(target)}
                          onPreview={(id) => setPreviewInvoiceId(id)}
                          onDownloadPdf={handleDownloadPdf}
                          onDuplicate={handleDuplicateInvoice}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center space-y-3 bg-white">
            <FileSpreadsheet size={36} className="mx-auto text-slate-400" />
            <p className="text-sm font-bold text-slate-800">No Invoices Found</p>
            <p className="text-xs text-slate-500">
              Generate an invoice from a booking or quotation, or click Create New Invoice.
            </p>
          </div>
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
