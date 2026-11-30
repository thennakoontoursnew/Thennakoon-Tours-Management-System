'use client'

import { useState } from 'react'
import { Tag, X } from 'lucide-react'

export interface OfferFormValues {
  name: string
  offer_type: string
  discount_type: string
  discount_value: number
  promo_code: string | null
  start_at: string | null
  end_at: string | null
  terms: string | null
  description: string | null
  status: string
}

export interface EditableOfferItem {
  id: string
  name: string
  offer_type?: string | null
  discount_type?: string | null
  discount_value?: number | null
  promo_code?: string | null
  start_at?: string | null
  end_at?: string | null
  terms?: string | null
  description?: string | null
  status: string
}

interface NewOfferModalProps {
  isOpen: boolean
  onClose: () => void
  initialOffer?: EditableOfferItem | null
  onSubmit: (offerData: OfferFormValues, editId?: string) => Promise<void>
}

export function NewOfferModal(props: NewOfferModalProps) {
  if (!props.isOpen) return null
  return <NewOfferModalForm key={props.initialOffer?.id ?? 'new'} {...props} />
}

function getDefaultEndDateIso(): string {
  const date = new Date()
  date.setDate(date.getDate() + 30)
  return date.toISOString().slice(0, 10)
}

function NewOfferModalForm({ onClose, initialOffer, onSubmit }: NewOfferModalProps) {
  const [loading, setLoading] = useState(false)
  const [name, setName] = useState(() => initialOffer?.name || '')
  const [offerType, setOfferType] = useState(() => initialOffer?.offer_type || 'Rental Offer')
  const [discountType, setDiscountType] = useState(() => initialOffer?.discount_type || 'percentage')
  const [discountValue, setDiscountValue] = useState(() =>
    initialOffer ? Number(initialOffer.discount_value || 0) : 10
  )
  const [promoCode, setPromoCode] = useState(() => initialOffer?.promo_code || '')
  const [startDate, setStartDate] = useState(() =>
    initialOffer?.start_at ? initialOffer.start_at.slice(0, 10) : new Date().toISOString().slice(0, 10)
  )
  const [endDate, setEndDate] = useState(() =>
    initialOffer?.end_at ? initialOffer.end_at.slice(0, 10) : getDefaultEndDateIso()
  )
  const [terms, setTerms] = useState(() => initialOffer?.terms || initialOffer?.description || '')
  const [status, setStatus] = useState(() => initialOffer?.status || 'active')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return

    setLoading(true)
    try {
      await onSubmit(
        {
          name: name.trim(),
          offer_type: offerType,
          discount_type: discountType,
          discount_value: Number(discountValue || 0),
          promo_code: promoCode.trim().toUpperCase() || null,
          start_at: startDate ? `${startDate}T00:00:00.000Z` : null,
          end_at: endDate ? `${endDate}T23:59:59.000Z` : null,
          terms: terms.trim() || null,
          description: terms.trim() || null,
          status,
        },
        initialOffer?.id
      )
      onClose()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to save offer')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <Tag size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {initialOffer ? 'Edit Offer / Promotion' : 'Create Offer or Recruitment Drive'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Configure rental discounts, tourist packages, or owner recruitment promos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Offer / Drive Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Winter Tourist Package 15% Off or KDH Owner Sign-On Bonus"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Category</label>
              <select
                value={offerType}
                onChange={(e) => setOfferType(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                <option value="Rental Offer">Rental Offer</option>
                <option value="Tourist Package">Tourist Package</option>
                <option value="Owner Recruitment Drive">Owner Recruitment Drive</option>
                <option value="Corporate Promo">Corporate Promo</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
                <option value="expired">Expired</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Discount Type
              </label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_amount">Fixed LKR</option>
                <option value="special_rate">Special Rate</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Value</label>
              <input
                type="number"
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(Number(e.target.value))}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Promo Code</label>
              <input
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="SEASON15"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-amber-500 uppercase font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Discount Terms &amp; Package Notes
            </label>
            <textarea
              rows={2}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="e.g. Valid for minimum 5-day bookings or 12-month KDH owner agreements."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs shadow-xs cursor-pointer"
            >
              {loading ? 'Saving...' : initialOffer ? 'Save Offer' : 'Create Offer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
