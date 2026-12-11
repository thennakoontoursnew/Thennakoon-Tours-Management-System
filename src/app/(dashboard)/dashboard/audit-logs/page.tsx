import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isOwnerRole } from '@/lib/auth/owner-guard'
import type { EditApprovalRequestRow } from '@/lib/audit/edit-lock'
import {
  AuditLogsClient,
  type AuditLogEntry,
  type StaffActorOption,
} from './audit-logs-client'

export const metadata = {
  title: 'Staff Activity Log Sheet & Edit Approvals — Thennakoon Tours Management System',
}

interface RawAuditLogRow {
  id: string
  user_id?: string | null
  actor_id?: string | null
  action?: string | null
  entity_type?: string | null
  table_name?: string | null
  entity_id?: string | null
  record_id?: string | null
  description?: string | null
  details?: string | null
  metadata?: Record<string, unknown> | null
  old_values?: Record<string, unknown> | null
  new_values?: Record<string, unknown> | null
  ip_address?: string | null
  created_at?: string | null
}

interface ProfileLookup {
  id: string
  full_name: string | null
  email: string | null
  role: string | null
  designation: string | null
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (!isOwnerRole(callerProfile)) {
    redirect('/unauthorized')
  }

  const resolvedParams = searchParams ? await searchParams : {}
  const initialTab = resolvedParams?.tab === 'approvals' ? 'approvals' : 'logs'

  const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  const [logsRes, countRes, profilesRes, approvalsRes] = await Promise.all([
    dbClient
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(400),
    dbClient.from('audit_logs').select('id', { count: 'exact', head: true }),
    dbClient
      .from('profiles')
      .select('id, full_name, email, role, designation')
      .order('full_name', { ascending: true }),
    dbClient
      .from('edit_approval_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
  ])

  const profilesList = (profilesRes.data || []) as ProfileLookup[]
  const profileMap = new Map<string, ProfileLookup>()
  profilesList.forEach((p) => {
    profileMap.set(p.id, p)
  })

  const normalizedLogs: AuditLogEntry[] = ((logsRes.data || []) as RawAuditLogRow[]).map((row) => {
    const uid = row.user_id ?? row.actor_id ?? null
    const actor = uid ? profileMap.get(uid) : undefined
    const baseMetadata =
      row.metadata && typeof row.metadata === 'object' ? { ...row.metadata } : {}

    if (row.old_values && baseMetadata.old_values === undefined) {
      baseMetadata.old_values = row.old_values
    }
    if (row.new_values && baseMetadata.new_values === undefined) {
      baseMetadata.new_values = row.new_values
    }

    const referenceCode =
      typeof baseMetadata.reference_code === 'string' && baseMetadata.reference_code.trim()
        ? baseMetadata.reference_code.trim()
        : null

    return {
      id: row.id,
      userId: uid,
      actorName: actor?.full_name || (uid ? `User ${uid.slice(0, 6)}` : 'System Process'),
      actorEmail: actor?.email || null,
      actorRole: actor?.role || null,
      actorDesignation: actor?.designation || null,
      action: row.action || 'SYSTEM_EVENT',
      entityType: row.entity_type || row.table_name || 'system',
      entityId: row.entity_id || row.record_id || null,
      referenceCode,
      description: row.description || row.details || '',
      metadata: baseMetadata,
      ipAddress: row.ip_address || null,
      createdAt: row.created_at || new Date().toISOString(),
    }
  })

  const staffOptions: StaffActorOption[] = profilesList.map((p) => ({
    id: p.id,
    fullName: p.full_name || p.email || `User ${p.id.slice(0, 6)}`,
    role: p.role || 'viewer',
  }))

  const approvalRequests = (approvalsRes.data || []) as EditApprovalRequestRow[]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Staff Activity Log Sheet &amp; Edit Approvals
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
          Owner-exclusive monitoring across all staff creates, updates, deletes, PDF downloads, field diffs, and protected record edit approvals.
        </p>
      </div>

      {logsRes.error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs font-semibold text-rose-600 dark:text-rose-400">
          Unable to load audit trail: {logsRes.error.message}
        </div>
      )}

      {approvalsRes.error && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-xs font-semibold text-amber-700 dark:text-amber-300">
          Unable to load approval queue: {approvalsRes.error.message}
        </div>
      )}

      <AuditLogsClient
        logs={normalizedLogs}
        totalCount={countRes.count ?? normalizedLogs.length}
        approvalRequests={approvalRequests}
        staffOptions={staffOptions}
        initialTab={initialTab}
      />
    </div>
  )
}
