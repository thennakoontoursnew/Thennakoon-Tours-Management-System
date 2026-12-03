'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Loader2,
  ReceiptText,
  X,
} from 'lucide-react'
import { toast } from '@/components/ui/app-toast'
import { downloadReceiptPdfById } from '@/lib/documents/client-document-actions'

export interface RecordPaymentResult {
  paymentId?: string
  paymentNumber?: string
  receiptId?: string
  receiptNumber?: string
}

interface RecordPaymentModalProps {
  isOpen: boolean
  invoiceId: string
  invoiceNumber: string
  balanceDue: number
  currency?: string
  onClose: () => void
  onSubmit: (paymentData: {
    amount: number
    payment_method: string
    reference_number?: string
    notes?: string
  }) => Promise<RecordPaymentResult | void>
  onRecorded?: (result?: RecordPaymentResult) => void
}

export function RecordPaymentModal(props: RecordPaymentModalProps) {
  if (!props.isOpen) return null
  return <RecordPaymentModalForm key={`${props.invoiceId}-${props.balanceDue}`} {...props} />
}

function RecordPaymentModalForm({
  invoiceNumber,
  balanceDue,
  currency = 'LKR',
  onClose,
  onSubmit,
  onRecorded,
}: RecordPaymentModalProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [downloadingReceipt, setDownloadingReceipt] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [amount, setAmount] = useState(balanceDue > 0 ? balanceDue.toFixed(2) : '')
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [receiptState, setReceiptState] = useState<{
    receiptId: string
    receiptNumber?: string
    paymentNumber?: string
    amountPaid: number
  } | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setErrorMsg(null)

    const numAmount = Number(amount)
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      const msg = 'Please enter a valid payment amount greater than 0.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    if (numAmount > balanceDue + 0.01) {
      const msg = `Payment amount (${currency} ${numAmount.toLocaleString()}) exceeds current balance due (${currency} ${balanceDue.toLocaleString()}).`
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    try {
      const result = await onSubmit({
        amount: numAmount,
        payment_method: paymentMethod,
        reference_number: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      })

      toast.success(
        result?.receiptNumber
          ? `Payment recorded & Receipt ${result.receiptNumber} issued.`
          : 'Payment recorded & official receipt issued.'
      )

      router.refresh()
      onRecorded?.(result || undefined)

      if (result?.receiptId) {
        setReceiptState({
          receiptId: result.receiptId,
          receiptNumber: result.receiptNumber,
          paymentNumber: result.paymentNumber,
          amountPaid: numAmount,
        })
      } else {
        onClose()
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to record payment.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleDownloadReceipt = async () => {
    if (!receiptState?.receiptId || downloadingReceipt) return
    setDownloadingReceipt(true)
    try {
      const { filename } = await downloadReceiptPdfById(receiptState.receiptId)
      toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to download receipt PDF.')
    } finally {
      setDownloadingReceipt(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Record Payment for ${invoiceNumber}`}
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-xl text-slate-900">
        {/* Clean Light Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
              <DollarSign size={18} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm">
                Record Payment — {invoiceNumber}
              </h2>
              <p className="text-[11px] text-slate-500">
                Balance Due:{' '}
                <span className="font-mono font-semibold text-amber-700">
                  {currency} {balanceDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {receiptState ? (
          <div className="p-6 space-y-5 text-xs">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 size={19} className="text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-emerald-900 text-sm">
                  Payment Recorded &amp; Receipt Generated
                </p>
                <p className="text-emerald-800">
                  Recorded{' '}
                  <strong className="font-mono">
                    {currency}{' '}
                    {receiptState.amountPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </strong>{' '}
                  against <strong>{invoiceNumber}</strong>.
                </p>
                <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-emerald-700">
                  {receiptState.paymentNumber && (
                    <span>
                      Payment #: <strong>{receiptState.paymentNumber}</strong>
                    </span>
                  )}
                  {receiptState.receiptNumber && (
                    <span>
                      Receipt #: <strong>{receiptState.receiptNumber}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={handleDownloadReceipt}
                disabled={downloadingReceipt}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-900 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                {downloadingReceipt ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                <span>{downloadingReceipt ? 'Preparing PDF...' : 'Download Receipt PDF'}</span>
              </button>

              <Link
                href={`/dashboard/receipts/${receiptState.receiptId}/preview`}
                className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold rounded-xl text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <ReceiptText size={14} />
                <span>View Receipt</span>
                <ExternalLink size={12} />
              </Link>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Payment Amount ({currency}) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                max={balanceDue}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-mono font-bold text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Payment Method <span className="text-rose-500">*</span>
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                >
                  <option value="bank_transfer">Bank Transfer (Deposit)</option>
                  <option value="cash">Cash</option>
                  <option value="card">Credit / Debit Card</option>
                  <option value="online">Online Payment</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ref / Slip Number
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. TRF-99881122"
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Notes / Remarks
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Record payment details or bank branch..."
                className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-200 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                <span>{loading ? 'Recording...' : 'Record Payment & Issue Receipt'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
