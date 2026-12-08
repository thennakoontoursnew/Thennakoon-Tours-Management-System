'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

export interface CrmActionResult {
  success: boolean
  error?: string
}

const VALID_CUSTOMER_DOC_TYPES = new Set([
  'nic_front',
  'nic_back',
  'passport',
  'driving_license',
  'company_registration',
  'authorization_letter',
  'other',
])

const cleanOptionalText = (val: unknown): string | null => {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

const cleanOptionalDate = (val: unknown): string | null => {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  if (!trimmed) return null
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

export async function addCustomerNoteAction(
  customerId: string,
  note: string,
  noteType: string,
  isImportant: boolean
): Promise<CrmActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const trimmedNote = note?.trim()
    if (!trimmedNote) {
      return { success: false, error: 'Note content is required.' }
    }

    // public.customer_notes stores (customer_id, note, created_by); embed priority & category cleanly
    const prefixParts: string[] = []
    if (isImportant) prefixParts.push('[IMPORTANT]')
    if (noteType && noteType !== 'general') {
      prefixParts.push(`[${noteType.toUpperCase()}]`)
    }
    const formattedNote = prefixParts.length > 0 ? `${prefixParts.join(' ')} ${trimmedNote}` : trimmedNote

    const { error } = await supabase.from('customer_notes').insert({
      customer_id: customerId,
      note: formattedNote,
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to save customer note: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CUSTOMER_NOTE_ADDED',
      p_entity_type: 'customer',
      p_entity_id: customerId,
      p_description: `Added ${noteType || 'general'} note (${isImportant ? 'Important' : 'Normal'}): ${trimmedNote.slice(0, 60)}`,
      p_metadata: { note_type: noteType || 'general', is_important: Boolean(isImportant) },
    })

    revalidatePath(`/dashboard/customers/${customerId}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save customer note.',
    }
  }
}

export async function addCustomerDocumentAction(
  customerId: string,
  docData: {
    document_type: string
    document_number?: string
    issue_date?: string
    expiry_date?: string
    notes?: string
  }
): Promise<CrmActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const docType = VALID_CUSTOMER_DOC_TYPES.has(docData.document_type) ? docData.document_type : 'other'
    const issueDate = cleanOptionalDate(docData.issue_date)
    const expiryDate = cleanOptionalDate(docData.expiry_date)

    if (issueDate && expiryDate && expiryDate < issueDate) {
      return { success: false, error: 'Expiry date cannot be earlier than issue date.' }
    }

    const { error } = await supabase.from('customer_documents').insert({
      customer_id: customerId,
      document_type: docType,
      document_number: cleanOptionalText(docData.document_number),
      issue_date: issueDate,
      expiry_date: expiryDate,
      notes: cleanOptionalText(docData.notes),
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to save verification document: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CUSTOMER_DOCUMENT_ADDED',
      p_entity_type: 'customer',
      p_entity_id: customerId,
      p_description: `Added verification document: ${docType.replace('_', ' ')}`,
      p_metadata: { document_type: docType, expiry_date: expiryDate },
    })

    revalidatePath(`/dashboard/customers/${customerId}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save verification document.',
    }
  }
}

export async function updateCustomerRiskAction(
  customerId: string,
  riskFlag: string,
  riskReason?: string
): Promise<CrmActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { error } = await supabase
      .from('customers')
      .update({
        risk_flag: riskFlag,
        risk_reason: cleanOptionalText(riskReason),
        risk_set_by: user.id,
        risk_set_at: new Date().toISOString(),
      })
      .eq('id', customerId)

    if (error) {
      return { success: false, error: `Failed to update risk status: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CUSTOMER_RISK_CHANGED',
      p_entity_type: 'customer',
      p_entity_id: customerId,
      p_description: `Updated risk flag to [${riskFlag.toUpperCase()}]. Reason: ${cleanOptionalText(riskReason) || 'N/A'}`,
      p_metadata: { risk_flag: riskFlag, risk_reason: cleanOptionalText(riskReason) },
    })

    revalidatePath(`/dashboard/customers/${customerId}`)
    revalidatePath('/dashboard/customers')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update customer risk status.',
    }
  }
}
