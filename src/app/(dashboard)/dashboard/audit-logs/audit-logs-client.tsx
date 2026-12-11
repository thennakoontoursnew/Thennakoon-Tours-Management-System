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
  ShieldAlert,
  ExternalLink,
  Activity,
  Users,
  CalendarClock,
  Download,
  ArrowRight,
  Calendar,
} from 'lucide-react'
import {
  formatLockableFieldLabel,
  formatLockableFieldValue,
  type EditApprovalRequestRow,
} from '@/lib/audit/edit-lock'
import { OwnerApprovalQueue } from '@/components/audit/owner-approval-queue'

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
  referenceCode?: string | null
  description: string
  metadata: Record<string, unknown>
  ipAddress: string | null
  createdAt: string
}

export interface StaffActorOption {
  id: string
  fullName: string
  role: string
}

interface AuditLogsClientProps {
  logs: AuditLogEntry[]
  totalCount: number
  approvalRequests: EditApprovalRequestRow[]
  staffOptions: StaffActorOption[]
  initialTab?: 'logs' | 'approvals'
}

type ModuleFilterKey =
  | 'all'
  | 'invoices'
  | 'receipts'
  | 'bookings'
  | 'agreements'
  | 'fleet'
  | 'customers'
  | 'documents'
  | 'approvals'
  | 'users'
  | 'settings'

const MODULE_TABS: Array<{ key: ModuleFilterKey; label: string }> = [
  { key: 'all', label: 'All Activity' },
  { key: 'invoices', label: 'Invoices & Expenses' },
  { key: 'receipts', label: 'Receipts & Payments' },
  { key: 'bookings', label: 'Bookings & Quotes' },
  { key: 'agreements', label: 'Agreements' },
  { key: 'fleet', label: 'Fleet, Owners & Drivers' },
  { key: 'customers', label: 'CRM & Customers' },
  { key: 'documents', label: 'Documents & Media' },
  { key: 'approvals', label: 'Edit Approvals' },
  { key: 'users', label: 'Users & Auth' },
  { key: 'settings', label: 'Settings' },
]

function resolveModuleCategory(entry: AuditLogEntry): ModuleFilterKey {
  const et = entry.entityType.toLowerCase()
  const act = entry.action.toLowerCase()

  if (act.includes('approval')) return 'approvals'
  if (et.includes('document') || et.includes('media') || act.includes('pdf_download')) {
    return 'documents'
  }
  if (et.includes('invoice') || et.includes('expense') || et.includes('voucher')) return 'invoices'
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
  if (et.includes('customer') || et.includes('lead') || et.includes('note')) return 'customers'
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

function matchesActionFilter(entryAction: string, selectedFilter: string): boolean {
  if (selectedFilter === 'all') return true
  const upper = entryAction.toUpperCase()
  switch (selectedFilter) {
    case 'CAT:CREATE':
      return (
        upper.includes('CREATE') ||
        upper.includes('RECORD') ||
        upper.includes('UPLOAD') ||
        upper.includes('SYNC') ||
        upper.includes('ADD_')
      )
    case 'CAT:UPDATE':
      return (
        upper.includes('UPDATE') ||
        upper.includes('EDIT') ||
        upper.includes('AMEND') ||
        upper.includes('ASSIGN')
      )
    case 'CAT:DELETE':
      return (
        upper.includes('DELETE') ||
        upper.includes('ARCHIVE') ||
        upper.includes('REMOVE') ||
        upper.includes('CANCEL')
      )
    case 'CAT:STATUS_CHANGE':
      return upper.includes('STATUS') || upper.includes('RISK_CHANGED')
    case 'CAT:PDF_DOWNLOAD':
      return upper === 'PDF_DOWNLOAD' || upper === 'PRINT_DOCUMENT'
    case 'CAT:APPROVAL_REQUEST':
      return upper === 'APPROVAL_REQUEST'
    case 'CAT:APPROVAL_DECISION':
      return upper === 'APPROVAL_DECISION'
    default:
      return entryAction === selectedFilter
  }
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
  if (et === 'vehicle_owner') return `/dashboard/fleet/owners`
  if (et === 'driver') return `/dashboard/drivers/${entityId}`
  if (et === 'receipt') return `/dashboard/receipts/${entityId}/preview`
  if (et === 'expense') return `/dashboard/expenses/${entityId}/preview`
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
  if (upper === 'APPROVAL_REQUEST') {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
  }
  if (upper === 'APPROVAL_DECISION') {
    return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30'
  }
  if (upper === 'PDF_DOWNLOAD' || upper === 'PRINT_DOCUMENT') {
    return 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30'
  }
  if (upper.includes('DELETE') || upper.includes('DEACTIVATE') || upper.includes('CANCEL') || upper.includes('RESET') || upper.includes('ARCHIVE')) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
  }
  if (upper.includes('CREATE') || upper.includes('RECORD') || upper.includes('RESTORE') || upper.includes('APPROVE') || upper.includes('UPLOAD')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
  }
  if (upper.includes('UPDATE') || upper.includes('EDIT') || upper.includes('AMEND') || upper.includes('ASSIGN') || upper.includes('STATUS')) {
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
  const before = metadata.old_values ?? metadata.before ?? metadata.previous_values ?? metadata.previous_status
  const after = metadata.new_values ?? metadata.after ?? metadata.new_status
  const hasBeforeAfter = before !== undefined || after !== undefined
  const isObjectPair =
    hasBeforeAfter &&
    before !== null &&
    after !== null &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  return { hasBeforeAfter, isObjectPair, before, after }
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function AuditLogsClient({
  logs,
  totalCount,
  approvalRequests,
  staffOptions,
  initialTab = 'logs',
}: AuditLogsClientProps) {
  const router = useRouter()
  const [activeView, setActiveView] = useState<'logs' | 'approvals'>(initialTab)
  const [moduleFilter, setModuleFilter] = useState<ModuleFilterKey>('all')
  const [staffFilter, setStaffFilter] = useState<string>('all')
  const [actionFilter, setActionFilter] = useState<string>('all')
  const [fromDate, setFromDate] = useState<string>('')
  const [toDate, setToDate] = useState<string>('')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const pendingApprovalsCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'pending').length,
    [approvalRequests]
  )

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
      if (staffFilter !== 'all' && entry.userId !== staffFilter) {
        return false
      }
      if (!matchesActionFilter(entry.action, actionFilter)) {
        return false
      }
      const dateKey = getColomboDateKey(entry.createdAt)
      if (fromDate && dateKey && dateKey < fromDate) {
        return false
      }
      if (toDate && dateKey && dateKey > toDate) {
        return false
      }
      if (!q) return true
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        (entry.referenceCode || '').toLowerCase().includes(q) ||
        (entry.entityId || '').toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        (entry.actorEmail || '').toLowerCase().includes(q)
      )
    })
  }, [logs, moduleFilter, staffFilter, actionFilter, fromDate, toDate, searchQuery])

  const handleRefresh = () => {
    setRefreshing(true)
    router.refresh()
    setTimeout(() => setRefreshing(false), 600)
  }

  const handleExportCsv = () => {
    const headers = [
      'Timestamp (Asia/Colombo)',
      'Actor Name',
      'Actor Role',
      'Actor Email',
      'Action',
      'Module / Entity Type',
      'Reference Code',
      'Entity ID',
      'Description',
      'Before Values (JSON)',
      'After Values (JSON)',
    ]

    const rows = filteredLogs.map((log) => {
      const diff = extractBeforeAfterJson(log.metadata)
      return [
        formatColomboTimestamp(log.createdAt),
        log.actorName,
        formatRoleLabel(log.actorRole),
        log.actorEmail || '',
        log.action,
        log.entityType,
        log.referenceCode || '',
        log.entityId || '',
        log.description,
        diff.before !== undefined ? JSON.stringify(diff.before) : '',
        diff.after !== undefined ? JSON.stringify(diff.after) : '',
      ].map(escapeCsvCell)
    })

    const csvContent = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Thennakoon-Staff-Activity-Sheet-${todayColombo}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const selectedDeepLink = selectedLog
    ? getEntityDeepLink(selectedLog.entityType, selectedLog.entityId)
    : null
  const diffInfo = selectedLog ? extractBeforeAfterJson(selectedLog.metadata) : null

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-14">
      {/* Primary View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveView('logs')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeView === 'logs'
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ScrollText size={14} />
            <span>Staff Activity Log Sheet</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-black/10 dark:bg-white/10">
              {logs.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('approvals')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeView === 'approvals'
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldAlert size={14} />
            <span>Pending Edit Approvals</span>
            {pendingApprovalsCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white">
                {pendingApprovalsCount}
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-black/10 dark:bg-white/10">
                0
              </span>
            )}
          </button>
        </div>

        {activeView === 'logs' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
            >
              <Download size={13} />
              <span>Export CSV ({filteredLogs.length})</span>
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-amber-400 text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Total Logged</span>
            <ScrollText size={16} className="text-amber-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white font-mono mt-2">
            {totalCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Latest {logs.length} events</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Today (Colombo)</span>
            <CalendarClock size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-2">
            {kpis.todayEvents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Recorded today</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Active Staff</span>
            <Users size={16} className="text-blue-500" />
          </div>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 font-mono mt-2">
            {kpis.uniqueActors}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Distinct actors</p>
        </div>

        <button
          type="button"
          onClick={() => setActiveView('approvals')}
          className="text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-amber-400 p-4 shadow-xs transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Pending Approvals</span>
            <ShieldAlert
              size={16}
              className={pendingApprovalsCount > 0 ? 'text-rose-500' : 'text-slate-400'}
            />
          </div>
          <p
            className={`text-2xl font-black font-mono mt-2 ${
              pendingApprovalsCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {pendingApprovalsCount}
          </p>
          <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 font-semibold">
            {pendingApprovalsCount > 0 ? 'Click to review edits ->' : 'All edits reviewed'}
          </p>
        </button>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Auth &amp; Roles</span>
            <ShieldCheck size={16} className="text-violet-500" />
          </div>
          <p className="text-2xl font-black text-violet-600 dark:text-violet-400 font-mono mt-2">
            {kpis.securityEvents}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Logins &amp; user updates</p>
        </div>
      </div>

      {activeView === 'approvals' ? (
        <OwnerApprovalQueue initialRequests={approvalRequests} />
      ) : (
        <>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="relative lg:col-span-2">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search reference code, staff, description, ID..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                aria-label="Filter by Staff Member"
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400"
              >
                <option value="all">All Staff Members</option>
                {staffOptions.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName} ({formatRoleLabel(st.role)})
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                aria-label="Filter by Action Type"
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400"
              >
                <option value="all">All Action Types</option>
                <optgroup label="Action Categories">
                  <option value="CAT:CREATE">All Creates / Uploads</option>
                  <option value="CAT:UPDATE">All Updates / Edits</option>
                  <option value="CAT:DELETE">All Deletes / Archives</option>
                  <option value="CAT:STATUS_CHANGE">All Status Changes</option>
                  <option value="CAT:PDF_DOWNLOAD">PDF Downloads &amp; Prints</option>
                  <option value="CAT:APPROVAL_REQUEST">Edit Approval Requests</option>
                  <option value="CAT:APPROVAL_DECISION">Approval Decisions</option>
                </optgroup>
                <optgroup label="Specific Event Codes">
                  {uniqueActions.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </optgroup>
              </select>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Calendar size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    title="From Date (Colombo)"
                    className="w-full pl-7 pr-1.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <span className="text-[11px] text-slate-400">–</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  title="To Date (Colombo)"
                  className="flex-1 px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          </div>

          {/* Audit Logs Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-4">Timestamp (Asia/Colombo)</th>
                    <th className="py-3.5 px-4">Staff Actor</th>
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Module &amp; Ref</th>
                    <th className="py-3.5 px-4">Activity &amp; Field Diff</th>
                    <th className="py-3.5 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-16 text-center text-slate-400">
                        <Activity size={28} className="mx-auto mb-2 opacity-40" />
                        <p className="font-bold text-slate-600 dark:text-slate-300">
                          No matching staff activity events found
                        </p>
                        <p className="text-[11px] mt-1">
                          Adjust your filters or date range to inspect earlier log records.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const diff = extractBeforeAfterJson(log.metadata)
                      const changedKeys =
                        diff.isObjectPair && diff.after
                          ? Object.keys(diff.after as Record<string, unknown>)
                          : []

                      return (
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
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {log.referenceCode && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                  {log.referenceCode}
                                </span>
                              )}
                              {log.entityId && (
                                <span className="font-mono text-[10px] text-slate-400">
                                  #{log.entityId.slice(0, 8)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 max-w-sm">
                            <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                              {log.description || '—'}
                            </p>
                            {changedKeys.length > 0 && (
                              <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 mt-1 truncate">
                                Changed ({changedKeys.length}):{' '}
                                {changedKeys.slice(0, 3).map(formatLockableFieldLabel).join(', ')}
                                {changedKeys.length > 3 ? ` +${changedKeys.length - 3}` : ''}
                              </p>
                            )}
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
                      )
                    })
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
        </>
      )}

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
                    Staff Activity Event Inspector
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
                    {selectedLog.referenceCode && <span>· {selectedLog.referenceCode}</span>}
                    {selectedLog.entityId && <span>· {selectedLog.entityId}</span>}
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                  {selectedLog.description || 'No description recorded.'}
                </p>
              </div>

              {diffInfo?.isObjectPair && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-2 px-3">Field</th>
                        <th className="py-2 px-3">Before</th>
                        <th className="py-2 px-1 w-6" />
                        <th className="py-2 px-3">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {Array.from(
                        new Set([
                          ...Object.keys((diffInfo.before as Record<string, unknown>) || {}),
                          ...Object.keys((diffInfo.after as Record<string, unknown>) || {}),
                        ])
                      ).map((key) => {
                        const oldV = (diffInfo.before as Record<string, unknown>)?.[key]
                        const newV = (diffInfo.after as Record<string, unknown>)?.[key]
                        return (
                          <tr key={key}>
                            <td className="py-2 px-3 font-bold text-slate-700 dark:text-slate-200">
                              {formatLockableFieldLabel(key)}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-rose-700 dark:text-rose-300">
                              {formatLockableFieldValue(oldV)}
                            </td>
                            <td className="py-2 px-1 text-slate-400">
                              <ArrowRight size={12} />
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                              {formatLockableFieldValue(newV)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {diffInfo?.hasBeforeAfter && !diffInfo.isObjectPair && (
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
