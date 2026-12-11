'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Clock,
  CreditCard,
  FileSignature,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react'
import type {
  UpcomingTaskCategory,
  UpcomingTaskUrgency,
  UpcomingTasksResult,
} from '@/lib/actions/upcoming-tasks-actions'
import { SendWhatsAppAlertButton } from '@/components/fleet/send-whatsapp-alert-button'

const SESSION_DISMISS_KEY = 'thennakoon_priority_tasks_dismissed_v1'
const SNOOZE_DAY_KEY = 'thennakoon_priority_tasks_snoozed_ymd_v1'

const URGENCY_BADGE: Record<UpcomingTaskUrgency, string> = {
  critical: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
  urgent: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  soon: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  upcoming: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
}

function getCategoryIcon(category: UpcomingTaskCategory) {
  switch (category) {
    case 'approval':
      return <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
    case 'handover':
      return <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
    case 'return':
      return <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
    case 'payment':
      return <CreditCard className="w-4 h-4 text-red-600 dark:text-red-400" />
    case 'agreement':
      return <FileSignature className="w-4 h-4 text-violet-600 dark:text-violet-400" />
    case 'lead':
      return <UserPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
    case 'maintenance':
      return <Wrench className="w-4 h-4 text-orange-600 dark:text-orange-400" />
  }
}

export function UpcomingTasksPopup({ initialData }: { initialData: UpcomingTasksResult }) {
  const [open, setOpen] = useState(false)
  const [showAllUpcoming, setShowAllUpcoming] = useState(false)

  const urgentTasks = initialData.tasks.filter(
    (t) => t.urgency === 'critical' || t.urgency === 'urgent' || Boolean(t.whatsappAlert)
  )

  useEffect(() => {
    if (urgentTasks.length === 0) return

    let alreadyHandled = false
    try {
      const dismissedInSession = window.sessionStorage.getItem(SESSION_DISMISS_KEY) === '1'
      const snoozedYmd = window.localStorage.getItem(SNOOZE_DAY_KEY)
      alreadyHandled = dismissedInSession || snoozedYmd === initialData.todayColombo
    } catch {
      alreadyHandled = false
    }

    if (alreadyHandled) return

    const rafId = window.requestAnimationFrame(() => {
      setOpen(true)
    })

    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [urgentTasks.length, initialData.todayColombo])

  const dismissForSession = () => {
    try {
      window.sessionStorage.setItem(SESSION_DISMISS_KEY, '1')
    } catch {
      // Ignore storage errors in restricted environments
    }
    setOpen(false)
  }

  const snoozeForToday = () => {
    try {
      window.localStorage.setItem(SNOOZE_DAY_KEY, initialData.todayColombo)
      window.sessionStorage.setItem(SESSION_DISMISS_KEY, '1')
    } catch {
      // Ignore storage errors in restricted environments
    }
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        dismissForSession()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!open || urgentTasks.length === 0) {
    return null
  }

  const visibleTasks = showAllUpcoming ? initialData.tasks : initialData.tasks.slice(0, 8)
  const hiddenCount = Math.max(0, initialData.tasks.length - visibleTasks.length)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="priority-tasks-modal-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-amber-50 via-red-50/70 to-white dark:from-amber-950/30 dark:via-red-950/20 dark:to-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
              <BellRing className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h2
                id="priority-tasks-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Today&apos;s Priority Tasks / අද කළ යුතු ප්‍රධාන වැඩ
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {initialData.todayColombo} ·{' '}
                <span className="font-semibold text-red-600 dark:text-red-400">
                  {initialData.counts.critical} critical
                </span>
                ,{' '}
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  {initialData.counts.urgent} due now
                </span>
                {initialData.counts.total > urgentTasks.length
                  ? ` · ${initialData.counts.total} total within 7 days`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissForSession}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close priority tasks popup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Summary Strip */}
        <div className="px-6 py-2.5 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
          {initialData.counts.approval > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 font-bold">
              {initialData.counts.approval} Edit Approval{initialData.counts.approval > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.handover > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 font-semibold">
              {initialData.counts.handover} Handover{initialData.counts.handover > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.return > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 font-semibold">
              {initialData.counts.return} Return{initialData.counts.return > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.payment > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300 font-semibold">
              {initialData.counts.payment} Payment{initialData.counts.payment > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.agreement > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300 font-semibold">
              {initialData.counts.agreement} Agreement{initialData.counts.agreement > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.lead > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 font-semibold">
              {initialData.counts.lead} Lead{initialData.counts.lead > 1 ? 's' : ''}
            </span>
          )}
          {initialData.counts.maintenance > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300 font-semibold">
              {initialData.counts.maintenance} Fleet / Maintenance
            </span>
          )}
        </div>

        {/* Scrollable Tasks List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-6 py-2">
          {visibleTasks.map((task) => (
            <div
              key={task.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                  {getCategoryIcon(task.category)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full border ${URGENCY_BADGE[task.urgency]}`}
                    >
                      {task.urgency === 'critical' && <AlertTriangle className="w-3 h-3" />}
                      {task.dueLabel}
                    </span>
                    {task.metaBadge && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {task.metaBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {task.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {task.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {task.whatsappAlert && (
                  <SendWhatsAppAlertButton
                    payload={task.whatsappAlert}
                    variant="compact"
                    label="Send WhatsApp Alert"
                  />
                )}
                <Link
                  href={task.actionHref}
                  onClick={dismissForSession}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors shrink-0"
                >
                  <span>{task.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}

          {hiddenCount > 0 && !showAllUpcoming && (
            <div className="py-3 text-center">
              <button
                type="button"
                onClick={() => setShowAllUpcoming(true)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Show {hiddenCount} more upcoming task{hiddenCount > 1 ? 's' : ''}
              </button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={snoozeForToday}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Snooze for Today</span>
            </button>
            <Link
              href="/dashboard/reminders"
              onClick={dismissForSession}
              className="px-3 py-2 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors"
            >
              Open Reminders Center
            </Link>
          </div>
          <button
            type="button"
            onClick={dismissForSession}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  )
}
