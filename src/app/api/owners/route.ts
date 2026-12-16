import { NextResponse } from 'next/server'
import { jsonErr, jsonOk, omitKeys, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { executeLockedEntityUpdate } from '@/lib/audit/edit-lock-server'
import { formatZodIssueError, vehicleOwnerSchema } from '@/lib/validations/master-data'
import {
  createOwnerPayoutAction,
  createOwnerStatementAction,
  toggleVehicleOwnerStatusAction,
  updatePayoutStatusAction,
} from '@/app/(dashboard)/dashboard/fleet/owners/owner-actions'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'

const OWNER_ROLES = ['owner', 'admin', 'manager', 'operations_staff', 'finance_staff']

const cleanOpt = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

async function getNextOwnerNumber(supabase: SupabaseClient): Promise<string> {
  try {
    const { data } = await supabase.rpc('generate_next_owner_number_v2')
    if (data) return String(data)
  } catch {}
  try {
    const { data } = await supabase.rpc('generate_next_owner_number')
    if (data) return String(data)
  } catch {}
  return `OWN-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`
}

function buildOwnerPayload(data: Record<string, unknown>, existing?: Record<string, unknown> | null) {
  const holderName =
    cleanOpt(data.account_holder_name) ?? cleanOpt(data.bank_account_name) ?? null
  const accNumber =
    cleanOpt(data.account_number) ?? cleanOpt(data.bank_account_number) ?? null
  const revShare =
    data.revenue_share_pct !== undefined && data.revenue_share_pct !== ''
      ? Number(data.revenue_share_pct)
      : 0

  return {
    full_name: String(data.full_name || '').trim(),
    company_name: cleanOpt(data.company_name),
    owner_type: cleanOpt(data.owner_type) || 'individual',
    national_id: cleanOpt(data.national_id),
    mobile: cleanOpt(data.mobile),
    whatsapp: cleanOpt(data.whatsapp) || cleanOpt(data.mobile),
    email: cleanOpt(data.email)?.toLowerCase() || null,
    address: cleanOpt(data.address),
    bank_account_name: holderName,
    account_holder_name: holderName,
    bank_name: cleanOpt(data.bank_name),
    bank_account_number: accNumber,
    account_number: accNumber,
    bank_branch: cleanOpt(data.bank_branch),
    bank_swift_or_notes: cleanOpt(data.bank_swift_or_notes),
    settlement_rule: cleanOpt(data.settlement_rule) || (existing?.settlement_rule as string) || 'percentage',
    revenue_share_pct: Number.isFinite(revShare) ? revShare : 0,
    flat_rate_per_day:
      data.flat_rate_per_day !== undefined && data.flat_rate_per_day !== '' && data.flat_rate_per_day !== null
        ? Number(data.flat_rate_per_day)
        : null,
    monthly_km_quota:
      data.monthly_km_quota !== undefined && data.monthly_km_quota !== ''
        ? Number(data.monthly_km_quota)
        : Number(existing?.monthly_km_quota ?? 3000),
    owner_excess_km_rate:
      data.owner_excess_km_rate !== undefined && data.owner_excess_km_rate !== ''
        ? Number(data.owner_excess_km_rate)
        : Number(existing?.owner_excess_km_rate ?? 0),
    payment_terms: cleanOpt(data.payment_terms) || 'monthly',
    signature_url: cleanOpt(data.signature_url) ?? (existing?.signature_url as string | null) ?? null,
    notes: cleanOpt(data.notes),
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: OWNER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'create'

    if (action === 'payout') {
      const res = await createOwnerPayoutAction(body)
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({ payout: res.payout, data: res.payout }, 201)
    }

    if (action === 'statement') {
      const res = await createOwnerStatementAction(body)
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({ statement: res.statement, data: res.statement }, 201)
    }

    if (!String(body.full_name || '').trim()) {
      return jsonErr('Full Name: Owner Full Name is required.', 400)
    }

    const parsedOwner = vehicleOwnerSchema.safeParse(body)
    if (!parsedOwner.success) {
      return jsonErr(formatZodIssueError(parsedOwner.error), 400)
    }

    const { supabase } = auth
    const ownerNumber = await getNextOwnerNumber(supabase)
    const ownerPayload: Record<string, unknown> = {
      owner_number: ownerNumber,
      ...buildOwnerPayload(parsedOwner.data as unknown as Record<string, unknown>),
      is_active: true,
    }

    let { data: owner, error } = await supabase
      .from('vehicle_owners')
      .insert(ownerPayload)
      .select()
      .single()

    if (error && /account_holder_name|account_number|bank_swift_or_notes|PGRST204/i.test(error.message || '')) {
      const legacyOwner = omitKeys(ownerPayload, ['account_holder_name', 'account_number', 'bank_swift_or_notes'])
      const retry = await supabase.from('vehicle_owners').insert(legacyOwner).select().single()
      owner = retry.data
      error = retry.error
    }

    if (error || !owner) {
      return jsonErr(error?.message || 'Failed to create vehicle owner.', 400)
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'OWNER_CREATED',
      p_entity_type: 'vehicle_owner',
      p_entity_id: owner.id,
      p_description: `Created vehicle owner ${owner.owner_number} (${owner.full_name})`,
      p_metadata: { owner_number: owner.owner_number, full_name: owner.full_name },
    })

    revalidatePath('/dashboard/fleet/owners')
    revalidatePath('/dashboard/vehicles/new')
    return jsonOk({ owner, data: owner }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating vehicle owner.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: OWNER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) {
      return jsonErr('Owner or Payout ID is required.', 400)
    }

    if (action === 'toggle') {
      const res = await toggleVehicleOwnerStatusAction(id, Boolean(body.isActive))
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({ id, is_active: Boolean(body.isActive) })
    }

    if (action === 'payout_status') {
      const res = await updatePayoutStatusAction(
        id,
        String(body.status || 'pending'),
        cleanOpt(body.paymentDate) ?? undefined,
        cleanOpt(body.paymentReference) ?? undefined,
        body.amountPaid !== undefined ? Number(body.amountPaid) : undefined
      )
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({ id })
    }

    if (!String(body.full_name || '').trim()) {
      return jsonErr('Full Name: Owner Full Name is required.', 400)
    }

    const { supabase, user } = auth
    const { data: existing } = await supabase
      .from('vehicle_owners')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return jsonErr('Vehicle owner record not found.', 404)
    }

    const parsedOwner = vehicleOwnerSchema.safeParse(body)
    if (!parsedOwner.success) {
      return jsonErr(formatZodIssueError(parsedOwner.error), 400)
    }

    const updatePayload: Record<string, unknown> = {
      ...buildOwnerPayload(
        parsedOwner.data as unknown as Record<string, unknown>,
        existing as Record<string, unknown> | null
      ),
    }

    const ownerLabel = `${existing.owner_number || id} (${String(body.full_name || existing.full_name || '').trim()})`.trim()
    const changeReason = cleanOpt(body.changeReason) ?? cleanOpt(body.change_reason)

    const lockRes = await executeLockedEntityUpdate({
      supabase,
      user,
      entityType: 'vehicle_owner',
      entityId: id,
      entityLabel: ownerLabel,
      referenceCode: existing.owner_number || null,
      candidatePayload: updatePayload,
      changeReason,
      auditUpdateAction: 'OWNER_UPDATED',
      auditEntityType: 'vehicle_owner',
      descriptionPrefix: 'Updated vehicle owner',
    })

    if (!lockRes.success) {
      return NextResponse.json(
        {
          success: false,
          error: lockRes.error || 'Failed to update vehicle owner.',
          requiresReason: Boolean(lockRes.requiresReason),
          modifiedFields: lockRes.modifiedFields || [],
          modifiedFieldLabels: lockRes.modifiedFieldLabels || [],
        },
        { status: lockRes.statusCode || 400 }
      )
    }

    const { data: updated } = await supabase
      .from('vehicle_owners')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    revalidatePath('/dashboard/fleet/owners')
    revalidatePath('/dashboard/audit-logs')
    return jsonOk({
      owner: updated || existing,
      data: updated || existing,
      pendingApproval: Boolean(lockRes.pendingApproval),
      approvalRequestId: lockRes.approvalRequestId || null,
      appliedEmptyFields: lockRes.appliedEmptyFields || [],
      modifiedFields: lockRes.modifiedFields || [],
      staffEditCount: lockRes.staffEditCount,
      message: lockRes.message,
    })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating vehicle owner.', 500)
  }
}
