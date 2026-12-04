'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ScrollText,
  Search,
  RefreshCw,
  Eye,
  X,
  UserCheck,
  Clock,
  ShieldCheck,
  ExternalLink,
  Activity,
  Users,
  CalendarClock,
} from 'lucide-react'

export interface AuditLogEntry {
  id: string
  userId: string | null
  actorName: string
  actorEmail: string | null
  actorRole: string | null
  actorDesignation: string | null
  action: string
  entityType: string
  entityId: string | null
  description: string
  metadata: Record<string, unknown>
  ipAddress: string | null
  createdAt: string
}

interface AuditLogsClientProps {
  logs: AuditLogEntry[]
  totalCount: number
}

type ModuleFilterKey =
  | 'all'
  | 'invoices'
  | 'receipts'
  | 'agreements'
  | 'bookings'
  | 'fleet'
  | 'customers'
  | 'users'
  | 'settings'

const MODULE_TABS: Array<{ key: ModuleFilterKey; label: string }> = [
  { key: 'all', label: 'All Activity' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'receipts', label: 'Receipts & Payments' },
  { key: 'agreements', label: 'Agreements' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'fleet', label: 'Fleet' },
  { key: 'customers', label: 'CRM & Customers' },
  { key: 'users', label: 'Users & Auth' },
  { key: 'settings', label: 'Settings' },
]

function resolveModuleCategory(entry: AuditLogEntry): ModuleFilterKey {
  const et = entry.entityType.toLowerCase()
  const act = entry.action.toLowerCase()

  if (et.includes('invoice')) return 'invoices'
  if (et.includes('receipt') || et.includes('payment') || act.includes('payment')) return 'receipts'
  if (et.includes('agreement')) return 'agreements'
  if (et.includes('booking') || et.includes('quotation')) return 'bookings'
  if (
    et.includes('vehicle') ||
    et.includes('driver') ||
    et.includes('maintenance') ||
    et.includes('inspection') ||
    et.includes('fuel')
  ) {
    return 'fleet'
  }
  if (et.includes('customer') || et.includes('lead')) return 'customers'
  if (
    et.includes('profile') ||
    et.includes('user') ||
    act.includes('login') ||
    act.includes('logout') ||
    act.includes('password')
  ) {
    return 'users'
  }
  if (et.includes('setting') || et.includes('template') || et.includes('system')) return 'settings'
  return 'all'
}

function getEntityDeepLink(entityType: string, entityId: string | null): string | null {
  if (!entityId) return null
  const et = entityType.toLowerCase()
  if (et === 'invoice') return `/dashboard/invoices/${entityId}`
  if (et === 'quotation') return `/dashboard/quotations/${entityId}`
  if (et === 'booking') return `/dashboard/bookings/${entityId}`
  if (et === 'rental_agreement') return `/dashboard/agreements/${entityId}/preview`
  if (et === 'owner_agreement') return `/dashboard/agreements/owner/${entityId}`
  if (et === 'customer') return `/dashboard/customers/${entityId}`
  if (et === 'vehicle') return `/dashboard/vehicles/${entityId}`
  if (et === 'driver') return `/dashboard/drivers/${entityId}`
  if (et === 'receipt') return `/dashboard/receipts/${entityId}/preview`
  return null
}

function formatColomboTimestamp(iso: string): string {
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(d)
  } catch {
    return iso
  }
}

function getColomboDateKey(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(iso))
  } catch {
    return ''
  }
}

function getActionBadgeStyle(action: string): string {
  const upper = action.toUpperCase()
  if (upper.includes('DELETE') || upper.includes('DEACTIVATE') || upper.includes('CANCEL') || upper.includes('RESET')) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
  }
  if (upper.includes('CREATE') || upper.includes('RECORD') || upper.includes('RESTORE') || upper.includes('APPROVE')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
  }
  if (upper.includes('UPDATE') || upper.includes('EDIT') || upper.includes('AMEND') || upper.includes('ASSIGN')) {
    return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20'
  }
  if (upper.includes('LOGIN') || upper.includes('LOGOUT') || upper.includes('PASSWORD')) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20'
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
}

function formatRoleLabel(role: string | null): string {
  if (!role) return 'System'
  return role
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

function extractBeforeAfterJson(metadata: Record<string, unknown>) {
  const before = metadata.before ?? metadata.previous_values ?? metadata.old_values ?? metadata.previous_status
  const after = metadata.after ?? metadata.new_values ?? metadata.new_status
  const hasBeforeAfter = before !== undefined || after !== undefined
  return { hasBeforeAfter, before, after }
}

export function AuditLogsClient({ logs, totalCount }: AuditLogsClientProps) {
  const router = useRouter()
  const [moduleFilter, setModuleFilter] = useState<ModuleFilterKey>('all')
  const [actionFilter, setActionFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const uniqueActions = useMemo(() => {
    const set = new Set<string>()
    logs.forEach((l) => {
      if (l.action) set.add(l.action)
    })
    return Array.from(set).sort()
  }, [logs])

  const todayColombo = useMemo(() => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())
  }, [])

  const kpis = useMemo(() => {
    const todayEvents = logs.filter((l) => getColomboDateKey(l.createdAt) === todayColombo).length
    const uniqueActors = new Set(logs.map((l) => l.userId).filter(Boolean)).size
    const securityEvents = logs.filter((l) => resolveModuleCategory(l) === 'users').length
    return { todayEvents, uniqueActors, securityEvents }
  }, [logs, todayColombo])

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return logs.filter((entry) => {
      if (moduleFilter !== 'all' && resolveModuleCategory(entry) !== moduleFilter) {
        return false
      }
      if (actionFilter !== 'all' && entry.action !== actionFilter) {
        return false
      }
      if (!q) return true
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        (entry.entityId || '').toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        (entry.actorEmail || '').toLowerCase().includes(q)
      )
    })
  }, [logs, moduleFilter, actionFilter, searchQuery])

  const handleRefresh = () => {
    setRefreshing(true)
    router.refresh()
    setTimeout(() => setRefreshing(false), 600)
  }

  const selectedDeepLink = selectedLog
    ? getEntityDeepLink(selectedLog.entityType, selectedLog.entityId)
    : null
  const diffInfo = selectedLog ? extractBeforeAfterJson(selectedLog.metadata) : null

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-14">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Total Logged Events</span>
            <ScrollText size={16} className="text-amber-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white font-mono mt-2">
            {totalCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Showing latest {logs.length} entries</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Today (Colombo)</span>
            <CalendarClock size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-2">
            {kpis.todayEvents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Actions recorded today</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Active Staff Actors</span>
            <Users size={16} className="text-blue-500" />
          </div>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 font-mono mt-2">
            {kpis.uniqueActors}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Distinct authenticated users</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Security &amp; Access</span>
            <ShieldCheck size={16} className="text-violet-500" />
          </div>
          <p className="text-2xl font-black text-violet-600 dark:text-violet-400 font-mono mt-2">
            {kpis.securityEvents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Logins, roles &amp; profile updates</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {MODULE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setModuleFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                moduleFilter === tab.key
                  ? 'bg-amber-400 text-slate-950 shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-1 flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search action, description, staff name, or entity ID..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400"
            >
              <option value="all">All Action Types</option>
              {uniqueActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-amber-400 text-xs font-bold cursor-pointer transition-colors"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh Trail</span>
          </button>
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Timestamp (Asia/Colombo)</th>
                <th className="py-3.5 px-4">User / Actor</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-4">Entity &amp; Reference</th>
                <th className="py-3.5 px-4">Description</th>
                <th className="py-3.5 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-400">
                    <Activity size={28} className="mx-auto mb-2 opacity-40" />
                    <p className="font-bold text-slate-600 dark:text-slate-300">
                      No matching audit log events found
                    </p>
                    <p className="text-[11px] mt-1">
                      Adjust filters or perform system actions to populate the security trail.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {formatColomboTimestamp(log.createdAt)}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-amber-400/15 text-amber-700 dark:text-amber-400 border border-amber-400/30 flex items-center justify-center font-black text-[11px] shrink-0">
                          {log.actorName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                            {log.actorName}
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                            <span className="uppercase font-semibold">
                              {formatRoleLabel(log.actorRole)}
                            </span>
                            {log.actorEmail && (
                              <span className="truncate max-w-[130px] hidden lg:inline">
                                · {log.actorEmail}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${getActionBadgeStyle(log.action)}`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-700 dark:text-slate-200 capitalize">
                        {log.entityType.replace(/_/g, ' ')}
                      </div>
                      {log.entityId && (
                        <div className="font-mono text-[10px] text-slate-400">
                          #{log.entityId.slice(0, 8)}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                        {log.description || '—'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-slate-700 dark:text-slate-200 font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            Showing {filteredLogs.length} of {logs.length} loaded events
          </span>
          <span>All timestamps normalized to Asia/Colombo</span>
        </div>
      </div>

      {/* Audit Event Detail Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-400/15 text-amber-600 dark:text-amber-400">
                  <ScrollText size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                    Audit Event Inspector
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">{selectedLog.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <UserCheck size={12} className="text-amber-500" />
                    <span>Performed By</span>
                  </div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {selectedLog.actorName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatRoleLabel(selectedLog.actorRole)}
                    {selectedLog.actorDesignation ? ` · ${selectedLog.actorDesignation}` : ''}
                    {selectedLog.actorEmail ? ` · ${selectedLog.actorEmail}` : ''}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Clock size={12} className="text-amber-500" />
                    <span>Timestamp (Colombo)</span>
                  </div>
                  <p className="font-bold font-mono text-slate-900 dark:text-white">
                    {formatColomboTimestamp(selectedLog.createdAt)}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400">
                    UTC: {selectedLog.createdAt}
                    {selectedLog.ipAddress ? ` · IP: ${selectedLog.ipAddress}` : ''}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-bold ${getActionBadgeStyle(selectedLog.action)}`}
                  >
                    {selectedLog.action}
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                    <span>{selectedLog.entityType}</span>
                    {selectedLog.entityId && <span>· {selectedLog.entityId}</span>}
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                  {selectedLog.description || 'No description recorded.'}
                </p>
              </div>

              {diffInfo?.hasBeforeAfter && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-rose-500 block">
                      Before / Previous State
                    </span>
                    <pre className="p-3 rounded-xl bg-slate-950 text-rose-200 font-mono text-[11px] overflow-x-auto max-h-48">
                      {JSON.stringify(diffInfo.before ?? null, null, 2)}
                    </pre>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-emerald-500 block">
                      After / New State
                    </span>
                    <pre className="p-3 rounded-xl bg-slate-950 text-emerald-200 font-mono text-[11px] overflow-x-auto max-h-48">
                      {JSON.stringify(diffInfo.after ?? null, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Raw Event Metadata (JSON)
                </span>
                <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-56">
                  {JSON.stringify(selectedLog.metadata || {}, null, 2)}
                </pre>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              {selectedDeepLink ? (
                <Link
                  href={selectedDeepLink}
                  onClick={() => setSelectedLog(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors"
                >
                  <ExternalLink size={13} />
                  <span>Open Linked Record</span>
                </Link>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
