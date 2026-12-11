'use client'

import { useMemo } from 'react'
import { Lock, ShieldCheck, ShieldAlert, Unlock, MessageSquareText, CheckCircle2 } from 'lucide-react'
import {
  classifyEntityEditChanges,
  formatLockableFieldLabel,
  getLockFieldsForEntity,
  type EditLockClassification,
  type LockableEntityType,
} from '@/lib/audit/edit-lock'

export interface EditLockClientStatus {
  isOwner: boolean
  isProtected: boolean
  classification: EditLockClassification
  requiresReason: boolean
}

export function evaluateClientEditLock(params: {
  entityType: LockableEntityType
  userRole: string | null | undefined
  staffEditCount: number | null | undefined
  existingRow: Record<string, unknown>
  nextValues: Record<string, unknown>
}): EditLockClientStatus {
  const isOwner = params.userRole === 'owner'
  const editCount = Number(params.staffEditCount || 0)
  const isProtected = !isOwner && editCount >= 1
  const classification = classifyEntityEditChanges({
    existingRow: params.existingRow,
    nextValues: params.nextValues,
    trackKeys: getLockFieldsForEntity(params.entityType),
  })
  const requiresReason = isProtected && classification.modifiedExistingFields.length > 0
  return { isOwner, isProtected, classification, requiresReason }
}

interface EditLockBannerProps {
  entityType: LockableEntityType
  userRole: string | null | undefined
  staffEditCount: number | null | undefined
  existingRow: Record<string, unknown>
  nextValues: Record<string, unknown>
  changeReason: string
  onChangeReason: (reason: string) => void
  compact?: boolean
}

export function EditLockBanner({
  entityType,
  userRole,
  staffEditCount,
  existingRow,
  nextValues,
  changeReason,
  onChangeReason,
  compact = false,
}: EditLockBannerProps) {
  const status = useMemo(
    () =>
      evaluateClientEditLock({
        entityType,
        userRole,
        staffEditCount,
        existingRow,
        nextValues,
      }),
    [entityType, userRole, staffEditCount, existingRow, nextValues]
  )

  const { isOwner, isProtected, classification, requiresReason } = status
  const reasonTrimmed = changeReason.trim()

  if (isOwner) {
    return (
      <div
        className={`rounded-2xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/10 flex items-center justify-between gap-3 ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div className="flex items-center gap-2.5 text-xs">
          <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <span className="font-bold text-emerald-800 dark:text-emerald-300">
              Owner Direct Edit Access
            </span>
            <span className="text-emerald-700/80 dark:text-emerald-300/80 ml-1.5">
              Changes apply immediately and are recorded with field diffs in the Staff Activity Log Sheet.
            </span>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shrink-0">
          OWNER UNLOCKED
        </span>
      </div>
    )
  }

  if (!isProtected) {
    return (
      <div
        className={`rounded-2xl border border-blue-200 dark:border-blue-500/25 bg-blue-50/70 dark:bg-blue-500/10 flex items-center justify-between gap-3 ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div className="flex items-center gap-2.5 text-xs">
          <Unlock size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <span className="font-bold text-blue-900 dark:text-blue-200">
              Initial Entry / 1st Staff Edit Unlocked
            </span>
            <span className="text-blue-700/90 dark:text-blue-300/80 ml-1.5">
              Saving edits now will lock existing non-empty fields against silent future changes.
            </span>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold shrink-0">
          1ST EDIT FREE
        </span>
      </div>
    )
  }

  return (
    <div
      className={`rounded-2xl border ${
        requiresReason
          ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10'
          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50'
      } space-y-3 ${compact ? 'p-3.5' : 'p-4'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          {requiresReason ? (
            <ShieldAlert size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <Lock size={15} className="text-slate-600 dark:text-slate-300 shrink-0" />
          )}
          <span className="font-bold text-slate-900 dark:text-white">
            Protected Record (Staff Edit Lock Active)
          </span>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-slate-950 text-amber-400 text-[10px] font-bold">
          REQUIRES REASON FOR EXISTING FIELDS
        </span>
      </div>

      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
        Previously <strong>empty fields</strong> can still be filled and saved immediately. Modifying any{' '}
        <strong>already populated field</strong> requires a Reason Note below and{' '}
        <strong>Owner Approval</strong> before changes take effect.
      </p>

      {classification.addedEmptyFields.length > 0 && (
        <div className="flex items-start gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 rounded-xl px-3 py-2">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
          <span>
            <strong>{classification.addedEmptyFields.length} empty field(s)</strong> will save immediately:{' '}
            {classification.addedEmptyFields.map(formatLockableFieldLabel).join(', ')}
          </span>
        </div>
      )}

      {requiresReason && (
        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            Protected fields modified ({classification.modifiedExistingFields.length}):{' '}
            <span className="font-bold">
              {classification.modifiedExistingFields.map(formatLockableFieldLabel).join(', ')}
            </span>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200 mb-1">
              <MessageSquareText size={13} />
              <span>Reason for Editing (Required for Owner Approval) *</span>
            </label>
            <textarea
              rows={compact ? 2 : 3}
              value={changeReason}
              onChange={(e) => onChangeReason(e.target.value)}
              placeholder="Explain why these existing fields need changing (e.g. 'Customer updated NIC spelling per renewed card copy')..."
              className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {reasonTrimmed.length > 0 && reasonTrimmed.length < 5 && (
              <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                Please enter at least 5 characters explaining the reason.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
