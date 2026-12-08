'use client'

import { AlertTriangle, CheckCircle2, EyeOff } from 'lucide-react'

interface VehicleAvailabilityBarProps {
  availableCount: number
  unavailableCount: number
  dateRangeLabel: string
  showUnavailable: boolean
  onToggleShowUnavailable: (checked: boolean) => void
  isRefreshing?: boolean
}

export function VehicleAvailabilityBar({
  availableCount,
  unavailableCount,
  dateRangeLabel,
  showUnavailable,
  onToggleShowUnavailable,
  isRefreshing = false,
}: VehicleAvailabilityBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
          availableCount > 0
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
            : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-300'
        }`}
      >
        <CheckCircle2 size={13} />
        <span>
          Showing {availableCount} Available Vehicle{availableCount === 1 ? '' : 's'} for{' '}
          {dateRangeLabel}
          {unavailableCount > 0 ? ` (${unavailableCount} Unavailable Hidden)` : ''}
        </span>
        {isRefreshing && (
          <span className="ml-1 text-[10px] opacity-75 font-medium">• Syncing...</span>
        )}
      </div>

      {unavailableCount > 0 && (
        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showUnavailable}
            onChange={(e) => onToggleShowUnavailable(e.target.checked)}
            className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
          />
          <EyeOff size={12} className="opacity-70" />
          <span>Show unavailable vehicles</span>
        </label>
      )}
    </div>
  )
}

export function VehicleConflictBanner({ reason }: { reason: string | null }) {
  if (!reason) return null
  return (
    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center gap-2">
      <AlertTriangle size={15} className="shrink-0 text-amber-500" />
      <span>
        Selected vehicle is already booked/unavailable for these dates ({reason}) — please pick an available vehicle.
      </span>
    </div>
  )
}
