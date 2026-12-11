import { createAdminClient } from '@/lib/supabase/admin'
import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { recordAuditEvent } from '@/lib/audit/audit-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_CLIENT_AUDIT_ACTIONS = new Set([
  'PDF_DOWNLOAD',
  'PRINT_DOCUMENT',
])

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({
      requireOwnerRole: true,
      forbiddenMessage: 'Forbidden: only active Owner accounts can view the Staff Activity Log Sheet.',
    })
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const actionFilter = url.searchParams.get('action')?.trim() || ''
    const userIdFilter = url.searchParams.get('userId')?.trim() || ''
    const entityTypeFilter = url.searchParams.get('entityType')?.trim() || ''
    const limitParam = Number(url.searchParams.get('limit') || 300)
    const limit = Math.min(500, Math.max(10, Number.isFinite(limitParam) ? limitParam : 300))

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase
    let query = dbClient
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (actionFilter && actionFilter !== 'all') {
      query = query.ilike('action', `%${actionFilter}%`)
    }
    if (userIdFilter && userIdFilter !== 'all') {
      query = query.eq('user_id', userIdFilter)
    }
    if (entityTypeFilter && entityTypeFilter !== 'all') {
      query = query.eq('entity_type', entityTypeFilter)
    }

    const [logsRes, profilesRes] = await Promise.all([
      query,
      dbClient.from('profiles').select('id, full_name, email, role, designation'),
    ])

    if (logsRes.error) {
      return jsonErr(`Failed to load audit logs: ${logsRes.error.message}`, 400)
    }

    const profileMap = new Map<string, { full_name: string | null; email: string | null; role: string | null; designation: string | null }>()
    for (const p of profilesRes.data || []) {
      profileMap.set(p.id, p)
    }

    const logs = (logsRes.data || []).map((row) => {
      const uid = row.user_id ?? null
      const actor = uid ? profileMap.get(uid) : undefined
      return {
        ...row,
        actor_name: actor?.full_name || (uid ? `User ${String(uid).slice(0, 6)}` : 'System Process'),
        actor_email: actor?.email || null,
        actor_role: actor?.role || null,
        actor_designation: actor?.designation || null,
      }
    })

    return jsonOk({ logs, total: logs.length })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected error fetching audit logs.', 500)
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser()
    if (!auth.ok) return auth.response

    const parsed = await parseJsonBody(request)
    if (!parsed.ok) return parsed.response

    const body = parsed.body
    const action = String(body.action || '').trim().toUpperCase()
    const entityType = String(body.entityType || 'document').trim()
    const entityId = typeof body.entityId === 'string' && body.entityId.trim() ? body.entityId.trim() : null
    const referenceCode =
      typeof body.referenceCode === 'string' && body.referenceCode.trim()
        ? body.referenceCode.trim()
        : null
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim()
        : `${action} on ${entityType}`

    if (!ALLOWED_CLIENT_AUDIT_ACTIONS.has(action)) {
      return jsonErr(`Unsupported client audit action "${action}".`, 400)
    }

    await recordAuditEvent(auth.supabase, {
      action,
      entityType,
      entityId,
      referenceCode,
      description,
    })

    return jsonOk({ logged: true }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Failed to log client activity.', 500)
  }
}
