import type { SupabaseClient } from '@supabase/supabase-js'

const IGNORED_DIFF_FIELDS = new Set([
  'id',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
  'staff_edit_count',
  'last_edited_by',
  'last_edited_at',
])

function normalizeAuditValue(val: unknown): unknown {
  if (val === undefined || val === null) return null
  if (typeof val === 'string') {
    const trimmed = val.trim()
    return trimmed.length === 0 ? null : trimmed
  }
  return val
}

function valuesEqualForAudit(a: unknown, b: unknown): boolean {
  const na = normalizeAuditValue(a)
  const nb = normalizeAuditValue(b)
  if (na === nb) return true
  if (na === null || nb === null) return false
  if (typeof na === 'number' || typeof nb === 'number') {
    const numA = Number(na)
    const numB = Number(nb)
    if (Number.isFinite(numA) && Number.isFinite(numB)) {
      return numA === numB
    }
  }
  return JSON.stringify(na) === JSON.stringify(nb)
}

export function computeFieldDiff(
  previousRow: Record<string, unknown> | null | undefined,
  nextValues: Record<string, unknown>,
  candidateKeys?: string[]
): {
  oldValues: Record<string, unknown>
  newValues: Record<string, unknown>
  changedFields: string[]
} {
  const oldValues: Record<string, unknown> = {}
  const newValues: Record<string, unknown> = {}
  const changedFields: string[] = []

  const keys = candidateKeys || Object.keys(nextValues)
  for (const key of keys) {
    if (IGNORED_DIFF_FIELDS.has(key)) continue
    if (!(key in nextValues) || nextValues[key] === undefined) continue
    const prevVal = previousRow ? previousRow[key] : undefined
    const nextVal = nextValues[key]
    if (!valuesEqualForAudit(prevVal, nextVal)) {
      oldValues[key] = normalizeAuditValue(prevVal)
      newValues[key] = normalizeAuditValue(nextVal)
      changedFields.push(key)
    }
  }

  return { oldValues, newValues, changedFields }
}

export interface RecordAuditEventInput {
  action: string
  entityType: string
  entityId?: string | null
  referenceCode?: string | null
  description: string
  oldValues?: Record<string, unknown> | null
  newValues?: Record<string, unknown> | null
  metadata?: Record<string, unknown>
}

export async function recordAuditEvent(
  supabase: SupabaseClient,
  input: RecordAuditEventInput
): Promise<void> {
  try {
    const mergedMetadata: Record<string, unknown> = {
      ...(input.metadata || {}),
    }
    if (input.referenceCode) {
      mergedMetadata.reference_code = input.referenceCode
    }
    if (input.oldValues && Object.keys(input.oldValues).length > 0) {
      mergedMetadata.old_values = input.oldValues
    }
    if (input.newValues && Object.keys(input.newValues).length > 0) {
      mergedMetadata.new_values = input.newValues
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: input.action,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId || null,
      p_description: input.description,
      p_metadata: mergedMetadata,
    })
  } catch {
    // Audit logging must never interrupt primary business operations
  }
}
