import type { SupabaseClient, User } from '@supabase/supabase-js'
import { isOwnerRole } from '@/lib/auth/owner-guard'
import { computeFieldDiff, recordAuditEvent } from '@/lib/audit/audit-service'
import {
  classifyEntityEditChanges,
  formatLockableFieldLabel,
  getLockFieldsForEntity,
  type LockableEntityType,
} from '@/lib/audit/edit-lock'

const ENTITY_TABLE_MAP: Record<LockableEntityType, string> = {
  vehicle: 'vehicles',
  customer: 'customers',
  vehicle_owner: 'vehicle_owners',
  driver: 'drivers',
}

export interface ExecuteLockedEntityUpdateParams {
  supabase: SupabaseClient
  user: User
  entityType: LockableEntityType
  entityId: string
  entityLabel: string
  referenceCode?: string | null
  candidatePayload: Record<string, unknown>
  changeReason?: string | null
  auditUpdateAction: string
  auditEntityType?: string
  descriptionPrefix?: string
}

export interface ExecuteLockedEntityUpdateResult {
  success: boolean
  error?: string
  statusCode?: number
  pendingApproval?: boolean
  requiresReason?: boolean
  modifiedFields?: string[]
  modifiedFieldLabels?: string[]
  appliedEmptyFields?: string[]
  approvalRequestId?: string | null
  staffEditCount?: number
  message?: string
}

export async function executeLockedEntityUpdate(
  params: ExecuteLockedEntityUpdateParams
): Promise<ExecuteLockedEntityUpdateResult> {
  const {
    supabase,
    user,
    entityType,
    entityId,
    entityLabel,
    referenceCode,
    candidatePayload,
    changeReason,
    auditUpdateAction,
    auditEntityType,
    descriptionPrefix,
  } = params

  const { data: profile, error: profError } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (profError || !profile || profile.is_active === false) {
    return {
      success: false,
      statusCode: 403,
      error: 'Unauthorized or inactive user account.',
    }
  }

  const tableName = ENTITY_TABLE_MAP[entityType]
  const { data: existingRow, error: fetchError } = await supabase
    .from(tableName)
    .select('*')
    .eq('id', entityId)
    .maybeSingle()

  if (fetchError || !existingRow) {
    return {
      success: false,
      statusCode: 404,
      error: fetchError?.message || `Record not found in ${tableName}.`,
    }
  }

  const existingRecord = existingRow as Record<string, unknown>
  const nowIso = new Date().toISOString()
  const hasUpdatedAtColumn = 'updated_at' in existingRecord
  const callerIsOwner = isOwnerRole(profile)

  const lockKeys = getLockFieldsForEntity(entityType)

  const diff = computeFieldDiff(existingRecord, candidatePayload, lockKeys)

  // 1. Active Owner accounts always edit directly without lock restrictions
  if (callerIsOwner) {
    const updatePayload: Record<string, unknown> = {
      ...candidatePayload,
      last_edited_by: user.id,
      last_edited_at: nowIso,
    }
    if (hasUpdatedAtColumn) {
      updatePayload.updated_at = nowIso
    }

    const { error: updateErr } = await supabase
      .from(tableName)
      .update(updatePayload)
      .eq('id', entityId)

    if (updateErr) {
      return { success: false, statusCode: 400, error: updateErr.message }
    }

    if (diff.changedFields.length > 0) {
      await recordAuditEvent(supabase, {
        action: auditUpdateAction,
        entityType: auditEntityType || entityType,
        entityId,
        referenceCode: referenceCode || entityLabel,
        description: `${descriptionPrefix || 'Updated'} ${entityLabel} (${diff.changedFields.length} field(s) modified directly by Owner)`,
        oldValues: diff.oldValues,
        newValues: diff.newValues,
        metadata: {
          changed_fields: diff.changedFields,
          actor_is_owner: true,
        },
      })
    }

    return {
      success: true,
      pendingApproval: false,
      staffEditCount: Number(existingRecord.staff_edit_count || 0),
      message: 'Changes saved directly by Owner.',
    }
  }

  // 2. Non-Owner / Staff path
  const classification = classifyEntityEditChanges({
    existingRow: existingRecord,
    nextValues: candidatePayload,
    trackKeys: lockKeys,
  })

  if (!classification.hasChanges) {
    return {
      success: true,
      pendingApproval: false,
      staffEditCount: Number(existingRecord.staff_edit_count || 0),
      message: 'No changes detected.',
    }
  }

  const currentEditCount = Number(existingRecord.staff_edit_count || 0)

  // 2A. First Edit (`staff_edit_count === 0`): Allow immediately and increment to 1
  if (currentEditCount === 0) {
    const updatePayload: Record<string, unknown> = {
      ...candidatePayload,
      staff_edit_count: 1,
      last_edited_by: user.id,
      last_edited_at: nowIso,
    }
    if (hasUpdatedAtColumn) {
      updatePayload.updated_at = nowIso
    }

    const { error: updateErr } = await supabase
      .from(tableName)
      .update(updatePayload)
      .eq('id', entityId)

    if (updateErr) {
      return { success: false, statusCode: 400, error: updateErr.message }
    }

    await recordAuditEvent(supabase, {
      action: auditUpdateAction,
      entityType: auditEntityType || entityType,
      entityId,
      referenceCode: referenceCode || entityLabel,
      description: `${descriptionPrefix || 'Updated'} ${entityLabel} (1st Staff Edit — Record now protected; ${diff.changedFields.length} field(s) updated)`,
      oldValues: diff.oldValues,
      newValues: diff.newValues,
      metadata: {
        changed_fields: diff.changedFields,
        edit_lock_transition: '0 -> 1',
      },
    })

    return {
      success: true,
      pendingApproval: false,
      staffEditCount: 1,
      message:
        'Changes saved. This record has used its 1st staff edit — future modifications to existing fields will require a reason note and Owner approval.',
    }
  }

  // 2B. Locked Record (`staff_edit_count >= 1`)
  const hasExistingMods = classification.modifiedExistingFields.length > 0
  const hasEmptyAdds = classification.addedEmptyFields.length > 0

  if (!hasExistingMods && hasEmptyAdds) {
    // Only previously empty fields were filled — apply directly without Owner approval
    const updatePayload: Record<string, unknown> = {
      ...classification.emptyAdditions,
      last_edited_by: user.id,
      last_edited_at: nowIso,
    }
    if (hasUpdatedAtColumn) {
      updatePayload.updated_at = nowIso
    }

    const { error: emptyUpdateErr } = await supabase
      .from(tableName)
      .update(updatePayload)
      .eq('id', entityId)

    if (emptyUpdateErr) {
      return { success: false, statusCode: 400, error: emptyUpdateErr.message }
    }

    const emptyOldValues: Record<string, unknown> = {}
    for (const f of classification.addedEmptyFields) {
      emptyOldValues[f] = null
    }

    await recordAuditEvent(supabase, {
      action: auditUpdateAction,
      entityType: auditEntityType || entityType,
      entityId,
      referenceCode: referenceCode || entityLabel,
      description: `Added ${classification.addedEmptyFields.length} previously empty field(s) on protected ${entityLabel}`,
      oldValues: emptyOldValues,
      newValues: classification.emptyAdditions,
      metadata: {
        added_empty_fields: classification.addedEmptyFields,
        edit_mode: 'empty_fields_added_on_locked_record',
      },
    })

    return {
      success: true,
      pendingApproval: false,
      appliedEmptyFields: classification.addedEmptyFields,
      staffEditCount: currentEditCount,
      message: `Added ${classification.addedEmptyFields.length} previously empty field(s) directly.`,
    }
  }

  // Existing non-empty fields modified on locked record -> require reason & queue for Owner approval
  const trimmedReason = (changeReason || '').trim()
  if (trimmedReason.length < 5) {
    return {
      success: false,
      statusCode: 400,
      requiresReason: true,
      modifiedFields: classification.modifiedExistingFields,
      modifiedFieldLabels: classification.modifiedExistingFields.map(formatLockableFieldLabel),
      error:
        'This record is protected after its 1st staff edit. Please enter a Reason for Editing (minimum 5 characters) to submit modified existing fields for Owner approval.',
    }
  }

  // If caller also populated previously empty fields, save those empty fields immediately
  if (hasEmptyAdds) {
    const emptyUpdatePayload: Record<string, unknown> = {
      ...classification.emptyAdditions,
      last_edited_by: user.id,
      last_edited_at: nowIso,
    }
    if (hasUpdatedAtColumn) {
      emptyUpdatePayload.updated_at = nowIso
    }

    const { error: emptyErr } = await supabase
      .from(tableName)
      .update(emptyUpdatePayload)
      .eq('id', entityId)

    if (emptyErr) {
      return { success: false, statusCode: 400, error: emptyErr.message }
    }

    const emptyOld: Record<string, unknown> = {}
    for (const f of classification.addedEmptyFields) {
      emptyOld[f] = null
    }

    await recordAuditEvent(supabase, {
      action: auditUpdateAction,
      entityType: auditEntityType || entityType,
      entityId,
      referenceCode: referenceCode || entityLabel,
      description: `Filled ${classification.addedEmptyFields.length} previously empty field(s) directly on protected ${entityLabel}`,
      oldValues: emptyOld,
      newValues: classification.emptyAdditions,
      metadata: {
        added_empty_fields: classification.addedEmptyFields,
      },
    })
  }

  const { data: reqRow, error: insertReqErr } = await supabase
    .from('edit_approval_requests')
    .insert({
      entity_type: entityType,
      entity_id: entityId,
      entity_label: entityLabel,
      requested_by: user.id,
      requested_by_name: profile.full_name || profile.email || 'Staff Member',
      requested_by_role: profile.role,
      change_reason: trimmedReason,
      proposed_changes: classification.proposedChanges,
      previous_values: classification.previousValues,
      empty_additions: classification.emptyAdditions,
      status: 'pending',
    })
    .select('id')
    .single()

  if (insertReqErr) {
    return {
      success: false,
      statusCode: 400,
      error: `Failed to queue edit approval request: ${insertReqErr.message}`,
    }
  }

  await recordAuditEvent(supabase, {
    action: 'APPROVAL_REQUEST',
    entityType: auditEntityType || entityType,
    entityId,
    referenceCode: referenceCode || entityLabel,
    description: `Submitted edit approval request for ${entityLabel} (${classification.modifiedExistingFields.length} existing field(s)). Reason: ${trimmedReason}`,
    oldValues: classification.previousValues,
    newValues: classification.proposedChanges,
    metadata: {
      approval_request_id: reqRow?.id || null,
      change_reason: trimmedReason,
      modified_fields: classification.modifiedExistingFields,
      applied_empty_fields: classification.addedEmptyFields,
    },
  })

  return {
    success: true,
    pendingApproval: true,
    approvalRequestId: reqRow?.id || null,
    appliedEmptyFields: classification.addedEmptyFields,
    modifiedFields: classification.modifiedExistingFields,
    modifiedFieldLabels: classification.modifiedExistingFields.map(formatLockableFieldLabel),
    staffEditCount: currentEditCount,
    message: hasEmptyAdds
      ? `Saved ${classification.addedEmptyFields.length} new empty field(s) immediately, and submitted ${classification.modifiedExistingFields.length} protected field change(s) with your reason note for Owner approval.`
      : `Existing field changes (${classification.modifiedExistingFields.length}) submitted with your reason note for Owner approval.`,
  }
}
