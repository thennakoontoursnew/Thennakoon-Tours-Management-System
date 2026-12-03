'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import {
  AlertCircle,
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
import {
  downloadCommercialInvoicePdfById,
  downloadReceiptPdfById,
  fetchFullInvoiceForPdf,
  type FullInvoiceBundle,
} from '@/lib/documents/client-document-actions'
import { normalizeCommercialDocument } from '@/lib/documents/commercial-letterhead-utils'
import { CommercialDocumentSheet } from '@/components/documents/commercial-document-sheet'
import {
  getReceiptId,
  getReceiptNumber,
  toSafeDateString,
  toSafeNumber,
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
  const normalizedDoc = inv
    ? normalizeCommercialDocument({
        kind: 'invoice',
        record: inv,
        companySettings: bundle?.companySettings || null,
      })
    : null

  const custName = normalizedDoc?.leftRows?.[0]?.value || 'Valued Customer'
  const balanceDue =
    normalizedDoc?.balanceDue !== undefined
      ? normalizedDoc.balanceDue
      : toSafeNumber(inv?.balance_due)
  const currency = normalizedDoc?.currency || String(inv?.currency || 'LKR')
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

  const recordedPaymentsExtra =
    inv && inv.payments.length > 0 ? (
      <div className="border-t border-slate-200 pt-3 space-y-2 no-print">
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
                className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 text-xs"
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
                            err instanceof Error ? err.message : 'Failed to download receipt PDF.'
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
    ) : null

  const modalNode = (
    <div
      className="invoice-quick-preview-portal fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Invoice Quick Preview"
    >
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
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
              title="Open full invoice preview"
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

      {/* Scrollable Soft Slate Paper Canvas */}
      <div className="invoice-quick-preview-scroll flex-1 overflow-y-auto bg-slate-200/80 py-6 px-3 sm:px-6">
        {loading ? (
          <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl p-16 text-center space-y-3 shadow-xs">
            <Loader2 size={28} className="mx-auto text-amber-500 animate-spin" />
            <p className="text-xs font-semibold text-slate-500">Loading invoice letterhead preview...</p>
          </div>
        ) : errorMsg || !inv || !normalizedDoc ? (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
            <AlertCircle size={28} className="mx-auto text-rose-500" />
            <p className="text-sm font-bold text-slate-900">Unable to load invoice</p>
            <p className="text-xs text-slate-500">{errorMsg || 'Invoice record unavailable.'}</p>
          </div>
        ) : (
          <CommercialDocumentSheet
            document={normalizedDoc}
            extraAfterSummary={recordedPaymentsExtra}
          />
        )}
      </div>
    </div>
  )

  return createPortal(modalNode, document.body)
}
