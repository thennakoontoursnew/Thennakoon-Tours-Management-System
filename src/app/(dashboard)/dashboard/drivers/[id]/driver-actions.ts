'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

export interface DriverActionResult {
  success: boolean
  error?: string
}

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

export async function addDriverLeaveAction(
  driverId: string,
  leaveData: {
    start_at: string
    end_at: string
    unavailability_type: string
    reason?: string
    notes?: string
  }
): Promise<DriverActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    if (!leaveData.start_at || !leaveData.end_at) {
      return { success: false, error: 'Start and end dates are required.' }
    }
    if (leaveData.end_at < leaveData.start_at) {
      return { success: false, error: 'End date cannot be earlier than start date.' }
    }

    const { error } = await supabase.from('driver_unavailability').insert({
      driver_id: driverId,
      start_at: leaveData.start_at,
      end_at: leaveData.end_at,
      unavailability_type: leaveData.unavailability_type || 'annual_leave',
      reason: cleanOptionalText(leaveData.reason),
      notes: cleanOptionalText(leaveData.notes),
      status: 'active',
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to set driver unavailability: ${error.message}` }
    }

    const todayIso = new Date().toISOString()
    if (leaveData.start_at <= todayIso && leaveData.end_at >= todayIso) {
      await supabase.from('drivers').update({ status: 'on_leave' }).eq('id', driverId)
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'DRIVER_LEAVE_ADDED',
      p_entity_type: 'driver',
      p_entity_id: driverId,
      p_description: `Set unavailability (${leaveData.unavailability_type}): ${leaveData.start_at.slice(0, 10)} -> ${leaveData.end_at.slice(0, 10)}`,
      p_metadata: {
        unavailability_type: leaveData.unavailability_type,
        start_at: leaveData.start_at,
        end_at: leaveData.end_at,
      },
    })

    revalidatePath(`/dashboard/drivers/${driverId}`)
    revalidatePath('/dashboard/drivers')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to set driver unavailability.',
    }
  }
}

export async function addDriverIncidentAction(
  driverId: string,
  incidentData: {
    booking_id?: string | null
    incident_date?: string
    incident_type: string
    severity?: string
    description: string
    action_taken?: string
  }
): Promise<DriverActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const desc = incidentData.description?.trim()
    if (!desc) {
      return { success: false, error: 'Incident description is required.' }
    }

    const { error } = await supabase.from('driver_incidents').insert({
      driver_id: driverId,
      booking_id: cleanOptionalText(incidentData.booking_id),
      incident_date: cleanOptionalDate(incidentData.incident_date) || new Date().toISOString().slice(0, 10),
      incident_type: incidentData.incident_type,
      severity: incidentData.severity || 'minor',
      description: desc,
      action_taken: cleanOptionalText(incidentData.action_taken),
      status: 'open',
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to log driver incident: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'DRIVER_INCIDENT_ADDED',
      p_entity_type: 'driver',
      p_entity_id: driverId,
      p_description: `Logged incident (${incidentData.incident_type}): ${desc.slice(0, 60)}`,
      p_metadata: { incident_type: incidentData.incident_type, severity: incidentData.severity || 'minor' },
    })

    revalidatePath(`/dashboard/drivers/${driverId}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to log driver incident.',
    }
  }
}

export async function addDriverNoteAction(
  driverId: string,
  note: string,
  noteType: string,
  isImportant: boolean
): Promise<DriverActionResult> {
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

    const { error } = await supabase.from('driver_notes').insert({
      driver_id: driverId,
      note: trimmedNote,
      note_type: noteType || 'general',
      is_important: Boolean(isImportant),
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to save driver note: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'DRIVER_NOTE_ADDED',
      p_entity_type: 'driver',
      p_entity_id: driverId,
      p_description: `Added driver note (${noteType || 'general'})`,
      p_metadata: { note_type: noteType || 'general', is_important: Boolean(isImportant) },
    })

    revalidatePath(`/dashboard/drivers/${driverId}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save driver note.',
    }
  }
}

export async function addDriverDocumentAction(
  driverId: string,
  docData: {
    document_type: string
    storage_path?: string
    public_url?: string
    file_name?: string
    expiry_date?: string
  }
): Promise<DriverActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { error } = await supabase.from('driver_documents').insert({
      driver_id: driverId,
      document_type: docData.document_type || 'other',
      storage_path: cleanOptionalText(docData.storage_path) || `manual/${driverId}/${Date.now()}`,
      public_url: cleanOptionalText(docData.public_url),
      file_name: cleanOptionalText(docData.file_name),
      expiry_date: cleanOptionalDate(docData.expiry_date),
      uploaded_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to save driver document: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'DRIVER_DOCUMENT_ADDED',
      p_entity_type: 'driver',
      p_entity_id: driverId,
      p_description: `Added driver document (${docData.document_type || 'other'})`,
      p_metadata: { document_type: docData.document_type || 'other' },
    })

    revalidatePath(`/dashboard/drivers/${driverId}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save driver document.',
    }
  }
}
