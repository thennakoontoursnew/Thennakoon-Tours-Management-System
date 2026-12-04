import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { AuditLogsClient, type AuditLogEntry } from './audit-logs-client'

export const metadata = {
  title: 'Audit Logs — Thennakoon Tours Management System',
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

export default async function AuditLogsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (!callerProfile || !['owner', 'admin'].includes(callerProfile.role)) {
    redirect('/unauthorized')
  }

  // Use admin client when available (supports 'admin' role alongside RLS 'owner' policy)
  const dbClient =
    process.env.SUPABASE_SERVICE_ROLE_KEY && callerProfile.role !== 'owner'
      ? createAdminClient()
      : supabase

  const [logsRes, countRes, profilesRes] = await Promise.all([
    dbClient
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300),
    dbClient.from('audit_logs').select('id', { count: 'exact', head: true }),
    dbClient.from('profiles').select('id, full_name, email, role, designation'),
  ])

  const profileMap = new Map<string, ProfileLookup>()
  ;((profilesRes.data || []) as ProfileLookup[]).forEach((p) => {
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
      description: row.description || row.details || '',
      metadata: baseMetadata,
      ipAddress: row.ip_address || null,
      createdAt: row.created_at || new Date().toISOString(),
    }
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          System Audit Logs &amp; Activity Trail
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
          Real-time traceability across bookings, invoices, receipts, agreements, fleet updates, and authentication events.
        </p>
      </div>

      {logsRes.error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs font-semibold text-rose-600 dark:text-rose-400">
          Unable to load audit trail: {logsRes.error.message}
        </div>
      )}

      <AuditLogsClient
        logs={normalizedLogs}
        totalCount={countRes.count ?? normalizedLogs.length}
      />
    </div>
  )
}
