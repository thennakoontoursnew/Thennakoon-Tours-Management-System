'use client'

import Link from 'next/link'
import { useState } from 'react'
import { DollarSign, Download, Eye, Loader2, Pencil } from 'lucide-react'
import { recordInvoicePaymentAction } from '@/app/(dashboard)/dashboard/invoices/finance-actions'
import { downloadCommercialInvoicePdfById } from '@/lib/documents/client-document-actions'
import { InvoiceQuickPreviewModal } from './invoice-quick-preview-modal'
import { RecordPaymentModal } from './record-payment-modal'
import { toast } from '@/components/ui/app-toast'
import {
  getCustomerMobile,
  getCustomerName,
  toSafeNumber,
  unwrapArrayRelation,
  unwrapSingleRelation,
} from '@/lib/utils/relation-utils'

export interface InvoiceVehicleJoin {
  brand?: string | null
  model?: string | null
  vehicle_name?: string | null
  registration_number?: string | null
}

export interface InvoiceListRow {
  id: string
  invoice_number?: string | null
  invoice_date?: string | null
  due_date?: string | null
  currency?: string | null
  grand_total?: number | null
  amount_paid?: number | null
  balance_due?: number | null
  status?: string | null
  customer_id?: string | null
  customer_snapshot?: Record<string, unknown> | null
  rental_vehicle_snapshot?: Record<string, unknown> | null
  customer?:
    | { full_name?: string | null; mobile?: string | null; whatsapp?: string | null }
    | Array<{ full_name?: string | null; mobile?: string | null; whatsapp?: string | null }>
    | null
  booking?:
    | {
        booking_number?: string | null
        booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
      }
    | Array<{
        booking_number?: string | null
        booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
      }>
    | null
}

export interface PaymentTargetInvoice {
  invoiceId: string
  invoiceNumber: string
  balanceDue: number
  currency: string
}

export function extractInvoiceCustomerInfo(inv: InvoiceListRow): { name: string; phone: string } {
  const snap =
    inv.customer_snapshot && typeof inv.customer_snapshot === 'object'
      ? inv.customer_snapshot
      : null
  const snapName = snap && typeof snap.full_name === 'string' ? snap.full_name.trim() : ''
  const snapPhone = snap && typeof snap.mobile === 'string' ? snap.mobile.trim() : ''

  return {
    name: snapName || getCustomerName(inv.customer, 'Valued Customer'),
    phone: snapPhone || getCustomerMobile(inv.customer),
  }
}

export function extractInvoiceVehicleInfo(inv: InvoiceListRow): {
  vehicleName: string
  plateNumber: string
} {
  const snap =
    inv.rental_vehicle_snapshot && typeof inv.rental_vehicle_snapshot === 'object'
      ? inv.rental_vehicle_snapshot
      : null
  const snapName = snap && typeof snap.vehicle_name === 'string' ? snap.vehicle_name.trim() : ''
  const snapReg =
    snap && typeof snap.registration_number === 'string' ? snap.registration_number.trim() : ''

  if (snapName || snapReg) {
    return {
      vehicleName: snapName || 'Assigned Vehicle',
      plateNumber: snapReg,
    }
  }

  const booking = unwrapSingleRelation<{
    booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
  }>(inv.booking)

  const bvList = unwrapArrayRelation<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }>(
    booking?.booking_vehicles
  )

  for (const bv of bvList) {
    const veh = unwrapSingleRelation<InvoiceVehicleJoin>(bv.vehicle)
    if (!veh) continue
    const makeModel = [veh.brand, veh.model]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .join(' ')
      .trim()
    const name = makeModel || (typeof veh.vehicle_name === 'string' ? veh.vehicle_name.trim() : '')
    const plate =
      typeof veh.registration_number === 'string' ? veh.registration_number.trim() : ''
    if (name || plate) {
      return {
        vehicleName: name || 'Assigned Vehicle',
        plateNumber: plate,
      }
    }
  }

  return {
    vehicleName: '',
    plateNumber: '',
  }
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
  onRecordPayment,
  onPreview,
  onDownloadPdf,
}: {
  invoice: InvoiceListRow
  downloading: boolean
  onRecordPayment: (target: PaymentTargetInvoice) => void
  onPreview: (invoiceId: string) => void
  onDownloadPdf: (invoiceId: string) => void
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
          const res = await recordInvoicePaymentAction(
            paymentTarget.invoiceId,
            amount,
            payment_method,
            reference_number,
            notes
          )
          return {
            paymentId: res.payment_id,
            paymentNumber: res.payment_number,
            receiptId: res.receipt_id,
            receiptNumber: res.receipt_number,
          }
        }}
      />
    </>
  )
}

export function useInvoiceQuickActionState() {
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<PaymentTargetInvoice | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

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

  return {
    previewInvoiceId,
    setPreviewInvoiceId,
    paymentTarget,
    setPaymentTarget,
    downloadingId,
    handleDownloadPdf,
  }
}
