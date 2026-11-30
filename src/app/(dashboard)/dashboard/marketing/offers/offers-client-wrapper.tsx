'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Edit3, Trash2, Calendar, Power, Tag } from 'lucide-react'
import { NewOfferModal, OfferFormValues, EditableOfferItem } from '@/components/marketing/new-offer-modal'
import {
  createOfferAction,
  updateOfferAction,
  toggleOfferStatusAction,
  deleteOfferAction,
} from '../marketing-actions'

interface OfferRecord extends EditableOfferItem {
  id: string
  offer_number: string
}

interface OffersClientWrapperProps {
  offers: OfferRecord[]
}

export function OffersClientWrapper({ offers }: OffersClientWrapperProps) {
  const router = useRouter()
  const [modalOpen, setModalOpen] = useState(false)
  const [editingOffer, setEditingOffer] = useState<OfferRecord | null>(null)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState<string | null>(null)

  const filteredOffers = useMemo(() => {
    return offers.filter((o) => {
      if (categoryFilter !== 'all' && o.offer_type !== categoryFilter) return false
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      return true
    })
  }, [offers, categoryFilter, statusFilter])

  const handleToggleStatus = async (offer: OfferRecord) => {
    setBusyId(offer.id)
    try {
      const nextStatus = offer.status === 'active' ? 'paused' : 'active'
      await toggleOfferStatusAction(offer.id, nextStatus)
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete offer "${name}"?`)) return
    setBusyId(id)
    try {
      await deleteOfferAction(id)
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  const handleSave = async (values: OfferFormValues, editId?: string) => {
    if (editId) {
      await updateOfferAction(editId, values)
    } else {
      await createOfferAction(values)
    }
    router.refresh()
  }

  return (
    <>
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Categories</option>
            <option value="Rental Offer">Rental Offers</option>
            <option value="Tourist Package">Tourist Packages</option>
            <option value="Owner Recruitment Drive">Owner Recruitment Drives</option>
            <option value="Corporate Promo">Corporate Promos</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="scheduled">Scheduled</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingOffer(null)
            setModalOpen(true)
          }}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus size={16} />
          <span>New Offer / Campaign</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredOffers.length > 0 ? (
          filteredOffers.map((o) => {
            const isBusy = busyId === o.id
            const isActive = o.status === 'active'

            return (
              <div
                key={o.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3.5 shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold text-amber-500 uppercase">
                      {o.offer_number}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                        {o.offer_type || 'Rental Offer'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isActive
                            ? 'bg-emerald-500/10 text-emerald-500'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {o.status}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 dark:text-white text-sm">{o.name}</h3>
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-500 mt-1">
                      <Tag size={12} /> {o.promo_code || 'NO-CODE'}
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-xl space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-500 font-medium">
                      <span>Discount / Benefit</span>
                      <span className="font-mono font-bold text-emerald-500">
                        {o.discount_type === 'percentage'
                          ? `${o.discount_value}% OFF`
                          : o.discount_type === 'fixed_amount'
                          ? `LKR ${Number(o.discount_value || 0).toLocaleString()} OFF`
                          : `Special Rate (${Number(o.discount_value || 0).toLocaleString()})`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} /> Validity
                      </span>
                      <span className="font-mono">
                        {o.start_at ? o.start_at.slice(0, 10) : 'Now'} →{' '}
                        {o.end_at ? o.end_at.slice(0, 10) : 'Ongoing'}
                      </span>
                    </div>
                  </div>

                  {(o.terms || o.description) && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {o.terms || o.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleStatus(o)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      isActive
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    <Power size={12} />
                    <span>{isActive ? 'Active (Pause)' : 'Paused (Activate)'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOffer(o)
                        setModalOpen(true)
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 hover:text-amber-600 cursor-pointer"
                      title="Edit Offer"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(o.id, o.name)}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/20 text-slate-500 hover:text-rose-500 cursor-pointer disabled:opacity-40"
                      title="Delete Offer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })
        ) : (
          <div className="col-span-full py-12 text-center text-xs text-slate-400 italic">
            No marketing offers or owner recruitment drives found. Click &ldquo;New Offer / Campaign&rdquo; above to add one.
          </div>
        )}
      </div>

      <NewOfferModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditingOffer(null)
        }}
        initialOffer={editingOffer}
        onSubmit={handleSave}
      />
    </>
  )
}
