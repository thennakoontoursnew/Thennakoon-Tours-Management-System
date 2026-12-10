'use client'

import { AlertCircle, CheckCircle2, Cloud, Loader2, X } from 'lucide-react'
import {
  formatFileBytes,
  type BatchUploadProgressState,
  type FileItemProgressState,
} from '@/lib/api/upload-with-progress'

interface UploadProgressPanelProps {
  progress: BatchUploadProgressState | null
  onCancel?: () => void
  className?: string
  compact?: boolean
}

export function UploadProgressPanel({
  progress,
  onCancel,
  className = '',
  compact = false,
}: UploadProgressPanelProps) {
  if (!progress) return null

  const activeItem =
    (progress.currentFileId && progress.itemStates[progress.currentFileId]) ||
    Object.values(progress.itemStates).find((i) => i.phase === 'uploading' || i.phase === 'syncing_pcloud')

  const isDone = progress.phase === 'done'
  const isError = progress.phase === 'error'
  const isSyncing = activeItem?.phase === 'syncing_pcloud' || progress.phase === 'syncing_pcloud'

  const borderClasses = isError
    ? 'border-red-200 bg-red-50/90 text-red-900'
    : isDone
      ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
      : 'border-amber-200 bg-gradient-to-br from-amber-50/95 via-white to-emerald-50/50 text-slate-900'

  const barClasses = isError
    ? 'bg-red-500'
    : isDone
      ? 'bg-emerald-500'
      : isSyncing
        ? 'bg-gradient-to-r from-amber-500 via-sky-500 to-emerald-500'
        : 'bg-gradient-to-r from-amber-500 via-amber-400 to-emerald-500'

  return (
    <div
      className={`rounded-xl border shadow-sm transition-all ${compact ? 'p-3' : 'p-4'} ${borderClasses} ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          {isError ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : isDone ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : isSyncing ? (
            <Cloud className="w-4 h-4 text-sky-600 animate-pulse shrink-0" />
          ) : (
            <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />
          )}
          <span className="text-xs font-bold tracking-tight truncate">
            {isDone
              ? `Upload Complete (${progress.completedFiles}/${progress.totalFiles}${
                  progress.failedFiles > 0 ? `, ${progress.failedFiles} failed` : ''
                })`
              : isError
                ? `Upload Failed`
                : `File ${progress.currentFileIndex} of ${progress.totalFiles}`}
          </span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/90 border border-slate-200 text-slate-800 tabular-nums shrink-0">
            {progress.overallPercent}%
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-medium text-slate-600 tabular-nums">
            {formatFileBytes(progress.loadedBytes)} / {formatFileBytes(progress.totalBytes)}
          </span>
          {onCancel && !isDone && !isError && (
            <button
              type="button"
              onClick={onCancel}
              title="Cancel upload"
              className="p-1 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-100/70 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ease-out ${barClasses}`}
          style={{ width: `${Math.min(100, Math.max(0, progress.overallPercent))}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        <p className="truncate font-medium text-slate-700">
          {isDone ? (
            progress.failedFiles > 0 ? (
              `${progress.completedFiles} synced to pCloud, ${progress.failedFiles} failed.`
            ) : (
              `Synced ${progress.completedFiles} file${progress.completedFiles === 1 ? '' : 's'}${
                progress.syncTargetLabel ? ` to pCloud (${progress.syncTargetLabel})` : ''
              } ✓`
            )
          ) : isError ? (
            activeItem?.error || 'One or more files could not be uploaded.'
          ) : activeItem?.phase === 'syncing_pcloud' ? (
            <>
              Syncing <span className="font-semibold text-slate-900">{activeItem.fileName}</span> to pCloud
              {progress.syncTargetLabel ? ` (${progress.syncTargetLabel})` : ''}...
            </>
          ) : (
            <>
              Uploading <span className="font-semibold text-slate-900">{progress.currentFileName}</span>
              {activeItem
                ? ` • ${formatFileBytes(activeItem.loadedBytes)} / ${formatFileBytes(activeItem.totalBytes)} (${activeItem.percent}%)`
                : ''}
            </>
          )}
        </p>
      </div>
    </div>
  )
}

interface InlineItemProgressBarProps {
  item?: FileItemProgressState
  syncLabel?: string
}

export function InlineItemProgressBar({ item, syncLabel = 'Synced to pCloud ✓' }: InlineItemProgressBarProps) {
  if (!item) return null

  const badgeConfig: Record<FileItemProgressState['phase'], { label: string; classes: string }> = {
    queued: {
      label: 'Queued',
      classes: 'bg-slate-100 text-slate-600 border-slate-200',
    },
    uploading: {
      label: `${item.percent}%`,
      classes: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    syncing_pcloud: {
      label: 'Syncing pCloud…',
      classes: 'bg-sky-50 text-sky-800 border-sky-200',
    },
    done: {
      label: syncLabel,
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    error: {
      label: 'Failed',
      classes: 'bg-red-50 text-red-700 border-red-200',
    },
  }

  const badge = badgeConfig[item.phase]
  const barColor =
    item.phase === 'error'
      ? 'bg-red-500'
      : item.phase === 'done'
        ? 'bg-emerald-500'
        : item.phase === 'syncing_pcloud'
          ? 'bg-sky-500'
          : 'bg-amber-500'

  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border tabular-nums ${badge.classes}`}
        >
          {badge.label}
        </span>
        {item.phase === 'uploading' && (
          <span className="text-[10px] text-slate-500 tabular-nums">
            {formatFileBytes(item.loadedBytes)} / {formatFileBytes(item.totalBytes)}
          </span>
        )}
      </div>
      {item.phase !== 'queued' && (
        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-150 ${barColor}`}
            style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }}
          />
        </div>
      )}
      {item.phase === 'error' && item.error && (
        <p className="text-[10px] text-red-600 truncate" title={item.error}>
          {item.error}
        </p>
      )}
    </div>
  )
}
