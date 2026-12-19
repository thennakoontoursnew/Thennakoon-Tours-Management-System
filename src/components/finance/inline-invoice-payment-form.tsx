'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { DollarSign, Loader2 } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface InlineInvoicePaymentFormProps {
  invoiceId: string
  balanceDue: number
  currency: string
}

export function InlineInvoicePaymentForm({
  invoiceId,
  balanceDue,
  currency,
}: InlineInvoicePaymentFormProps) {
  const router = useRouter()
  const [amount, setAmount] = useState<string>(balanceDue > 0 ? String(balanceDue) : '')
  const [paymentMethod, setPaymentMethod] = useState<string>('bank_transfer')
  const [referenceNumber, setReferenceNumber] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setErrorMsg(null)

    const numericAmount = Number(amount)
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      const msg = 'Please enter a valid positive payment amount.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setSubmitting(true)
    try {
      const res = await apiRequestJson<{
        paymentId?: string
        receiptNumber?: string
        receipt_number?: string
      }>('/api/payments', 'POST', {
        action: 'invoice_payment',
        invoiceId,
        amount: numericAmount,
        payment_method: paymentMethod,
        reference_number: referenceNumber.trim() || null,
      })

      if (!res.success) {
        const msg = res.error || 'Failed to record payment.'
        setErrorMsg(msg)
        toast.error(msg)
        return
      }

      const rcpt = res.receiptNumber || res.receipt_number
      toast.success(
        rcpt
          ? `Payment recorded and Receipt ${rcpt} issued.`
          : 'Payment recorded successfully.'
      )
      setReferenceNumber('')
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected payment error.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium">
          {errorMsg}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
            Amount ({currency}) <span className="text-rose-500">*</span>
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              if (errorMsg) setErrorMsg(null)
            }}
            className={`w-full p-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none font-mono ${
              errorMsg
                ? 'border-rose-500 ring-1 ring-rose-500/40'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
            Payment Method <span className="text-rose-500">*</span>
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full p-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="online">Online</option>
            <option value="cheque">Cheque</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
            Reference / Slip No
          </label>
          <input
            type="text"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="TXN-12345"
            className="w-full p-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 bg-emerald-500 text-white font-bold text-xs rounded-lg hover:bg-emerald-600 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {submitting ? <Loader2 size={14} className="animate-spin" /> : <DollarSign size={14} />}
          <span>{submitting ? 'Recording...' : 'Record Payment'}</span>
        </button>
      </div>
    </form>
  )
}
