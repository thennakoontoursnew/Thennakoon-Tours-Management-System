'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Copy, DollarSign, Download, Eye, Loader2, Pencil } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { downloadCommercialInvoicePdfById } from '@/lib/documents/client-document-actions'
import { InvoiceQuickPreviewModal } from './invoice-quick-preview-modal'
import { RecordPaymentModal } from './record-payment-modal'
import { toast } from '@/components/ui/app-toast'
import { toSafeNumber } from '@/lib/utils/relation-utils'
import type {
  InvoiceListRow,
  InvoiceVehicleJoin,
} from '@/lib/finance/invoice-list-utils'

export type { InvoiceListRow, InvoiceVehicleJoin }

export interface PaymentTargetInvoice {
  invoiceId: string
  invoiceNumber: string
  balanceDue: number
  currency: string
}

export function renderLightInvoiceStatusBadge(status?: string | null) {
  const normalized = (status || 'draft').toLowerCase()
  switch (normalized) {
    case 'paid':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Paid
        </span>
      )
    case 'partially_paid':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
          Partially Paid
        </span>
      )
    case 'issued':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
          Issued
        </span>
      )
    case 'overdue':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          Overdue
        </span>
      )
    case 'void':
    case 'cancelled':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
          Cancelled
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
          Draft
        </span>
      )
  }
}

export function InvoiceRowQuickActions({
  invoice,
  downloading,
  duplicating = false,
  onRecordPayment,
  onPreview,
  onDownloadPdf,
  onDuplicate,
}: {
  invoice: InvoiceListRow
  downloading: boolean
  duplicating?: boolean
  onRecordPayment: (target: PaymentTargetInvoice) => void
  onPreview: (invoiceId: string) => void
  onDownloadPdf: (invoiceId: string) => void
  onDuplicate?: (invoiceId: string, invoiceNumber?: string) => void
}) {
  const balanceDue = toSafeNumber(invoice.balance_due)
  const statusLower = (invoice.status || '').toLowerCase()
  const showPayButton = balanceDue > 0.01 && statusLower !== 'cancelled' && statusLower !== 'void'
  const invoiceNumber = invoice.invoice_number || 'INV'
  const currency = invoice.currency || 'LKR'

  return (
    <div className="inline-flex items-center justify-end gap-1.5">
      {showPayButton && (
        <button
          type="button"
          onClick={() =>
            onRecordPayment({
              invoiceId: invoice.id,
              invoiceNumber,
              balanceDue,
              currency,
            })
          }
          title="Record Payment & Issue Receipt"
          aria-label={`Record payment for ${invoiceNumber}`}
          className="h-8 w-8 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300 inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <DollarSign size={15} strokeWidth={2.2} />
        </button>
      )}

      <button
        type="button"
        onClick={() => onPreview(invoice.id)}
        title="Quick Preview Invoice"
        aria-label={`Preview invoice ${invoiceNumber}`}
        className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <Eye size={15} />
      </button>

      <button
        type="button"
        onClick={() => onDownloadPdf(invoice.id)}
        disabled={downloading}
        title="Download Commercial Invoice PDF"
        aria-label={`Download PDF for ${invoiceNumber}`}
        className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-amber-700 hover:bg-amber-50 hover:border-amber-200 disabled:opacity-60 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
      </button>

      <Link
        href={`/dashboard/invoices/${invoice.id}/edit`}
        title="Edit Invoice"
        aria-label={`Edit invoice ${invoiceNumber}`}
        className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 inline-flex items-center justify-center transition-colors"
      >
        <Pencil size={14} />
      </Link>

      {onDuplicate && (
        <button
          type="button"
          onClick={() => onDuplicate(invoice.id, invoiceNumber)}
          disabled={duplicating}
          title="Duplicate Invoice (New Draft +1)"
          aria-label={`Duplicate invoice ${invoiceNumber}`}
          className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
        >
          {duplicating ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
        </button>
      )}
    </div>
  )
}

export function InvoiceQuickModalsHost({
  previewInvoiceId,
  paymentTarget,
  onClosePreview,
  onOpenPayment,
  onClosePayment,
}: {
  previewInvoiceId: string | null
  paymentTarget: PaymentTargetInvoice | null
  onClosePreview: () => void
  onOpenPayment: (target: PaymentTargetInvoice) => void
  onClosePayment: () => void
}) {
  return (
    <>
      <InvoiceQuickPreviewModal
        invoiceId={previewInvoiceId}
        onClose={onClosePreview}
        onRecordPayment={(info) => {
          onClosePreview()
          onOpenPayment(info)
        }}
      />

      <RecordPaymentModal
        isOpen={Boolean(paymentTarget)}
        invoiceId={paymentTarget?.invoiceId || ''}
        invoiceNumber={paymentTarget?.invoiceNumber || ''}
        balanceDue={paymentTarget?.balanceDue || 0}
        currency={paymentTarget?.currency || 'LKR'}
        onClose={onClosePayment}
        onSubmit={async ({ amount, payment_method, reference_number, notes }) => {
          if (!paymentTarget) return
          const res = await apiRequestJson<{
            paymentId?: string
            paymentNumber?: string
            receiptId?: string
            receiptNumber?: string
            payment_id?: string
            payment_number?: string
            receipt_id?: string
            receipt_number?: string
          }>('/api/payments', 'POST', {
            action: 'invoice_payment',
            invoiceId: paymentTarget.invoiceId,
            amount,
            payment_method,
            reference_number,
            notes,
          })
          if (!res?.success) {
            throw new Error(res?.error || 'Failed to record invoice payment.')
          }
          return {
            paymentId: (res.paymentId ?? res.payment_id) ?? undefined,
            paymentNumber: (res.paymentNumber ?? res.payment_number) ?? undefined,
            receiptId: (res.receiptId ?? res.receipt_id) ?? undefined,
            receiptNumber: (res.receiptNumber ?? res.receipt_number) ?? undefined,
          }
        }}
      />
    </>
  )
}

export function useInvoiceQuickActionState() {
  const router = useRouter()
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<PaymentTargetInvoice | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const handleDownloadPdf = async (invoiceId: string) => {
    if (downloadingId) return
    setDownloadingId(invoiceId)
    try {
      const { filename } = await downloadCommercialInvoicePdfById(invoiceId)
      toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate invoice PDF.')
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDuplicateInvoice = async (invoiceId: string, invoiceNumber?: string) => {
    if (duplicatingId) return
    setDuplicatingId(invoiceId)
    try {
      const res = await apiRequestJson<{ invoiceId?: string; invoiceNumber?: string }>(
        '/api/invoices',
        'POST',
        { action: 'duplicate', id: invoiceId }
      )
      if (!res.success || !res.invoiceId) {
        toast.error(res.error || 'Failed to duplicate invoice.')
        return
      }
      toast.success(
        res.invoiceNumber
          ? `Duplicated ${invoiceNumber || 'invoice'} as Draft ${res.invoiceNumber}.`
          : 'Invoice duplicated as a new Draft.'
      )
      router.push(`/dashboard/invoices/${res.invoiceId}`)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to duplicate invoice.')
    } finally {
      setDuplicatingId(null)
    }
  }

  return {
    previewInvoiceId,
    setPreviewInvoiceId,
    paymentTarget,
    setPaymentTarget,
    downloadingId,
    duplicatingId,
    handleDownloadPdf,
    handleDuplicateInvoice,
  }
}
