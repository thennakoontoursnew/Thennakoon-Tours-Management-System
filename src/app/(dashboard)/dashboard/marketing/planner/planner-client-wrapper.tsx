'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Calendar,
  Car,
  Tag,
} from 'lucide-react'
import { NewContentModal, ContentFormValues, EditableContentItem } from '@/components/marketing/new-content-modal'
import {
  createContentItemAction,
  updateContentItemAction,
  changeContentStatusAction,
  archiveContentItemAction,
} from '../marketing-actions'

interface ContentRecord extends EditableContentItem {
  id: string
  content_number: string
  campaign?: { id: string; name: string } | Array<{ id: string; name: string }> | null
}

interface CampaignOption {
  id: string
  name: string
}

interface VehicleOption {
  id: string
  vehicle_name: string
  registration_number: string
}

interface PlannerClientWrapperProps {
  contentItems: ContentRecord[]
  campaigns: CampaignOption[]
  vehicles: VehicleOption[]
}

const PLANNER_STATUSES = [
  { key: 'idea', label: 'Idea', badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  { key: 'in_production', label: 'Editing', badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
  { key: 'scheduled', label: 'Scheduled', badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  { key: 'published', label: 'Posted', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
] as const

const PLATFORM_OPTIONS = ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn']

function mapRawStatusToStage(status: string): string {
  if (status === 'idea' || status === 'planned') return 'idea'
  if (status === 'in_production' || status === 'ready_for_review') return 'in_production'
  if (status === 'scheduled' || status === 'approved') return 'scheduled'
  if (status === 'published') return 'published'
  return 'idea'
}

function getCampaignName(campaign: ContentRecord['campaign']): string {
  if (!campaign) return ''
  if (Array.isArray(campaign)) return campaign[0]?.name || ''
  return campaign.name || ''
}

export function PlannerClientWrapper({
  contentItems,
  campaigns,
  vehicles,
}: PlannerClientWrapperProps) {
  const router = useRouter()
  const [modalOpen, setModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ContentRecord | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [platformFilter, setPlatformFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState<string | null>(null)

  const filteredItems = useMemo(() => {
    return contentItems.filter((item) => {
      const stage = mapRawStatusToStage(item.status)
      if (statusFilter !== 'all' && stage !== statusFilter) return false

      if (platformFilter !== 'all') {
        const plats = (item.platforms || []).map((p) => p.toLowerCase())
        const typeLower = (item.content_type || '').toLowerCase()
        if (!plats.includes(platformFilter.toLowerCase()) && !typeLower.includes(platformFilter.toLowerCase())) {
          return false
        }
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const hay = `${item.content_number} ${item.title} ${item.content_pillar || ''} ${
          item.notes || ''
        } ${getCampaignName(item.campaign)}`.toLowerCase()
        if (!hay.includes(q)) return false
      }

      return true
    })
  }, [contentItems, statusFilter, platformFilter, searchTerm])

  const countsByStage = useMemo(() => {
    const counts: Record<string, number> = { idea: 0, in_production: 0, scheduled: 0, published: 0 }
    contentItems.forEach((item) => {
      const st = mapRawStatusToStage(item.status)
      counts[st] = (counts[st] || 0) + 1
    })
    return counts
  }, [contentItems])

  const handleStatusChange = async (id: string, nextStatus: string) => {
    setBusyId(id)
    try {
      await changeContentStatusAction(id, nextStatus)
      router.refresh()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Status update failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Remove scheduled item "${title}"?`)) return
    setBusyId(id)
    try {
      await archiveContentItemAction(id)
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  const handleSaveModal = async (values: ContentFormValues, editId?: string) => {
    if (editId) {
      await updateContentItemAction(editId, values)
    } else {
      await createContentItemAction(values)
    }
    router.refresh()
  }

  return (
    <>
      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {PLANNER_STATUSES.map((st) => (
          <button
            key={st.key}
            type="button"
            onClick={() => setStatusFilter(statusFilter === st.key ? 'all' : st.key)}
            className={`p-4 bg-white dark:bg-slate-900 rounded-2xl border text-left transition-all cursor-pointer ${
              statusFilter === st.key
                ? 'border-amber-400 ring-1 ring-amber-400/30'
                : 'border-slate-200/80 dark:border-slate-800'
            }`}
          >
            <span className="text-[10px] font-bold uppercase text-slate-400 block">{st.label}</span>
            <span className="font-mono font-black text-xl text-slate-900 dark:text-white">
              {countsByStage[st.key] || 0}
            </span>
          </button>
        ))}
      </div>

      {/* Filter & Add Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search title, vehicle, campaign..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="all">All Platforms</option>
            {PLATFORM_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            {PLANNER_STATUSES.map((st) => (
              <option key={st.key} value={st.key}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingItem(null)
            setModalOpen(true)
          }}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
        >
          <Plus size={16} />
          <span>New Content Post / Reel</span>
        </button>
      </div>

      {/* Clean Schedule Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {filteredItems.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 italic">
            No scheduled content posts match your filter. Click &ldquo;New Content Post / Reel&rdquo; to add one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Scheduled Date</th>
                  <th className="py-3 px-4">Post / Reel Title</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4">Vehicle / Campaign Tag</th>
                  <th className="py-3 px-4">Stage Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                {filteredItems.map((item) => {
                  const stage = mapRawStatusToStage(item.status)
                  const stageMeta = PLANNER_STATUSES.find((s) => s.key === stage) || PLANNER_STATUSES[0]
                  const campName = getCampaignName(item.campaign)
                  const platforms =
                    item.platforms && item.platforms.length > 0 ? item.platforms : [item.content_type || 'Social']
                  const isBusy = busyId === item.id

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-850/40 transition-colors">
                      <td className="py-3 px-4 font-mono whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar size={12} className="text-amber-500" />
                          {item.planned_publish_at
                            ? new Date(item.planned_publish_at).toLocaleDateString()
                            : 'Unscheduled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <div className="font-mono text-[10px] font-bold text-amber-500">{item.content_number}</div>
                        <div className="font-bold text-slate-900 dark:text-white">{item.title}</div>
                        {item.caption && (
                          <div className="text-[11px] text-slate-400 line-clamp-1">{item.caption}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {platforms.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        <div className="space-y-0.5">
                          {item.notes && (
                            <div className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-semibold">
                              <Car size={11} className="text-amber-500" /> {item.notes}
                            </div>
                          )}
                          {campName && (
                            <div className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 ml-2">
                              <Tag size={11} /> {campName}
                            </div>
                          )}
                          {!item.notes && !campName && (
                            <span className="text-slate-400">{item.content_pillar || 'General'}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={isBusy}
                          value={stage}
                          onChange={(e) => handleStatusChange(item.id, e.target.value)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 cursor-pointer focus:outline-none ${stageMeta.badge}`}
                        >
                          {PLANNER_STATUSES.map((st) => (
                            <option key={st.key} value={st.key} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item)
                            setModalOpen(true)
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 hover:text-amber-600 cursor-pointer"
                          title="Edit Content"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(item.id, item.title)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/20 text-slate-500 hover:text-rose-500 cursor-pointer disabled:opacity-40"
                          title="Delete Content"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <NewContentModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditingItem(null)
        }}
        initialItem={editingItem}
        campaigns={campaigns}
        vehicles={vehicles}
        onSubmit={handleSaveModal}
      />
    </>
  )
}
