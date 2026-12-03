'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import {
  AlertCircle,
  Car,
  DollarSign,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Printer,
  ReceiptText,
  X,
} from 'lucide-react'
import { COMPANY_CONFIG } from '@/lib/company-config'
import {
  downloadCommercialInvoicePdfById,
  downloadReceiptPdfById,
  fetchFullInvoiceForPdf,
  type FullInvoiceBundle,
} from '@/lib/documents/client-document-actions'
import {
  calculateCommercialInvoiceFinancials,
  getReceiptId,
  getReceiptNumber,
  toSafeDateString,
  toSafeNumber,
  unwrapDeductionsRelation,
} from '@/lib/utils/relation-utils'
import { toast } from '@/components/ui/app-toast'

interface InvoiceQuickPreviewModalProps {
  invoiceId: string | null
  onClose: () => void
  onRecordPayment?: (info: {
    invoiceId: string
    invoiceNumber: string
    balanceDue: number
    currency: string
  }) => void
}

function formatMoney(amount: unknown, currency: string = 'LKR'): string {
  return `${currency} ${toSafeNumber(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function getLightStatusBadge(status?: string | null) {
  const st = (status || 'draft').toLowerCase()
  switch (st) {
    case 'paid':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Paid
        </span>
      )
    case 'partially_paid':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
          Partially Paid
        </span>
      )
    case 'issued':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
          Issued
        </span>
      )
    case 'overdue':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          Overdue
        </span>
      )
    case 'cancelled':
    case 'void':
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
          Cancelled
        </span>
      )
    default:
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
          Draft
        </span>
      )
  }
}

export function InvoiceQuickPreviewModal(props: InvoiceQuickPreviewModalProps) {
  if (!props.invoiceId || typeof document === 'undefined') return null
  return (
    <InvoiceQuickPreviewModalContent
      key={props.invoiceId}
      invoiceId={props.invoiceId}
      onClose={props.onClose}
      onRecordPayment={props.onRecordPayment}
    />
  )
}

function InvoiceQuickPreviewModalContent({
  invoiceId,
  onClose,
  onRecordPayment,
}: {
  invoiceId: string
  onClose: () => void
  onRecordPayment?: InvoiceQuickPreviewModalProps['onRecordPayment']
}) {
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const [bundle, setBundle] = useState<FullInvoiceBundle | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    fetchFullInvoiceForPdf(invoiceId)
      .then((res) => {
        if (!active) return
        setBundle(res)
      })
      .catch((err: unknown) => {
        if (!active) return
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load invoice preview.')
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [invoiceId])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  const inv = bundle?.invoice
  const cs = bundle?.companySettings
  const currency = String(inv?.currency || 'LKR')
  const items = inv?.items || []
  const deductionList = inv
    ? unwrapDeductionsRelation(
        inv.deductions,
        toSafeNumber(inv.total_deductions),
        inv.deduction_description
      )
    : []

  const computedSubtotal = items.reduce(
    (sum, it) => sum + toSafeNumber(it.quantity) * toSafeNumber(it.unit_price),
    0
  )

  const financials = inv
    ? calculateCommercialInvoiceFinancials({
        subtotal: items.length > 0 ? computedSubtotal : toSafeNumber(inv.subtotal),
        discount_amount: toSafeNumber(inv.discount_amount),
        total_deductions: toSafeNumber(inv.total_deductions),
        deduction_items: deductionList,
        additional_charges: toSafeNumber(inv.additional_charges),
        tax_rate: toSafeNumber(inv.tax_rate),
        refundable_deposit: toSafeNumber(inv.refundable_deposit),
        amount_paid: toSafeNumber(inv.amount_paid),
      })
    : null

  const custSnap =
    inv?.customer_snapshot && typeof inv.customer_snapshot === 'object'
      ? (inv.customer_snapshot as Record<string, unknown>)
      : {}
  const custRel =
    inv?.customer && typeof inv.customer === 'object'
      ? (inv.customer as Record<string, unknown>)
      : {}

  const custName = String(custSnap.full_name || custRel.full_name || 'Valued Customer')
  const custMobile = String(custSnap.mobile || custRel.mobile || custRel.whatsapp || '')
  const custEmail = String(custSnap.email || custRel.email || '')
  const custCompany = String(custSnap.company_name || custRel.company_name || '')
  const custAddress = String(
    custSnap.address || custRel.address || custRel.address_line_1 || ''
  )

  const vehSnap =
    inv?.rental_vehicle_snapshot && typeof inv.rental_vehicle_snapshot === 'object'
      ? (inv.rental_vehicle_snapshot as Record<string, unknown>)
      : {}
  const vehicleName = String(vehSnap.vehicle_name || '')
  const vehicleReg = String(vehSnap.registration_number || '')
  const rentalStart = String(vehSnap.rental_start_date || '')
  const rentalEnd = String(vehSnap.rental_end_date || '')
  const balanceDue = financials ? financials.balanceDue : toSafeNumber(inv?.balance_due)
  const canPay =
    Boolean(inv) &&
    balanceDue > 0.01 &&
    !['cancelled', 'void'].includes(String(inv?.status || '').toLowerCase())

  const handleDownloadPdf = async () => {
    if (!invoiceId || downloading) return
    setDownloading(true)
    try {
      const { filename } = await downloadCommercialInvoicePdfById(invoiceId, bundle || undefined)
      toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate invoice PDF.')
    } finally {
      setDownloading(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  const modalNode = (
    <div
      className="invoice-quick-preview-portal fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Invoice Quick Preview"
    >
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          body > :not(.invoice-quick-preview-portal) {
            display: none !important;
          }
          .invoice-quick-preview-portal {
            position: static !important;
            inset: auto !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            background: #ffffff !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .invoice-quick-preview-portal .no-print {
            display: none !important;
          }
          .invoice-quick-preview-scroll {
            position: static !important;
            height: auto !important;
            overflow: visible !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .invoice-quick-print-sheet {
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Clean Light Modal Toolbar */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
            <FileSpreadsheet size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {inv?.invoice_number || 'Invoice Preview'}
              </h3>
              {inv?.status && getLightStatusBadge(inv.status)}
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {custName}
              {inv?.invoice_date ? ` • Issued ${toSafeDateString(inv.invoice_date)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canPay && onRecordPayment && inv && (
            <button
              type="button"
              onClick={() =>
                onRecordPayment({
                  invoiceId: inv.id,
                  invoiceNumber: String(inv.invoice_number || 'INV'),
                  balanceDue,
                  currency,
                })
              }
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
            >
              <DollarSign size={14} />
              <span>Record Payment</span>
            </button>
          )}

          {inv && (
            <Link
              href={`/dashboard/invoices/${inv.id}/edit`}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 hover:border-blue-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Pencil size={13} />
              <span>Edit</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handlePrint}
            disabled={!inv || loading}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!inv || downloading || loading}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-900 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>{downloading ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>

          {inv && (
            <Link
              href={`/dashboard/invoices/${inv.id}/preview`}
              title="Open full PDF view"
              className="p-2 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition-colors"
            >
              <ExternalLink size={15} />
            </Link>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Preview"
            className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 cursor-pointer transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Light Canvas */}
      <div className="invoice-quick-preview-scroll flex-1 overflow-y-auto bg-slate-100 py-6 px-4 sm:px-6">
        {loading ? (
          <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl p-16 text-center space-y-3 shadow-xs">
            <Loader2 size={28} className="mx-auto text-amber-500 animate-spin" />
            <p className="text-xs font-semibold text-slate-500">Loading invoice details...</p>
          </div>
        ) : errorMsg || !inv || !financials ? (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
            <AlertCircle size={28} className="mx-auto text-rose-500" />
            <p className="text-sm font-bold text-slate-900">Unable to load invoice</p>
            <p className="text-xs text-slate-500">{errorMsg || 'Invoice record unavailable.'}</p>
          </div>
        ) : (
          <div className="invoice-quick-print-sheet max-w-[210mm] mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 text-slate-800 space-y-6">
            {/* Company & Document Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {String(cs?.company_name || COMPANY_CONFIG.name)}
                </p>
                <h2 className="text-xl font-black text-amber-700 tracking-tight">
                  COMMERCIAL INVOICE
                </h2>
                <p className="text-xs text-slate-500">
                  Date:{' '}
                  <span className="font-medium text-slate-700">
                    {toSafeDateString(inv.invoice_date)}
                  </span>
                </p>
              </div>
              <div className="sm:text-right space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Invoice Number
                </span>
                <div className="text-lg font-mono font-black text-slate-900">
                  {inv.invoice_number || 'INV'}
                </div>
                <div className="flex sm:justify-end pt-0.5">{getLightStatusBadge(inv.status)}</div>
              </div>
            </div>

            {/* Customer & Vehicle Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Billed To
                </div>
                <div className="font-bold text-sm text-slate-900">{custName}</div>
                {custCompany && <div className="text-slate-600">{custCompany}</div>}
                {custMobile && (
                  <div className="text-slate-600 font-mono">Phone: {custMobile}</div>
                )}
                {custEmail && <div className="text-slate-600">Email: {custEmail}</div>}
                {custAddress && <div className="text-slate-500">{custAddress}</div>}
              </div>

              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Rental &amp; Vehicle Details
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-y-1 text-slate-700">
                  <span className="text-slate-500">Due Date:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {toSafeDateString(inv.due_date || inv.invoice_date)}
                  </span>
                  {inv.payment_terms && (
                    <>
                      <span className="text-slate-500">Terms:</span>
                      <span className="font-medium text-slate-900">{String(inv.payment_terms)}</span>
                    </>
                  )}
                  {(vehicleName || vehicleReg) && (
                    <>
                      <span className="text-slate-500">Vehicle:</span>
                      <span className="font-medium text-slate-900 inline-flex items-center flex-wrap gap-1.5">
                        <Car size={12} className="text-slate-400" />
                        <span>{vehicleName || 'Assigned Vehicle'}</span>
                        {vehicleReg && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                            {vehicleReg}
                          </span>
                        )}
                      </span>
                    </>
                  )}
                  {rentalStart && rentalEnd && (
                    <>
                      <span className="text-slate-500">Rental Period:</span>
                      <span className="font-mono text-slate-800">
                        {toSafeDateString(rentalStart)} to {toSafeDateString(rentalEnd)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Items Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold uppercase text-[10px] tracking-wider">
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 w-16 text-right">Qty</th>
                    <th className="py-2.5 px-3 w-28 text-right">Unit Price</th>
                    <th className="py-2.5 px-3 w-32 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length > 0 ? (
                    items.map((item, idx) => {
                      const qty = toSafeNumber(item.quantity || 1)
                      const rate = toSafeNumber(item.unit_price)
                      const lineTotal =
                        item.line_total !== undefined && item.line_total !== null
                          ? toSafeNumber(item.line_total)
                          : qty * rate
                      return (
                        <tr key={item.id || idx} className="bg-white">
                          <td className="py-2.5 px-3 text-center text-slate-500 font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 font-medium">
                            {item.description || 'Service Item'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">{qty}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {rate.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {lineTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      )
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No itemized rows recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown & Bank Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start text-xs">
              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  Payment &amp; Bank Details
                </div>
                <div className="space-y-1 text-slate-700">
                  <div>
                    <span className="text-slate-500">Account Name:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {COMPANY_CONFIG.bank.accountName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Bank:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {COMPANY_CONFIG.bank.bankName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Account No:</span>{' '}
                    <span className="font-mono font-bold text-slate-900">
                      {COMPANY_CONFIG.bank.accountNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Swift Code:</span>{' '}
                    <span className="font-mono text-slate-800">
                      {COMPANY_CONFIG.bank.swiftCode}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatMoney(financials.subtotal, currency)}
                  </span>
                </div>

                {financials.discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>
                      Discount
                      {inv.discount_description ? ` (${String(inv.discount_description)})` : ''}
                    </span>
                    <span className="font-mono font-semibold">
                      - {formatMoney(financials.discountAmount, currency)}
                    </span>
                  </div>
                )}

                {deductionList.map((d, dIdx) => (
                  <div key={d.id || dIdx} className="flex justify-between text-rose-600">
                    <span>Deduction: {d.description}</span>
                    <span className="font-mono font-semibold">
                      - {formatMoney(d.amount, currency)}
                    </span>
                  </div>
                ))}

                {financials.additionalCharges > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Add. Charges
                      {inv.additional_charge_description
                        ? ` (${String(inv.additional_charge_description)})`
                        : ''}
                    </span>
                    <span className="font-mono font-semibold">
                      + {formatMoney(financials.additionalCharges, currency)}
                    </span>
                  </div>
                )}

                {financials.taxAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Tax ({financials.taxRate}%)</span>
                    <span className="font-mono font-semibold">
                      {formatMoney(financials.taxAmount, currency)}
                    </span>
                  </div>
                )}

                {financials.refundableDeposit > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>Refundable Deposit (Separate)</span>
                    <span className="font-mono font-semibold">
                      {formatMoney(financials.refundableDeposit, currency)}
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900 text-sm">
                  <span>Net Amount</span>
                  <span className="font-mono">{formatMoney(financials.netAmount, currency)}</span>
                </div>

                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Amount Paid</span>
                  <span className="font-mono">- {formatMoney(financials.amountPaid, currency)}</span>
                </div>

                <div
                  className={`p-3 rounded-xl border flex justify-between items-center ${
                    financials.balanceDue > 0.01
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="font-extrabold uppercase tracking-wide text-[11px]">
                    Balance Due
                  </span>
                  <span className="font-mono font-black text-base">
                    {formatMoney(financials.balanceDue, currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payments & Receipts Issued */}
            {inv.payments.length > 0 && (
              <div className="border-t border-slate-200 pt-4 space-y-2 no-print">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Recorded Payments &amp; Receipts
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inv.payments.map((p) => {
                    const receiptId = getReceiptId(p.receipt)
                    const receiptNumber = getReceiptNumber(p.receipt)
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono font-bold text-emerald-800">
                            {formatMoney(p.amount, p.currency || currency)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {toSafeDateString(p.payment_date)} •{' '}
                            {String(p.payment_method || 'payment').replace(/_/g, ' ')}
                          </div>
                        </div>
                        {receiptId && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const { filename } = await downloadReceiptPdfById(receiptId)
                                  toast.success(`Downloaded ${filename}`)
                                } catch (err: unknown) {
                                  toast.error(
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to download receipt PDF.'
                                  )
                                }
                              }}
                              className="px-2 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download size={12} />
                              <span>{receiptNumber || 'Receipt PDF'}</span>
                            </button>
                            <Link
                              href={`/dashboard/receipts/${receiptId}/preview`}
                              title="Open receipt preview"
                              className="p-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                            >
                              <ReceiptText size={13} />
                            </Link>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Notes & Prepared By */}
            {(inv.special_notes || inv.notes || inv.terms_and_conditions || inv.important_message) && (
              <div className="border-t border-slate-200 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11px] text-slate-600">
                {(inv.special_notes || inv.notes) && (
                  <div>
                    <div className="font-bold uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Special Notes
                    </div>
                    <p className="whitespace-pre-line">{String(inv.special_notes || inv.notes)}</p>
                  </div>
                )}
                {(inv.terms_and_conditions || inv.important_message) && (
                  <div>
                    <div className="font-bold uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Terms &amp; Conditions
                    </div>
                    <p className="whitespace-pre-line">
                      {String(inv.terms_and_conditions || inv.important_message)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )

  return createPortal(modalNode, document.body)
}
