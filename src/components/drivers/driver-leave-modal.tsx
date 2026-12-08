'use client'

import { useState } from 'react'
import { Calendar, X, AlertTriangle } from 'lucide-react'

interface DriverLeaveModalProps {
  isOpen: boolean
  driverId: string
  onClose: () => void
  onSubmit: (leaveData: {
    start_at: string
    end_at: string
    unavailability_type: string
    reason?: string
    notes?: string
  }) => Promise<{ success?: boolean; error?: string } | void>
}

export function DriverLeaveModal({
  isOpen,
  driverId,
  onClose,
  onSubmit,
}: DriverLeaveModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [startAt, setStartAt] = useState(() => new Date().toISOString().slice(0, 10))
  const [endAt, setEndAt] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10))
  const [leaveType, setLeaveType] = useState('annual_leave')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')

  if (!isOpen) return null

  const handleClose = () => {
    if (loading) return
    setErrorMsg(null)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!startAt || !endAt) {
      setErrorMsg('Start and End dates are required.')
      return
    }
    if (endAt < startAt) {
      setErrorMsg('End date cannot be earlier than Start date.')
      return
    }
    setLoading(true)
    try {
      const res = await onSubmit({
        start_at: `${startAt}T00:00:00.000Z`,
        end_at: `${endAt}T23:59:59.999Z`,
        unavailability_type: leaveType,
        reason: reason.trim() || undefined,
        notes: notes.trim() || undefined,
      })
      if (res && res.success === false) {
        setErrorMsg(res.error || 'Failed to set driver unavailability.')
        return
      }
      setReason('')
      setNotes('')
      onClose()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to set driver unavailability.')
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
              <Calendar size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Set Driver Unavailability / Leave</h2>
              <p className="text-[11px] text-slate-400">Block driver from booking assignments for specified period</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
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
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Unavailability Type</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
            >
              <option value="annual_leave">Annual Leave / Vacation</option>
              <option value="medical_leave">Medical Leave / Sick Leave</option>
              <option value="personal">Personal Emergency</option>
              <option value="training">Safety & Training Course</option>
              <option value="suspended">Administrative Suspension</option>
              <option value="other">Other Unavailability</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Start Date <span className="text-rose-500">*</span></label>
              <input
                type="date"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">End Date <span className="text-rose-500">*</span></label>
              <input
                type="date"
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Reason / Details</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Family function / Out of Colombo"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer"
            >
              {loading ? 'Saving...' : 'Set Unavailability'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
