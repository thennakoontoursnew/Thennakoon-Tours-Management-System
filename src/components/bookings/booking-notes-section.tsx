'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Plus } from 'lucide-react'
import { EntityNoteModal } from '@/components/ui/entity-note-modal'

export interface BookingNoteItem {
  id: string
  note: string
  note_type?: string | null
  is_important?: boolean | null
  created_at: string
  author_name?: string | null
}

interface BookingNotesSectionProps {
  bookingId: string
  bookingNumber?: string | null
  notes: BookingNoteItem[]
}

export function BookingNotesSection({
  bookingId,
  bookingNumber,
  notes,
}: BookingNotesSectionProps) {
  const router = useRouter()
  const [isModalOpen, setIsModalOpen] = useState(false)

  return (
    <>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
            <FileText size={15} />
            <span>Internal Staff Notes &amp; Handover Log ({notes.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
          >
            <Plus size={13} />
            <span>Add Booking Note</span>
          </button>
        </div>

        {notes.length > 0 ? (
          <div className="space-y-3 text-xs">
            {notes.map((n) => (
              <div
                key={n.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-700 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 uppercase">
                      {(n.note_type || 'general').replace('_', ' ')}
                    </span>
                    {n.is_important && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-500 uppercase">
                        Important
                      </span>
                    )}
                    {n.author_name && (
                      <span className="text-[11px] font-semibold text-slate-500">by {n.author_name}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed whitespace-pre-wrap">
                  {n.note}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-slate-400 italic">
            No internal booking notes logged yet.
          </div>
        )}
      </div>

      <EntityNoteModal
        isOpen={isModalOpen}
        entityType="booking"
        entityId={bookingId}
        entityLabel={bookingNumber || undefined}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => router.refresh()}
      />
    </>
  )
}
