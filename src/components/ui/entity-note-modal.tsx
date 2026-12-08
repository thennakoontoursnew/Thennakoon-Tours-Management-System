'use client'

import { useState } from 'react'
import { FileText, X, AlertTriangle } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

export type NoteModalEntityType = 'customer' | 'driver' | 'vehicle' | 'booking'

interface EntityNoteModalProps {
  isOpen: boolean
  entityType: NoteModalEntityType
  entityId: string
  entityLabel?: string
  onClose: () => void
  onSuccess?: () => void
}

const ENTITY_META: Record<NoteModalEntityType, { title: string; subtitle: string; categories: Array<{ value: string; label: string }> }> = {
  customer: {
    title: 'Add Internal Customer Note',
    subtitle: 'Internal operational log — never visible to customer',
    categories: [
      { value: 'general', label: 'General Operational Note' },
      { value: 'payment', label: 'Payment / Finance Discussion' },
      { value: 'risk', label: 'Risk / Compliance Alert' },
      { value: 'vip', label: 'VIP Preference / Special Instruction' },
      { value: 'follow_up', label: 'Follow-Up Reminder' },
    ],
  },
  driver: {
    title: 'Add Internal Driver Note',
    subtitle: 'Staff log for driver conduct, dispatch & compliance notes',
    categories: [
      { value: 'general', label: 'General Dispatch Note' },
      { value: 'compliance', label: 'License / Compliance Reminder' },
      { value: 'conduct', label: 'Conduct / Performance Note' },
      { value: 'availability', label: 'Schedule / Availability Note' },
    ],
  },
  vehicle: {
    title: 'Add Internal Vehicle Note',
    subtitle: 'Maintenance observations, tyre/body notes & owner coordination',
    categories: [
      { value: 'general', label: 'General Fleet Note' },
      { value: 'maintenance', label: 'Mechanical / Service Observation' },
      { value: 'body_damage', label: 'Body Condition / Scratch Note' },
      { value: 'owner_sync', label: 'Owner Coordination Note' },
    ],
  },
  booking: {
    title: 'Add Internal Booking Note',
    subtitle: 'Dispatch instructions, handover notes & special guest requests',
    categories: [
      { value: 'general', label: 'General Booking Note' },
      { value: 'dispatch', label: 'Driver / Vehicle Dispatch Note' },
      { value: 'handover', label: 'Pickup / Return Handover Note' },
      { value: 'billing', label: 'Billing / Deposit Settlement Note' },
    ],
  },
}

export function EntityNoteModal({
  isOpen,
  entityType,
  entityId,
  entityLabel,
  onClose,
  onSuccess,
}: EntityNoteModalProps) {
  const meta = ENTITY_META[entityType]
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [noteType, setNoteType] = useState(meta.categories[0]?.value || 'general')
  const [isImportant, setIsImportant] = useState(false)

  if (!isOpen) return null

  const handleClose = () => {
    if (loading) return
    setErrorMsg(null)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!note.trim()) {
      setErrorMsg('Please enter note content before saving.')
      return
    }
    setLoading(true)
    try {
      const res = await apiRequestJson('/api/notes', 'POST', {
        entityType,
        entityId,
        note: note.trim(),
        note_type: noteType,
        is_important: isImportant,
      })
      if (!res.success) {
        const msg = res.error || 'Failed to save internal note.'
        setErrorMsg(msg)
        toast.error(msg)
        return
      }
      toast.success('Internal note saved.')
      setNote('')
      setNoteType(meta.categories[0]?.value || 'general')
      setIsImportant(false)
      onSuccess?.()
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save internal note.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl space-y-0">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {meta.title}
                {entityLabel ? ` · ${entityLabel}` : ''}
              </h2>
              <p className="text-[11px] text-slate-400">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Note Category / Type
            </label>
            <select
              value={noteType}
              onChange={(e) => setNoteType(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl border border-slate-200 dark:border-slate-700"
            >
              {meta.categories.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Note Details *
            </label>
            <textarea
              required
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write important internal instructions, observations or verification details..."
              className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl border border-slate-200 dark:border-slate-700"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer p-2.5 rounded-xl bg-rose-500/5 border border-rose-500/20">
            <input
              type="checkbox"
              checked={isImportant}
              onChange={(e) => setIsImportant(e.target.checked)}
              className="w-4 h-4 rounded accent-rose-500 cursor-pointer"
            />
            <span className="font-bold text-rose-600 dark:text-rose-400">Mark as Important Alert Note</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
