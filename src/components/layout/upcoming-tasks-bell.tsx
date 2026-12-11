'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import {
  Bell,
  RefreshCw,
  ArrowRight,
  KeyRound,
  RotateCcw,
  CreditCard,
  FileSignature,
  ShieldAlert,
  UserPlus,
  Wrench,
  CheckCircle2,
  X,
} from 'lucide-react'
import {
  getUpcomingActionTasks,
  type UpcomingTaskCategory,
  type UpcomingTaskItem,
  type UpcomingTaskUrgency,
  type UpcomingTasksResult,
} from '@/lib/actions/upcoming-tasks-actions'
import { SendWhatsAppAlertButton } from '@/components/fleet/send-whatsapp-alert-button'

type FilterTab = 'all' | 'approval' | 'operations' | 'payment' | 'agreement' | 'lead' | 'maintenance'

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

const TASKS_CACHE_TTL_MS = 45_000
let cachedTasksResult: UpcomingTasksResult | null = null
let cachedTasksFetchedAt = 0
let inFlightTasksPromise: Promise<UpcomingTasksResult> | null = null

function getCachedTasksSnapshot(): UpcomingTasksResult | null {
  return cachedTasksResult
}

async function fetchUpcomingTasksCached(forceRefresh = false): Promise<UpcomingTasksResult> {
  const isFresh = cachedTasksResult && Date.now() - cachedTasksFetchedAt <= TASKS_CACHE_TTL_MS
  if (!forceRefresh && isFresh && cachedTasksResult) {
    return cachedTasksResult
  }
  if (inFlightTasksPromise) {
    return inFlightTasksPromise
  }
  inFlightTasksPromise = getUpcomingActionTasks()
    .then((res) => {
      cachedTasksResult = res
      cachedTasksFetchedAt = Date.now()
      return res
    })
    .finally(() => {
      inFlightTasksPromise = null
    })
  return inFlightTasksPromise
}

export function UpcomingTasksBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<UpcomingTasksResult | null>(() => getCachedTasksSnapshot())
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState<FilterTab>('all')
  const containerRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async (force = true) => {
    setLoading(true)
    try {
      const res = await fetchUpcomingTasksCached(force)
      setData(res)
    } catch (err) {
      console.error('Failed to load upcoming action tasks:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const runFetch = () => {
      fetchUpcomingTasksCached(false)
        .then((res) => {
          if (active) setData(res)
        })
        .catch((err) => {
          console.error('Initial upcoming tasks load failed:', err)
        })
    }

    const win = typeof window !== 'undefined' ? window : null
    if (win && 'requestIdleCallback' in win) {
      const idleId = (win as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
        runFetch,
        { timeout: 1200 }
      )
      return () => {
        active = false
        if ('cancelIdleCallback' in win) {
          (win as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId)
        }
      }
    }

    const timerId = setTimeout(runFetch, 250)
    return () => {
      active = false
      clearTimeout(timerId)
    }
  }, [])

  useEffect(() => {
    if (!open) return

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  const total = data?.counts.total ?? 0
  const criticalCount = data?.counts.critical ?? 0
  const urgentOrCritical = data?.counts.urgentOrCritical ?? 0

  const filteredTasks: UpcomingTaskItem[] = (data?.tasks ?? []).filter((task) => {
    if (tab === 'all') return true
    if (tab === 'operations') return task.category === 'handover' || task.category === 'return'
    return task.category === tab
  })

  const opsCount = (data?.counts.handover ?? 0) + (data?.counts.return ?? 0)

  const approvalCount = data?.counts.approval ?? 0
  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: total },
    ...(approvalCount > 0 ? [{ id: 'approval' as const, label: 'Approvals', count: approvalCount }] : []),
    { id: 'operations', label: 'Trips', count: opsCount },
    { id: 'payment', label: 'Payments', count: data?.counts.payment ?? 0 },
    { id: 'agreement', label: 'Agreements', count: data?.counts.agreement ?? 0 },
    { id: 'lead', label: 'Leads', count: data?.counts.lead ?? 0 },
    { id: 'maintenance', label: 'Fleet', count: data?.counts.maintenance ?? 0 },
  ]

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next) {
            void refresh()
          }
        }}
        className="relative p-2 text-slate-500 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
        title="Next Tasks & Action Reminders"
        aria-label="Next Tasks & Action Reminders"
        aria-expanded={open}
      >
        <Bell size={18} />
        {total > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-sm ${
              criticalCount > 0 ? 'bg-red-600' : 'bg-amber-500'
            }`}
          >
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-[440px] max-w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Next Tasks &amp; Action Items
                </h3>
                {urgentOrCritical > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300">
                    {urgentOrCritical} urgent
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Today &amp; next 7 days ({data?.todayColombo || 'Asia/Colombo'})
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={loading}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Refresh tasks"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1 overflow-x-auto bg-white dark:bg-slate-900">
            {tabs.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1 ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`px-1 rounded text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Task List */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading && !data ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Loading upcoming action items...
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  All clear in this view
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  No pending action items found for the next 7 days.
                </p>
              </div>
            ) : (
              filteredTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors flex items-start gap-3"
                >
                  <div className="mt-0.5 w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    {getCategoryIcon(task.category)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${URGENCY_BADGE[task.urgency]}`}
                      >
                        {task.dueLabel}
                      </span>
                      {task.metaBadge && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {task.metaBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                      {task.subtitle}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Link
                        href={task.actionHref}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                      >
                        <span>{task.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                      {task.whatsappAlert && (
                        <SendWhatsAppAlertButton
                          payload={task.whatsappAlert}
                          variant="compact"
                          label="WhatsApp Alert"
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Showing {filteredTasks.length} of {total} tasks
            </span>
            <Link
              href="/dashboard/reminders"
              onClick={() => setOpen(false)}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              <span>Open Smart Reminders</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
