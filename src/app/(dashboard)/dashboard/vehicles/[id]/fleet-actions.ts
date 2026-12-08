'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

export interface FleetActionResult {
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

export async function logOdometerAction(
  vehicleId: string,
  newOdometer: number,
  sourceType: string,
  notes?: string,
  isOwnerOverride?: boolean
): Promise<FleetActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const numericOdo = Number(newOdometer)
    if (!Number.isFinite(numericOdo) || numericOdo < 0) {
      return { success: false, error: 'Please enter a valid odometer reading.' }
    }

    let userRole = 'viewer'
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (prof?.role) userRole = prof.role

    const { data: veh, error: fetchErr } = await supabase
      .from('vehicles')
      .select('current_mileage')
      .eq('id', vehicleId)
      .single()

    if (fetchErr || !veh) {
      return { success: false, error: 'Vehicle record not found.' }
    }

    const currentMile = Number(veh.current_mileage || 0)

    if (numericOdo < currentMile && userRole !== 'owner' && !isOwnerOverride) {
      return {
        success: false,
        error: `New odometer reading (${numericOdo.toLocaleString()} KM) cannot be less than current odometer (${currentMile.toLocaleString()} KM). Owner override required.`,
      }
    }

    const { error: logErr } = await supabase.from('vehicle_odometer_logs').insert({
      vehicle_id: vehicleId,
      odometer: numericOdo,
      source_type: sourceType || 'manual',
      notes: cleanOptionalText(notes),
      recorded_by: user.id,
    })

    if (logErr) {
      return { success: false, error: `Failed to log odometer reading: ${logErr.message}` }
    }

    const { error: updErr } = await supabase
      .from('vehicles')
      .update({ current_mileage: numericOdo })
      .eq('id', vehicleId)

    if (updErr) {
      return { success: false, error: `Failed to update vehicle mileage: ${updErr.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'VEHICLE_ODOMETER_UPDATED',
      p_entity_type: 'vehicle',
      p_entity_id: vehicleId,
      p_description: `Updated odometer from ${currentMile.toLocaleString()} KM to ${numericOdo.toLocaleString()} KM (${sourceType || 'manual'})`,
      p_metadata: {
        previous_odometer: currentMile,
        new_odometer: numericOdo,
        source_type: sourceType || 'manual',
      },
    })

    revalidatePath(`/dashboard/vehicles/${vehicleId}`)
    revalidatePath('/dashboard/vehicles')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to log odometer reading.',
    }
  }
}

export async function addVehicleDocumentAction(docData: {
  vehicle_id: string
  document_type: string
  document_number?: string
  issue_date?: string
  expiry_date?: string
  provider?: string
  notes?: string
}): Promise<FleetActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const issueDate = cleanOptionalDate(docData.issue_date)
    const expiryDate = cleanOptionalDate(docData.expiry_date)
    if (!expiryDate) {
      return { success: false, error: 'Expiry date is required for vehicle compliance documents.' }
    }
    if (issueDate && expiryDate < issueDate) {
      return { success: false, error: 'Expiry date cannot be earlier than issue date.' }
    }

    const docType = docData.document_type || 'other'
    const { error } = await supabase.from('vehicle_documents').insert({
      vehicle_id: docData.vehicle_id,
      document_type: docType,
      document_number: cleanOptionalText(docData.document_number),
      issue_date: issueDate,
      expiry_date: expiryDate,
      provider: cleanOptionalText(docData.provider),
      notes: cleanOptionalText(docData.notes),
      status: 'valid',
    })

    if (error) {
      return { success: false, error: `Failed to save vehicle document: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'VEHICLE_DOCUMENT_ADDED',
      p_entity_type: 'vehicle',
      p_entity_id: docData.vehicle_id,
      p_description: `Added vehicle ${docType.replace('_', ' ')} (Expires: ${expiryDate})`,
      p_metadata: { document_type: docType, expiry_date: expiryDate },
    })

    revalidatePath(`/dashboard/vehicles/${docData.vehicle_id}`)
    revalidatePath('/dashboard/reminders')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save vehicle document.',
    }
  }
}
