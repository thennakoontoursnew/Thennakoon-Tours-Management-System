'use client'

import { useState } from 'react'
import { FileText, X } from 'lucide-react'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'

export interface ContentFormValues {
  title: string
  content_type: string
  platforms: string[]
  campaign_id?: string | null
  content_pillar?: string | null
  planned_publish_at: string | null
  status: string
  caption?: string | null
  notes?: string | null
}

export interface EditableContentItem {
  id: string
  title: string
  content_type?: string | null
  platforms?: string[] | null
  campaign_id?: string | null
  content_pillar?: string | null
  planned_publish_at?: string | null
  status: string
  caption?: string | null
  notes?: string | null
}

interface NewContentModalProps {
  isOpen: boolean
  onClose: () => void
  initialItem?: EditableContentItem | null
  campaigns?: Array<{ id: string; name: string }>
  vehicles?: Array<{ id: string; vehicle_name: string; registration_number: string }>
  onSubmit: (values: ContentFormValues, editId?: string) => Promise<void>
}

const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn']

const VALID_CONTENT_STATUSES = ['idea', 'in_production', 'scheduled', 'published']

export function NewContentModal(props: NewContentModalProps) {
  if (!props.isOpen) return null
  return <NewContentModalForm key={props.initialItem?.id ?? 'new'} {...props} />
}

function NewContentModalForm({
  onClose,
  initialItem,
  campaigns = [],
  vehicles = [],
  onSubmit,
}: NewContentModalProps) {
  const [loading, setLoading] = useState(false)
  const [title, setTitle] = useState(() => initialItem?.title || '')
  const [platform, setPlatform] = useState(() => initialItem?.platforms?.[0] || 'Facebook')
  const [contentType, setContentType] = useState(() => initialItem?.content_type || 'Vehicle Reel')
  const [status, setStatus] = useState(() =>
    initialItem?.status && VALID_CONTENT_STATUSES.includes(initialItem.status)
      ? initialItem.status
      : 'idea'
  )
  const [plannedPublishAt, setPlannedPublishAt] = useState(() =>
    initialItem?.planned_publish_at
      ? initialItem.planned_publish_at.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  )
  const [campaignId, setCampaignId] = useState(() => initialItem?.campaign_id || '')
  const [vehicleTag, setVehicleTag] = useState(() => initialItem?.notes || '')
  const [caption, setCaption] = useState(() => initialItem?.caption || '')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return

    setLoading(true)
    try {
      await onSubmit(
        {
          title: title.trim(),
          content_type: contentType,
          platforms: [platform],
          campaign_id: campaignId || null,
          content_pillar: vehicleTag || 'Vehicle Showcase',
          planned_publish_at: plannedPublishAt ? `${plannedPublishAt}T10:00:00.000Z` : null,
          status,
          caption: caption.trim() || null,
          notes: vehicleTag.trim() || null,
        },
        initialItem?.id
      )
      onClose()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to save content item')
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
              <FileText size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {initialItem ? 'Edit Scheduled Content' : 'New Social Post / Vehicle Reel'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Assign platform, vehicle/campaign tag, scheduled date, and production status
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
              Content Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. KDH Super GL Luxury Airport Transfer Reel"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Platform</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Format</label>
              <select
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                <option value="Vehicle Reel">Vehicle Reel</option>
                <option value="Promo Post">Promo Post</option>
                <option value="Carousel">Carousel</option>
                <option value="Short Video">Short Video</option>
                <option value="Owner Drive Ad">Owner Drive Ad</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
              >
                <option value="idea">Idea</option>
                <option value="in_production">Editing</option>
                <option value="scheduled">Scheduled</option>
                <option value="published">Posted</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Vehicle Tag
              </label>
              <SearchableVehicleCombobox
                vehicles={vehicles}
                value={
                  vehicles.find((v) => `${v.vehicle_name} (${v.registration_number})` === vehicleTag)?.id ||
                  ''
                }
                onChange={(vid) => {
                  if (!vid) {
                    setVehicleTag('')
                    return
                  }
                  const match = vehicles.find((v) => v.id === vid)
                  setVehicleTag(match ? `${match.vehicle_name} (${match.registration_number})` : '')
                }}
                availableOnly={false}
                placeholder="Search fleet vehicle by Reg No or Name..."
                triggerPlaceholder="General Fleet / Brand"
                emptyOptionLabel="General Fleet / Brand"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Campaign Tag
              </label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
              >
                <option value="">No Campaign Linked</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Scheduled Date
            </label>
            <input
              type="date"
              value={plannedPublishAt}
              onChange={(e) => setPlannedPublishAt(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Caption / Script Notes
            </label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write post caption, hook, or CTA..."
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
              {loading ? 'Saving...' : initialItem ? 'Save Changes' : 'Save Content Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
