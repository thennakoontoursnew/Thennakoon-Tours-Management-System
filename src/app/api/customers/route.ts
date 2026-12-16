import { NextResponse } from 'next/server'
import { jsonErr, jsonOk, omitKeys, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { customerSchema, formatZodIssueError } from '@/lib/validations/master-data'
import { searchCustomersInDb } from '@/lib/crm/customer-search'
import { executeLockedEntityUpdate } from '@/lib/audit/edit-lock-server'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'

const CUSTOMER_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CUSTOMER_ROLES })
    if (!auth.ok) return auth.response

    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q') || ''
    const rawLimit = Number(searchParams.get('limit') || 25)
    const limit = Number.isFinite(rawLimit) ? rawLimit : 25

    const customers = await searchCustomersInDb(auth.supabase, q, limit)
    return jsonOk({ customers, total: customers.length })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Failed to search customers.', 500)
  }
}

const cleanOpt = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

const cleanDateOpt = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

function normalizeCustomerBody(raw: Record<string, unknown>): Record<string, unknown> {
  const companyVal = cleanOpt(raw.company_name)
  const rawType = typeof raw.customer_type === 'string' ? raw.customer_type.trim() : ''
  const resolvedType = rawType || (companyVal ? 'company' : 'individual')
  const addressLine1 = cleanOpt(raw.address_line_1) ?? cleanOpt(raw.address)
  return {
    ...raw,
    customer_type: resolvedType,
    address_line_1: addressLine1,
  }
}

async function generateNextCustomerCode(supabase: SupabaseClient): Promise<string> {
  const { data: rows } = await supabase
    .from('customers')
    .select('customer_code')
    .ilike('customer_code', 'CUS-%')
    .order('customer_code', { ascending: false })
    .limit(10)

  let maxNum = 1000
  for (const row of rows || []) {
    const match = String(row.customer_code || '').match(/^CUS-(\d+)$/i)
    if (match) {
      const parsed = parseInt(match[1], 10)
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed
      }
    }
  }
  return `CUS-${String(maxNum + 1).padStart(6, '0')}`
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CUSTOMER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const raw = normalizeCustomerBody(parsedBody.body)
    const parsed = customerSchema.safeParse(raw)
    if (!parsed.success) {
      return jsonErr(formatZodIssueError(parsed.error), 400)
    }

    const { supabase, user } = auth
    const tagIds = Array.isArray(raw.tagIds) ? raw.tagIds.map(String).filter(Boolean) : []
    const addressLine1 = cleanOpt(raw.address_line_1) ?? cleanOpt(raw.address)

    const payload: Record<string, unknown> = {
      ...parsed.data,
      date_of_birth: cleanDateOpt(raw.date_of_birth),
      driving_license_expiry: cleanDateOpt(raw.driving_license_expiry),
      nic: cleanOpt(raw.nic),
      passport_number: cleanOpt(raw.passport_number),
      company_name: cleanOpt(raw.company_name),
      nationality: cleanOpt(raw.nationality),
      gender: cleanOpt(raw.gender),
      whatsapp: cleanOpt(raw.whatsapp) || parsed.data.mobile.trim(),
      email: cleanOpt(raw.email)?.toLowerCase() || null,
      address_line_1: addressLine1,
      address_line_2: cleanOpt(raw.address_line_2),
      city: cleanOpt(raw.city),
      country: cleanOpt(raw.country) || 'Sri Lanka',
      address: addressLine1,
      driving_license_number: cleanOpt(raw.driving_license_number),
      source: cleanOpt(raw.source),
      preferred_vehicle_id: cleanOpt(raw.preferred_vehicle_id),
      signature_url: cleanOpt(raw.signature_url),
      notes: cleanOpt(raw.notes),
      bank_name: cleanOpt(raw.bank_name),
      bank_branch: cleanOpt(raw.bank_branch),
      account_holder_name: cleanOpt(raw.account_holder_name),
      account_number: cleanOpt(raw.account_number),
      bank_swift_or_notes: cleanOpt(raw.bank_swift_or_notes),
      created_by: user.id,
      updated_by: user.id,
    }

    const insertCustomer = async (row: Record<string, unknown>) =>
      await supabase.from('customers').insert(row).select().single()

    let { data: newCustomer, error: insertError } = await insertCustomer(payload)

    // Fallback if customer_code sequence collides or bank columns aren't migrated yet
    if (insertError && /bank_name|bank_branch|account_holder_name|account_number|bank_swift_or_notes|PGRST204/i.test(insertError.message || '')) {
      const legacyPayload = omitKeys(payload, [
        'bank_name',
        'bank_branch',
        'account_holder_name',
        'account_number',
        'bank_swift_or_notes',
      ])
      const retry = await insertCustomer(legacyPayload)
      newCustomer = retry.data
      insertError = retry.error
    }

    if (insertError && insertError.code === '23505' && /customer_code/i.test(insertError.message || '')) {
      const nextCode = await generateNextCustomerCode(supabase)
      const retry = await insertCustomer({ ...payload, customer_code: nextCode })
      newCustomer = retry.data
      insertError = retry.error
    }

    if (insertError || !newCustomer) {
      const msg = (insertError?.message || '').toLowerCase()
      if (msg.includes('nic')) return jsonErr('A customer with this NIC already exists.', 400)
      if (msg.includes('passport')) return jsonErr('A customer with this Passport Number already exists.', 400)
      return jsonErr(insertError?.message || 'Failed to create customer record.', 400)
    }

    if (tagIds.length > 0) {
      await supabase.from('customer_tag_assignments').insert(
        tagIds.map((tagId) => ({
          customer_id: newCustomer.id,
          tag_id: tagId,
          created_by: user.id,
        }))
      )
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CREATE_CUSTOMER',
      p_entity_type: 'customer',
      p_entity_id: newCustomer.id,
      p_description: `Created customer ${newCustomer.customer_code} (${newCustomer.full_name})`,
      p_metadata: { customer_type: newCustomer.customer_type, mobile: newCustomer.mobile },
    })

    revalidatePath('/dashboard/customers')
    revalidatePath('/dashboard/quotations/new')
    revalidatePath('/dashboard')

    return jsonOk({ customer: newCustomer, customerId: newCustomer.id, data: newCustomer }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating customer.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CUSTOMER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) {
      return jsonErr('Customer ID is required.', 400)
    }

    const { supabase, user } = auth

    if (action === 'archive') {
      const { error } = await supabase
        .from('customers')
        .update({
          is_archived: true,
          archived_at: new Date().toISOString(),
          updated_by: user.id,
        })
        .eq('id', id)

      if (error) return jsonErr(`Failed to archive customer: ${error.message}`, 400)

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'ARCHIVE_CUSTOMER',
        p_entity_type: 'customer',
        p_entity_id: id,
        p_description: 'Archived customer record',
      })

      revalidatePath('/dashboard/customers')
      revalidatePath(`/dashboard/customers/${id}`)
      return jsonOk({ id })
    }

    if (action === 'risk') {
      const riskFlag = String(body.riskFlag || 'normal')
      const riskReason = cleanOpt(body.riskReason)
      const { error } = await supabase
        .from('customers')
        .update({
          risk_flag: riskFlag,
          risk_reason: riskReason,
          risk_set_by: user.id,
          risk_set_at: new Date().toISOString(),
        })
        .eq('id', id)

      if (error) return jsonErr(`Failed to update customer risk status: ${error.message}`, 400)

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'CUSTOMER_RISK_CHANGED',
        p_entity_type: 'customer',
        p_entity_id: id,
        p_description: `Updated risk flag to ${riskFlag.toUpperCase()}`,
        p_metadata: { risk_flag: riskFlag, risk_reason: riskReason },
      })

      revalidatePath(`/dashboard/customers/${id}`)
      revalidatePath('/dashboard/customers')
      return jsonOk({ id, risk_flag: riskFlag })
    }

    const normalizedBody = normalizeCustomerBody(body)
    const parsed = customerSchema.safeParse(normalizedBody)
    if (!parsed.success) {
      return jsonErr(formatZodIssueError(parsed.error), 400)
    }

    const addressLine1 = cleanOpt(normalizedBody.address_line_1)
    const updatePayload: Record<string, unknown> = {
      ...parsed.data,
      date_of_birth: cleanDateOpt(body.date_of_birth),
      driving_license_expiry: cleanDateOpt(body.driving_license_expiry),
      nic: cleanOpt(body.nic),
      passport_number: cleanOpt(body.passport_number),
      company_name: cleanOpt(body.company_name),
      nationality: cleanOpt(body.nationality),
      gender: cleanOpt(body.gender),
      whatsapp: cleanOpt(body.whatsapp) || parsed.data.mobile.trim(),
      email: cleanOpt(body.email)?.toLowerCase() || null,
      address_line_1: addressLine1,
      address_line_2: cleanOpt(body.address_line_2),
      city: cleanOpt(body.city),
      country: cleanOpt(body.country) || 'Sri Lanka',
      address: addressLine1,
      driving_license_number: cleanOpt(body.driving_license_number),
      source: cleanOpt(body.source),
      preferred_vehicle_id: cleanOpt(body.preferred_vehicle_id),
      signature_url: cleanOpt(body.signature_url),
      notes: cleanOpt(body.notes),
      bank_name: cleanOpt(body.bank_name),
      bank_branch: cleanOpt(body.bank_branch),
      account_holder_name: cleanOpt(body.account_holder_name),
      account_number: cleanOpt(body.account_number),
      bank_swift_or_notes: cleanOpt(body.bank_swift_or_notes),
      updated_by: user.id,
    }

    const { data: existingCustomer } = await supabase
      .from('customers')
      .select('customer_code, full_name')
      .eq('id', id)
      .maybeSingle()

    const entityLabel = existingCustomer
      ? `${existingCustomer.customer_code || ''} (${parsed.data.full_name || existingCustomer.full_name})`.trim()
      : parsed.data.full_name

    const changeReason =
      cleanOpt(body.changeReason) ?? cleanOpt(body.change_reason)

    const lockRes = await executeLockedEntityUpdate({
      supabase,
      user,
      entityType: 'customer',
      entityId: id,
      entityLabel,
      referenceCode: existingCustomer?.customer_code || null,
      candidatePayload: updatePayload,
      changeReason,
      auditUpdateAction: 'UPDATE_CUSTOMER',
      auditEntityType: 'customer',
      descriptionPrefix: 'Updated customer',
    })

    if (!lockRes.success) {
      return NextResponse.json(
        {
          success: false,
          error: lockRes.error || 'Failed to update customer.',
          requiresReason: Boolean(lockRes.requiresReason),
          modifiedFields: lockRes.modifiedFields || [],
          modifiedFieldLabels: lockRes.modifiedFieldLabels || [],
        },
        { status: lockRes.statusCode || 400 }
      )
    }

    revalidatePath(`/dashboard/customers/${id}`)
    revalidatePath('/dashboard/customers')
    revalidatePath('/dashboard/audit-logs')
    return jsonOk({
      id,
      pendingApproval: Boolean(lockRes.pendingApproval),
      approvalRequestId: lockRes.approvalRequestId || null,
      appliedEmptyFields: lockRes.appliedEmptyFields || [],
      modifiedFields: lockRes.modifiedFields || [],
      staffEditCount: lockRes.staffEditCount,
      message: lockRes.message,
    })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating customer.', 500)
  }
}
