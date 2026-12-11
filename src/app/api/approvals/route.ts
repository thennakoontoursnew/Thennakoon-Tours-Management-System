import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { recordAuditEvent } from '@/lib/audit/audit-service'
import type { EditApprovalRequestRow, LockableEntityType } from '@/lib/audit/edit-lock'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ENTITY_TABLE_MAP: Record<LockableEntityType, string> = {
  vehicle: 'vehicles',
  customer: 'customers',
  vehicle_owner: 'vehicle_owners',
  driver: 'drivers',
}

const ENTITY_REVALIDATE_MAP: Record<LockableEntityType, string[]> = {
  vehicle: ['/dashboard/vehicles'],
  customer: ['/dashboard/customers'],
  vehicle_owner: ['/dashboard/fleet/owners'],
  driver: ['/dashboard/drivers'],
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser()
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const statusFilter = url.searchParams.get('status')?.trim() || 'all'
    const limitParam = Number(url.searchParams.get('limit') || 200)
    const limit = Math.min(300, Math.max(10, Number.isFinite(limitParam) ? limitParam : 200))

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase
    let query = dbClient
      .from('edit_approval_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (!auth.isOwner) {
      query = query.eq('requested_by', auth.user.id)
    }

    if (statusFilter && statusFilter !== 'all') {
      query = query.eq('status', statusFilter)
    }

    const { data, error } = await query
    if (error) {
      return jsonErr(`Failed to load approval requests: ${error.message}`, 400)
    }

    return jsonOk({ requests: (data || []) as EditApprovalRequestRow[] })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Unexpected error fetching approval requests.',
      500
    )
  }
}

async function handleApprovalDecision(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({
      requireOwnerRole: true,
      forbiddenMessage:
        'Forbidden: only active Owner accounts can approve or reject staff edit requests.',
    })
    if (!auth.ok) return auth.response

    const parsed = await parseJsonBody(request)
    if (!parsed.ok) return parsed.response

    const body = parsed.body
    const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : ''
    const reviewNote = typeof body.reviewNote === 'string' ? body.reviewNote.trim() : null

    if (!requestId) {
      return jsonErr('Missing approval requestId.', 400)
    }
    if (action !== 'approve' && action !== 'reject') {
      return jsonErr('Action must be either "approve" or "reject".', 400)
    }

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase

    const { data: reqData, error: reqError } = await dbClient
      .from('edit_approval_requests')
      .select('*')
      .eq('id', requestId)
      .maybeSingle()

    if (reqError || !reqData) {
      return jsonErr('Edit approval request not found.', 404)
    }

    const reqRow = reqData as EditApprovalRequestRow
    if (reqRow.status !== 'pending') {
      return jsonErr(`This request has already been ${reqRow.status}.`, 400)
    }

    const reviewerName = auth.profile.full_name || auth.profile.email || 'Owner'
    const nowIso = new Date().toISOString()

    if (action === 'approve') {
      const tableName = ENTITY_TABLE_MAP[reqRow.entity_type]
      if (!tableName) {
        return jsonErr(`Unsupported entity type "${reqRow.entity_type}".`, 400)
      }

      const { data: currentEntity, error: currentErr } = await dbClient
        .from(tableName)
        .select('*')
        .eq('id', reqRow.entity_id)
        .maybeSingle()

      if (currentErr || !currentEntity) {
        return jsonErr(`Target record (${reqRow.entity_label || reqRow.entity_id}) no longer exists.`, 404)
      }

      const proposedChanges = (reqRow.proposed_changes || {}) as Record<string, unknown>
      if (Object.keys(proposedChanges).length > 0) {
        const applyPayload: Record<string, unknown> = {
          ...proposedChanges,
          last_edited_by: reqRow.requested_by,
          last_edited_at: nowIso,
        }
        if ('updated_at' in (currentEntity as Record<string, unknown>)) {
          applyPayload.updated_at = nowIso
        }

        const { error: applyErr } = await dbClient
          .from(tableName)
          .update(applyPayload)
          .eq('id', reqRow.entity_id)

        if (applyErr) {
          return jsonErr(`Failed to apply approved changes: ${applyErr.message}`, 400)
        }
      }

      const { data: updatedReq, error: updateReqErr } = await dbClient
        .from('edit_approval_requests')
        .update({
          status: 'approved',
          reviewed_by: auth.user.id,
          reviewed_by_name: reviewerName,
          reviewed_at: nowIso,
          review_note: reviewNote || null,
        })
        .eq('id', reqRow.id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle()

      if (updateReqErr || !updatedReq) {
        return jsonErr(updateReqErr?.message || 'Could not finalize approval status.', 400)
      }

      await recordAuditEvent(auth.supabase, {
        action: 'APPROVAL_DECISION',
        entityType: reqRow.entity_type,
        entityId: reqRow.entity_id,
        referenceCode: reqRow.entity_label,
        description: `Owner ${reviewerName} APPROVED & APPLIED edit request on ${reqRow.entity_label || reqRow.entity_id} (submitted by ${reqRow.requested_by_name || 'Staff'}). Reason: ${reqRow.change_reason}`,
        oldValues: reqRow.previous_values,
        newValues: reqRow.proposed_changes,
        metadata: {
          decision: 'approved',
          approval_request_id: reqRow.id,
          requested_by: reqRow.requested_by,
          requested_by_name: reqRow.requested_by_name,
          change_reason: reqRow.change_reason,
          review_note: reviewNote || null,
        },
      })

      revalidatePath('/dashboard')
      revalidatePath('/dashboard/audit-logs')
      for (const basePath of ENTITY_REVALIDATE_MAP[reqRow.entity_type] || []) {
        revalidatePath(basePath)
        revalidatePath(`${basePath}/${reqRow.entity_id}`)
        revalidatePath(`${basePath}/${reqRow.entity_id}/edit`)
      }

      return jsonOk({
        request: updatedReq,
        message: `Approved and applied changes to ${reqRow.entity_label || 'record'}.`,
      })
    }

    // Reject path
    const { data: rejectedReq, error: rejectErr } = await dbClient
      .from('edit_approval_requests')
      .update({
        status: 'rejected',
        reviewed_by: auth.user.id,
        reviewed_by_name: reviewerName,
        reviewed_at: nowIso,
        review_note: reviewNote || null,
      })
      .eq('id', reqRow.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle()

    if (rejectErr || !rejectedReq) {
      return jsonErr(rejectErr?.message || 'Could not finalize rejection status.', 400)
    }

    await recordAuditEvent(auth.supabase, {
      action: 'APPROVAL_DECISION',
      entityType: reqRow.entity_type,
      entityId: reqRow.entity_id,
      referenceCode: reqRow.entity_label,
      description: `Owner ${reviewerName} REJECTED edit request on ${reqRow.entity_label || reqRow.entity_id} (submitted by ${reqRow.requested_by_name || 'Staff'}).${reviewNote ? ` Review note: ${reviewNote}` : ''}`,
      oldValues: reqRow.previous_values,
      newValues: reqRow.proposed_changes,
      metadata: {
        decision: 'rejected',
        approval_request_id: reqRow.id,
        requested_by: reqRow.requested_by,
        requested_by_name: reqRow.requested_by_name,
        change_reason: reqRow.change_reason,
        review_note: reviewNote || null,
      },
    })

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/audit-logs')

    return jsonOk({
      request: rejectedReq,
      message: `Rejected edit request on ${reqRow.entity_label || 'record'}.`,
    })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Unexpected error processing approval decision.',
      500
    )
  }
}

export async function POST(request: Request) {
  return handleApprovalDecision(request)
}

export async function PATCH(request: Request) {
  return handleApprovalDecision(request)
}
