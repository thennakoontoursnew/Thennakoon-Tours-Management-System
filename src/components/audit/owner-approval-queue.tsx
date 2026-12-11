'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  UserCheck,
  Car,
  Users,
  Briefcase,
  Loader2,
  MessageSquareText,
} from 'lucide-react'
import { toast } from '@/components/ui/app-toast'
import {
  formatLockableFieldLabel,
  formatLockableFieldValue,
  type EditApprovalRequestRow,
  type LockableEntityType,
} from '@/lib/audit/edit-lock'

interface OwnerApprovalQueueProps {
  initialRequests: EditApprovalRequestRow[]
  onResolved?: () => void
}

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all'

function getEntityMeta(entityType: LockableEntityType) {
  switch (entityType) {
    case 'vehicle':
      return {
        label: 'Vehicle',
        icon: <Car size={14} className="text-amber-600 dark:text-amber-400" />,
      }
    case 'customer':
      return {
        label: 'Customer',
        icon: <Users size={14} className="text-blue-600 dark:text-blue-400" />,
      }
    case 'vehicle_owner':
      return {
        label: 'Vehicle Owner',
        icon: <Briefcase size={14} className="text-violet-600 dark:text-violet-400" />,
      }
    case 'driver':
      return {
        label: 'Driver',
        icon: <UserCheck size={14} className="text-emerald-600 dark:text-emerald-400" />,
      }
  }
}

function formatColomboTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function OwnerApprovalQueue({ initialRequests, onResolved }: OwnerApprovalQueueProps) {
  const router = useRouter()
  const [requests, setRequests] = useState<EditApprovalRequestRow[]>(initialRequests)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending')
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [submittingId, setSubmittingId] = useState<string | null>(null)

  const counts = {
    pending: requests.filter((r) => r.status === 'pending').length,
    approved: requests.filter((r) => r.status === 'approved').length,
    rejected: requests.filter((r) => r.status === 'rejected').length,
    all: requests.length,
  }

  const visibleRequests = requests.filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter
  )

  const handleDecision = async (requestId: string, action: 'approve' | 'reject') => {
    if (submittingId) return
    setSubmittingId(requestId)
    try {
      const response = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          action,
          reviewNote: (reviewNotes[requestId] || '').trim() || undefined,
        }),
      })

      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean
        error?: string
        message?: string
        request?: EditApprovalRequestRow
      }

      if (!response.ok || !data.success) {
        toast.error(data.error || `Failed to ${action} request.`)
        return
      }

      if (data.request) {
        setRequests((prev) => prev.map((r) => (r.id === requestId ? data.request! : r)))
      }
      toast.success(
        data.message ||
          (action === 'approve' ? 'Edit approved and applied to record.' : 'Edit request rejected.')
      )
      router.refresh()
      onResolved?.()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unexpected error processing decision.')
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <div className="space-y-5">
      {/* Status Filter Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'pending', label: `Pending Review (${counts.pending})` },
              { key: 'approved', label: `Approved (${counts.approved})` },
              { key: 'rejected', label: `Rejected (${counts.rejected})` },
              { key: 'all', label: `All Requests (${counts.all})` },
            ] as Array<{ key: StatusFilter; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === item.key
                  ? 'bg-amber-400 text-slate-950 shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Approving applies proposed values immediately to the target record and logs to the Staff Activity Sheet.
        </p>
      </div>

      {/* Request Cards */}
      {visibleRequests.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 py-16 px-6 text-center">
          <CheckCircle2 size={32} className="mx-auto text-emerald-500 mb-2.5 opacity-80" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {statusFilter === 'pending'
              ? 'No pending staff edit requests awaiting approval'
              : `No ${statusFilter === 'all' ? '' : statusFilter + ' '}edit approval requests found`}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            When staff modify existing values on protected Vehicles, Customers, Owners, or Drivers, their requests appear here with side-by-side diffs.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRequests.map((req) => {
            const meta = getEntityMeta(req.entity_type)
            const diffKeys = Object.keys(req.proposed_changes || {})
            const emptyKeys = Object.keys(req.empty_additions || {})
            const isPending = req.status === 'pending'
            const isBusy = submittingId === req.id

            return (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs"
              >
                {/* Header */}
                <div className="px-5 py-4 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                      {meta.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {meta.label}
                        </span>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                          {req.entity_label || req.entity_id}
                        </h3>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>
                          Requested by{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {req.requested_by_name || 'Staff Member'}
                          </strong>
                          {req.requested_by_role
                            ? ` (${req.requested_by_role.replace(/_/g, ' ')})`
                            : ''}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{formatColomboTime(req.created_at)}</span>
                      </p>
                    </div>
                  </div>

                  <div>
                    {req.status === 'pending' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold">
                        <Clock size={12} />
                        <span>Pending Owner Approval</span>
                      </span>
                    )}
                    {req.status === 'approved' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold">
                        <CheckCircle2 size={12} />
                        <span>Approved &amp; Applied</span>
                      </span>
                    )}
                    {req.status === 'rejected' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[11px] font-bold">
                        <XCircle size={12} />
                        <span>Rejected</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 space-y-4">
                  {/* Staff Reason Note */}
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 flex items-start gap-2.5">
                    <MessageSquareText
                      size={16}
                      className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                    />
                    <div className="text-xs">
                      <span className="font-bold uppercase tracking-wider text-[10px] text-amber-700 dark:text-amber-300 block mb-0.5">
                        Staff Reason for Edit
                      </span>
                      <p className="text-slate-800 dark:text-slate-100 font-medium leading-relaxed">
                        {req.change_reason}
                      </p>
                    </div>
                  </div>

                  {/* Side-by-Side Diff Table */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-3.5">Field</th>
                          <th className="py-2.5 px-3.5">Existing / Old Value</th>
                          <th className="py-2.5 px-2 text-center w-8" />
                          <th className="py-2.5 px-3.5">Proposed New Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {diffKeys.map((fieldKey) => {
                          const oldVal = (req.previous_values || {})[fieldKey]
                          const newVal = (req.proposed_changes || {})[fieldKey]
                          return (
                            <tr key={fieldKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                              <td className="py-2.5 px-3.5 font-bold text-slate-700 dark:text-slate-200">
                                {formatLockableFieldLabel(fieldKey)}
                              </td>
                              <td className="py-2.5 px-3.5 font-mono text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50/40 dark:bg-rose-500/5">
                                {formatLockableFieldValue(oldVal)}
                              </td>
                              <td className="py-2.5 px-2 text-center text-slate-400">
                                <ArrowRight size={13} className="mx-auto" />
                              </td>
                              <td className="py-2.5 px-3.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50/40 dark:bg-emerald-500/5">
                                {formatLockableFieldValue(newVal)}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {emptyKeys.length > 0 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 rounded-xl px-3 py-2">
                      Note: {emptyKeys.length} previously empty field(s) (
                      {emptyKeys.map(formatLockableFieldLabel).join(', ')}) were already saved directly without requiring approval.
                    </p>
                  )}

                  {/* Actions or Resolution Summary */}
                  {isPending ? (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                      <input
                        type="text"
                        value={reviewNotes[req.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional owner review note (visible in audit trail)..."
                        disabled={isBusy}
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(req.id, 'reject')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {isBusy ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(req.id, 'approve')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
                        >
                          {isBusy ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <ShieldAlert size={14} />
                          )}
                          <span>Approve &amp; Apply</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Reviewed by{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {req.reviewed_by_name || 'Owner'}
                        </strong>{' '}
                        on <span className="font-mono">{formatColomboTime(req.reviewed_at)}</span>
                      </span>
                      {req.review_note && (
                        <span className="italic text-slate-600 dark:text-slate-300">
                          &ldquo;{req.review_note}&rdquo;
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
