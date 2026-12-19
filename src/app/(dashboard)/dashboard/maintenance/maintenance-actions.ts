'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { schedulePcloudMirror } from '@/lib/storage/pcloud-sync'
import { recordReturnDeductionsAndSyncSettlement } from '@/lib/bookings/return-settlement-service'
import type { UserDamageDeductionItem } from '@/lib/bookings/return-settlement-utils'

export async function uploadInspectionPhotoAction(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'Authentication required' }
  }

  const file = formData.get('file') as File | null
  const vehicleId = (formData.get('vehicleId') as string | null) || 'onboarding'
  if (!file || file.size === 0) {
    return { success: false, error: 'No image file provided' }
  }
  if (!file.type.startsWith('image/')) {
    return { success: false, error: 'Only image files are supported' }
  }
  if (file.size > 10 * 1024 * 1024) {
    return { success: false, error: 'Image size must be less than 10MB' }
  }

  const fileExt = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '')
  const fileName = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${fileExt}`
  const storagePath = `inspections/${vehicleId}/${fileName}`

  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  const storageClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  const { error: uploadError } = await storageClient.storage
    .from('vehicle-images')
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: true,
    })

  if (uploadError) {
    return { success: false, error: `Photo upload failed: ${uploadError.message}` }
  }

  const {
    data: { publicUrl },
  } = storageClient.storage.from('vehicle-images').getPublicUrl(storagePath)

  schedulePcloudMirror({
    buffer,
    filename: fileName,
    subfolder: `Inspections/${vehicleId}`,
    contentType: file.type,
  })

  return {
    success: true,
    url: publicUrl,
    name: file.name,
    storagePath,
  }
}

export interface VehicleInspectionPayload {
  vehicle_id: string
  booking_id?: string | null
  agreement_id?: string | null
  inspection_type?: string
  inspection_date?: string
  odometer_reading?: number | string | null
  fuel_level_percent?: number | string | null
  overall_condition?: string
  status?: string
  checklist_data?: Record<string, string>
  damage_notes?: string | null
  user_deductions_json?: UserDamageDeductionItem[] | null
  photo_urls?: Array<{ url: string; name?: string }>
  general_notes?: string | null
}

export interface MaintenanceTaskInput {
  vehicle_id: string
  inspection_id?: string | null
  damage_id?: string | null
  booking_id?: string | null
  task_type?: string
  title: string
  description?: string | null
  priority?: string
  scheduled_date?: string
  scheduled_mileage?: number | null
  provider_name?: string | null
}

export interface MaintenanceCompletionInput {
  completed_mileage?: number | null
  labour_cost?: number | string
  parts_cost?: number | string
  other_cost?: number | string
  invoice_reference?: string | null
  notes?: string | null
  next_service_date?: string | null
  next_service_mileage?: number | null
  create_expense?: boolean
  responsible_party?: 'company' | 'owner' | 'customer'
}

const VALID_INSPECTION_TYPES = new Set([
  'pre_handover',
  'return',
  'general',
  'maintenance',
  'damage',
  'pre_onboarding',
  'onboarding',
])
const VALID_INSPECTION_CONDITIONS = new Set([
  'pass',
  'fail',
  'conditional',
  'attention_required',
  'damage_found',
  'maintenance_required',
])
const VALID_INSPECTION_STATUSES = new Set(['draft', 'in_progress', 'completed', 'cancelled'])
const VALID_TASK_TYPES = new Set([
  'routine_service',
  'oil_change',
  'filter_change',
  'tyres',
  'brake_service',
  'battery',
  'air_conditioning',
  'electrical',
  'engine_repair',
  'body_repair',
  'accident_repair',
  'cleaning_detailing',
  'inspection_followup',
  'other',
])
const VALID_TASK_PRIORITIES = new Set(['low', 'normal', 'high', 'critical'])

function cleanAllowedEnum(
  raw: unknown,
  allowed: Set<string>,
  fallback: string,
  fieldLabel: string
): string {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!val) return fallback
  if (!allowed.has(val)) {
    throw new Error(`${fieldLabel}: invalid option "${raw}". Allowed: ${Array.from(allowed).join(', ')}`)
  }
  return val
}

export async function createVehicleInspectionAction(inspectionData: VehicleInspectionPayload) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const resolvedInspectionType = cleanAllowedEnum(
      inspectionData.inspection_type,
      VALID_INSPECTION_TYPES,
      'general',
      'Inspection Type'
    )
    const resolvedCondition = cleanAllowedEnum(
      inspectionData.overall_condition,
      VALID_INSPECTION_CONDITIONS,
      'pass',
      'Overall Condition'
    )
    const resolvedStatus = cleanAllowedEnum(
      inspectionData.status,
      VALID_INSPECTION_STATUSES,
      'completed',
      'Inspection Status'
    )

    // Fetch current vehicle record to check pre-inspection status
    const { data: currentVehicle } = await supabase
      .from('vehicles')
      .select('id, status, current_mileage, registration_number')
      .eq('id', inspectionData.vehicle_id)
      .single()

    const odoVal =
      inspectionData.odometer_reading !== undefined &&
      inspectionData.odometer_reading !== null &&
      inspectionData.odometer_reading !== ''
        ? Number(inspectionData.odometer_reading)
        : null

    const fuelVal =
      inspectionData.fuel_level_percent !== undefined &&
      inspectionData.fuel_level_percent !== null &&
      inspectionData.fuel_level_percent !== ''
        ? Number(inspectionData.fuel_level_percent)
        : null

    const { data: inspection, error } = await supabase
      .from('vehicle_inspections')
      .insert({
        vehicle_id: inspectionData.vehicle_id,
        booking_id: inspectionData.booking_id || null,
        agreement_id: inspectionData.agreement_id || null,
        inspector_id: user?.id || null,
        inspection_type: resolvedInspectionType,
        inspection_date: inspectionData.inspection_date || new Date().toISOString(),
        odometer_reading: odoVal,
        fuel_level_percent: fuelVal,
        overall_condition: resolvedCondition,
        status: resolvedStatus,
        checklist_data: inspectionData.checklist_data || {},
        damage_notes: inspectionData.damage_notes || null,
        user_deductions_json: Array.isArray(inspectionData.user_deductions_json)
          ? inspectionData.user_deductions_json
          : [],
        photo_urls: Array.isArray(inspectionData.photo_urls) ? inspectionData.photo_urls : [],
        general_notes: inspectionData.general_notes || null,
        created_by: user?.id || null,
      })
      .select()
      .single()

    if (error || !inspection) {
      return { success: false, error: `Failed to record inspection: ${error?.message || 'Unknown error'}` }
    }

    // Sync customer return damage / fine / extra mileage / fuel charges to booking & Commercial Invoice
    if (
      inspectionData.booking_id &&
      Array.isArray(inspectionData.user_deductions_json) &&
      inspectionData.user_deductions_json.length > 0
    ) {
      await recordReturnDeductionsAndSyncSettlement(supabase, {
        bookingId: inspectionData.booking_id,
        vehicleId: inspectionData.vehicle_id,
        inspectionId: inspection.id,
        items: inspectionData.user_deductions_json,
        userId: user?.id || null,
      })
      try {
        revalidatePath(`/dashboard/bookings/${inspectionData.booking_id}`)
        revalidatePath('/dashboard/invoices')
      } catch { /* non-fatal */ }
    }

    const assignedInspNum = String(inspection.inspection_number || inspection.id)

    // Update vehicle mileage if odometer_reading is provided & higher
    if (odoVal && inspectionData.vehicle_id) {
      const curMile = Number(currentVehicle?.current_mileage || 0)
      if (odoVal > curMile) {
        await supabase.from('vehicles').update({ current_mileage: odoVal }).eq('id', inspectionData.vehicle_id)
        await supabase.from('vehicle_odometer_logs').insert({
          vehicle_id: inspectionData.vehicle_id,
          odometer: odoVal,
          source_type: 'inspection',
          source_id: inspection.id,
          notes: `Recorded via ${inspectionData.inspection_type || 'general'} inspection (${assignedInspNum})`,
          recorded_by: user?.id || null,
        })
      }
    }

    // STATUS TRANSITION LOGIC FOR PENDING / RE-INSPECTED ONBOARDING VEHICLES
    const preStatus = currentVehicle?.status
    const overallCond = inspectionData.overall_condition || 'pass'
    if (preStatus === 'pending_inspection' || preStatus === 'inspection_failed') {
      if (overallCond === 'pass') {
        await supabase.from('vehicles').update({ status: 'pending_management_approval' }).eq('id', inspectionData.vehicle_id)
      } else if (['fail', 'damage_found', 'maintenance_required'].includes(overallCond)) {
        await supabase.from('vehicles').update({ status: 'inspection_failed' }).eq('id', inspectionData.vehicle_id)
      }
    } else if (['damage_found', 'maintenance_required'].includes(overallCond)) {
      await supabase.from('vehicles').update({ status: 'maintenance' }).eq('id', inspectionData.vehicle_id)
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'INSPECTION_COMPLETED',
      p_entity_type: 'vehicle',
      p_entity_id: inspectionData.vehicle_id,
      p_description: `Completed ${inspectionData.inspection_type} inspection (${assignedInspNum}): Condition ${inspectionData.overall_condition}`,
      p_metadata: { inspection_id: inspection.id, inspection_number: assignedInspNum, overall_condition: inspectionData.overall_condition },
    })

    try {
      revalidatePath('/dashboard/fleet')
      revalidatePath('/dashboard/vehicles')
      revalidatePath('/dashboard/maintenance/inspections')
      revalidatePath('/dashboard/maintenance')
      revalidatePath('/dashboard/analytics')
      revalidatePath(`/dashboard/vehicles/${inspectionData.vehicle_id}`)
    } catch { /* non-fatal */ }
    return { success: true, inspection_id: inspection.id }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to record inspection.' }
  }
}

export async function updateVehicleInspectionAction(inspectionId: string, inspectionData: VehicleInspectionPayload) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { data: existing, error: fetchErr } = await supabase
      .from('vehicle_inspections')
      .select('id, inspection_number, vehicle_id')
      .eq('id', inspectionId)
      .single()

    if (fetchErr || !existing) {
      return { success: false, error: 'Inspection record not found.' }
    }

    const odoVal =
      inspectionData.odometer_reading !== undefined &&
      inspectionData.odometer_reading !== null &&
      inspectionData.odometer_reading !== ''
        ? Number(inspectionData.odometer_reading)
        : null

    const fuelVal =
      inspectionData.fuel_level_percent !== undefined &&
      inspectionData.fuel_level_percent !== null &&
      inspectionData.fuel_level_percent !== ''
        ? Number(inspectionData.fuel_level_percent)
        : null

    const resolvedInspectionType = cleanAllowedEnum(
      inspectionData.inspection_type,
      VALID_INSPECTION_TYPES,
      'general',
      'Inspection Type'
    )
    const resolvedCondition = cleanAllowedEnum(
      inspectionData.overall_condition,
      VALID_INSPECTION_CONDITIONS,
      'pass',
      'Overall Condition'
    )
    const resolvedStatus = cleanAllowedEnum(
      inspectionData.status,
      VALID_INSPECTION_STATUSES,
      'completed',
      'Inspection Status'
    )

    const targetVehicleId = inspectionData.vehicle_id || existing.vehicle_id

    const { error } = await supabase
      .from('vehicle_inspections')
      .update({
        vehicle_id: targetVehicleId,
        booking_id: inspectionData.booking_id || null,
        agreement_id: inspectionData.agreement_id || null,
        inspection_type: resolvedInspectionType,
        odometer_reading: odoVal,
        fuel_level_percent: fuelVal,
        overall_condition: resolvedCondition,
        status: resolvedStatus,
        checklist_data: inspectionData.checklist_data || {},
        damage_notes: inspectionData.damage_notes || null,
        user_deductions_json: Array.isArray(inspectionData.user_deductions_json)
          ? inspectionData.user_deductions_json
          : [],
        photo_urls: Array.isArray(inspectionData.photo_urls) ? inspectionData.photo_urls : [],
        general_notes: inspectionData.general_notes || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', inspectionId)

    if (error) {
      return { success: false, error: `Failed to update inspection: ${error.message}` }
    }

    if (odoVal && targetVehicleId) {
      const { data: veh } = await supabase
        .from('vehicles')
        .select('current_mileage')
        .eq('id', targetVehicleId)
        .maybeSingle()
      if (odoVal > Number(veh?.current_mileage || 0)) {
        await supabase.from('vehicles').update({ current_mileage: odoVal }).eq('id', targetVehicleId)
        await supabase.from('vehicle_odometer_logs').insert({
          vehicle_id: targetVehicleId,
          odometer: odoVal,
          source_type: 'inspection',
          source_id: inspectionId,
          notes: `Updated via inspection ${existing.inspection_number}`,
          recorded_by: user?.id || null,
        })
      }
    }

    try {
      revalidatePath('/dashboard/maintenance/inspections')
      revalidatePath('/dashboard/maintenance')
      revalidatePath('/dashboard/fleet')
      revalidatePath('/dashboard/analytics')
      revalidatePath(`/dashboard/vehicles/${targetVehicleId}`)
    } catch { /* non-fatal */ }
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update inspection.' }
  }
}

export async function deleteVehicleInspectionAction(inspectionId: string) {
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('vehicle_inspections').delete().eq('id', inspectionId)
    if (error) {
      return { success: false, error: `Failed to delete inspection: ${error.message}` }
    }
    try {
      revalidatePath('/dashboard/maintenance/inspections')
      revalidatePath('/dashboard/maintenance')
      revalidatePath('/dashboard/analytics')
    } catch { /* non-fatal */ }
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to delete inspection.' }
  }
}

export async function reconcilePendingOnboardingVehiclesAction() {
  const supabase = await createClient()

  // Find all vehicles in pending_inspection or inspection_failed
  const { data: pendingVehicles } = await supabase
    .from('vehicles')
    .select('id, registration_number, status')
    .in('status', ['pending_inspection', 'inspection_failed'])
    .eq('is_archived', false)

  if (!pendingVehicles || pendingVehicles.length === 0) return { reconciledCount: 0 }

  let reconciledCount = 0

  for (const v of pendingVehicles) {
    const { data: latestInsp } = await supabase
      .from('vehicle_inspections')
      .select('id, overall_condition')
      .eq('vehicle_id', v.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (latestInsp) {
      if (latestInsp.overall_condition === 'pass') {
        await supabase
          .from('vehicles')
          .update({ status: 'pending_management_approval' })
          .eq('id', v.id)
        reconciledCount++
      } else if (['fail', 'damage_found', 'maintenance_required'].includes(latestInsp.overall_condition)) {
        await supabase
          .from('vehicles')
          .update({ status: 'inspection_failed' })
          .eq('id', v.id)
      }
    }
  }

  if (reconciledCount > 0) {
    revalidatePath('/dashboard/fleet')
    revalidatePath('/dashboard/vehicles')
    revalidatePath('/dashboard/maintenance/inspections')
    revalidatePath('/dashboard/maintenance')
  }

  return { reconciledCount }
}

export async function createMaintenanceTaskAction(taskData: MaintenanceTaskInput) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    if (!taskData.vehicle_id || !taskData.title?.trim()) {
      return { success: false, error: 'Vehicle and maintenance task title are required.' }
    }

    const resolvedTaskType = (taskData.task_type || '').trim().toLowerCase() || 'routine_service'
    if (!VALID_TASK_TYPES.has(resolvedTaskType)) {
      return { success: false, error: `Task Type: invalid option "${taskData.task_type}".` }
    }
    const resolvedPriority = (taskData.priority || '').trim().toLowerCase() || 'normal'
    if (!VALID_TASK_PRIORITIES.has(resolvedPriority)) {
      return { success: false, error: `Priority: expected low, normal, high, or critical.` }
    }

    const { data: task, error } = await supabase
      .from('maintenance_tasks')
      .insert({
        vehicle_id: taskData.vehicle_id,
        inspection_id: taskData.inspection_id || null,
        damage_id: taskData.damage_id || null,
        booking_id: taskData.booking_id || null,
        task_type: resolvedTaskType,
        title: taskData.title.trim(),
        description: taskData.description?.trim() || null,
        priority: resolvedPriority,
        status: 'scheduled',
        scheduled_date: taskData.scheduled_date || new Date().toISOString().slice(0, 10),
        scheduled_mileage: taskData.scheduled_mileage || null,
        provider_name: taskData.provider_name?.trim() || null,
        created_by: user.id,
      })
      .select()
      .single()

    if (error || !task) {
      return {
        success: false,
        error: `Failed to schedule maintenance task: ${error?.message || 'Unknown error'}`,
      }
    }

    const assignedTaskNum = String(task.task_number || task.id)
    await supabase.from('vehicles').update({ status: 'maintenance' }).eq('id', taskData.vehicle_id)

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'MAINTENANCE_SCHEDULED',
      p_entity_type: 'vehicle',
      p_entity_id: taskData.vehicle_id,
      p_description: `Scheduled maintenance task ${assignedTaskNum}: ${task.title}`,
      p_metadata: { task_id: task.id, task_number: assignedTaskNum },
    })

    revalidatePath('/dashboard/maintenance')
    revalidatePath(`/dashboard/vehicles/${taskData.vehicle_id}`)
    return { success: true, task_id: task.id }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to schedule maintenance task.',
    }
  }
}

export async function completeMaintenanceTaskAction(taskId: string, completionData: MaintenanceCompletionInput) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { data: task, error: fetchErr } = await supabase
      .from('maintenance_tasks')
      .select('*, vehicle:vehicles(id)')
      .eq('id', taskId)
      .single()

    if (fetchErr || !task) {
      return { success: false, error: 'Maintenance task not found.' }
    }

    const labour = Number(completionData.labour_cost || 0)
    const parts = Number(completionData.parts_cost || 0)
    const other = Number(completionData.other_cost || 0)
    const totalCost = labour + parts + other

    const { error: updErr } = await supabase
      .from('maintenance_tasks')
      .update({
        status: 'completed',
        completion_date: new Date().toISOString().slice(0, 10),
        completed_mileage: completionData.completed_mileage || null,
        labour_cost: labour,
        parts_cost: parts,
        other_cost: other,
        total_cost: totalCost,
        invoice_reference: completionData.invoice_reference || null,
        notes: completionData.notes || null,
        next_service_date: completionData.next_service_date || null,
        next_service_mileage: completionData.next_service_mileage || null,
      })
      .eq('id', taskId)

    if (updErr) {
      return { success: false, error: `Failed to complete task: ${updErr.message}` }
    }

    if (completionData.completed_mileage) {
      await supabase.from('vehicles').update({ current_mileage: completionData.completed_mileage }).eq('id', task.vehicle_id)
    }

    const { data: activeTasks } = await supabase
      .from('maintenance_tasks')
      .select('id')
      .eq('vehicle_id', task.vehicle_id)
      .in('status', ['scheduled', 'in_progress'])
      .neq('id', taskId)

    if (!activeTasks || activeTasks.length === 0) {
      await supabase.from('vehicles').update({ status: 'available' }).eq('id', task.vehicle_id)
    }

    if (completionData.create_expense && totalCost > 0) {
      const todayStr = new Date().toISOString().slice(0, 10)
      const { data: expense } = await supabase
        .from('expenses')
        .insert({
          expense_date: todayStr,
          billing_month: todayStr.slice(0, 7),
          category: 'maintenance',
          responsible_party: completionData.responsible_party || 'company',
          description: `Maintenance repair: ${task.title} (${task.task_number})`,
          amount: totalCost,
          payment_method: 'cash',
          supplier_name: task.provider_name || 'Service Garage',
          reference_number: completionData.invoice_reference || null,
          vehicle_id: task.vehicle_id,
          status: 'approved',
          created_by: user.id,
        })
        .select()
        .single()

      if (expense) {
        await supabase.from('maintenance_tasks').update({ expense_id: expense.id }).eq('id', taskId)
      }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'MAINTENANCE_COMPLETED',
      p_entity_type: 'vehicle',
      p_entity_id: task.vehicle_id,
      p_description: `Completed maintenance task ${task.task_number}: ${task.title} (LKR ${totalCost.toLocaleString()})`,
      p_metadata: { task_id: taskId, total_cost: totalCost },
    })

    revalidatePath('/dashboard/maintenance')
    revalidatePath('/dashboard/expenses')
    revalidatePath(`/dashboard/vehicles/${task.vehicle_id}`)
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to complete maintenance task.',
    }
  }
}

export interface OnboardingInspectionInput {
  registration_number: string
  vehicle_name: string
  brand?: string
  model?: string
  manufacture_year?: number
  category_id: string
  transmission?: 'automatic' | 'manual' | 'semi_automatic'
  fuel_type?: 'petrol' | 'diesel' | 'hybrid' | 'electric' | 'plug_in_hybrid'
  daily_rate?: number
  colour?: string
  owner_contact_name?: string
  owner_contact_phone?: string
  agreed_payout_rate?: number
  insurance_expiry?: string
  revenue_license_expiry?: string

  inspection_type?: string
  odometer_reading?: number
  fuel_level_percent?: number
  overall_condition: 'pass' | 'fail' | 'conditional' | 'attention_required' | 'damage_found' | 'maintenance_required'
  general_notes?: string
  damage_notes?: string
  checklist_data?: Record<string, string>
  photo_urls?: Array<{ url: string; name?: string }>
}

export async function recordVehicleOnboardingInspectionAction(onboardingData: OnboardingInspectionInput) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const regNorm = onboardingData.registration_number.toUpperCase().trim()

    // 1. Check for Duplicate Registration Number
    const { data: existing } = await supabase
      .from('vehicles')
      .select('id')
      .ilike('registration_number', regNorm)
      .maybeSingle()

    if (existing) {
      return { success: false, error: `A vehicle with registration number "${regNorm}" already exists.` }
    }

  // 2. Owner Auto-Sync Pipeline into vehicle_owners table
  let linkedOwnerId: string | null = null
  const ownerName = onboardingData.owner_contact_name?.trim()
  const ownerPhone = onboardingData.owner_contact_phone?.trim()

  if (ownerName || ownerPhone) {
    const normPhone = ownerPhone ? ownerPhone.replace(/[^\d+]/g, '') : ''

    // Query vehicle_owners by phone or name
    let existingOwner: { id: string } | null = null
    if (normPhone) {
      const { data: byPhone } = await supabase
        .from('vehicle_owners')
        .select('id')
        .or(`mobile.ilike.%${normPhone}%,whatsapp.ilike.%${normPhone}%`)
        .maybeSingle()
      existingOwner = byPhone
    }

    if (!existingOwner && ownerName) {
      const { data: byName } = await supabase
        .from('vehicle_owners')
        .select('id')
        .ilike('full_name', ownerName)
        .maybeSingle()
      existingOwner = byName
    }

    if (existingOwner) {
      linkedOwnerId = existingOwner.id
    } else {
      // Create new vehicle owner entry (DB DEFAULT assigns sequential OWN-000001)
      const { data: newOwner } = await supabase
        .from('vehicle_owners')
        .insert({
          full_name: ownerName || 'Partner Owner',
          mobile: ownerPhone || null,
          whatsapp: ownerPhone || null,
          owner_type: 'individual',
          is_active: true,
          notes: 'Auto-enrolled during vehicle onboarding pipeline',
          created_by: user?.id || null,
        })
        .select('id')
        .single()

      if (newOwner) {
        linkedOwnerId = newOwner.id
      }
    }
  }

  // 3. Insert new vehicle record with status 'pending_inspection' (DB DEFAULT assigns VEH-000001)
  const brandName = onboardingData.brand?.trim() || onboardingData.vehicle_name.split(' ')[0] || 'Unknown'
  const modelName = onboardingData.model?.trim() || onboardingData.vehicle_name.split(' ').slice(1).join(' ') || 'Standard'

  const { data: newVehicle, error: vError } = await supabase
    .from('vehicles')
    .insert({
      registration_number: regNorm,
      vehicle_name: onboardingData.vehicle_name.trim(),
      brand: brandName,
      model: modelName,
      manufacture_year: onboardingData.manufacture_year || new Date().getFullYear(),
      category_id: onboardingData.category_id,
      transmission: onboardingData.transmission || 'automatic',
      fuel_type: onboardingData.fuel_type || 'petrol',
      current_mileage: onboardingData.odometer_reading || 0,
      daily_rate: onboardingData.daily_rate || 10000,
      colour: onboardingData.colour?.trim() || null,
      vehicle_owner_id: linkedOwnerId,
      owner_contact_name: ownerName || null,
      owner_contact_phone: ownerPhone || null,
      agreed_payout_rate: onboardingData.agreed_payout_rate || null,
      insurance_expiry: onboardingData.insurance_expiry || null,
      revenue_license_expiry: onboardingData.revenue_license_expiry || null,
      holding_type: 'owner_held',
      owner_agreement_status: 'pending_dispatch',
      status: 'pending_inspection',
      is_archived: false,
      created_by: user?.id || null,
      updated_by: user?.id || null,
    })
    .select()
    .single()

    if (vError || !newVehicle) {
      return { success: false, error: `Failed to create onboarding vehicle record: ${vError?.message || 'Unknown error'}` }
    }

  // 4. Register Reminders for Insurance & Revenue License Expiry
  const todayStr = new Date().toISOString().slice(0, 10)
  const vCode = String(newVehicle.vehicle_code || newVehicle.id)

  if (onboardingData.insurance_expiry) {
    const isOverdue = onboardingData.insurance_expiry < todayStr
    await supabase.from('reminders').upsert(
      {
        reminder_number: `REM-INS-${vCode}`,
        reminder_type: 'vehicle_insurance_expiry',
        entity_type: 'vehicle',
        entity_id: newVehicle.id,
        title: `Insurance Expiry: ${regNorm}`,
        message: `Insurance for ${newVehicle.vehicle_name} (${regNorm}) expires on ${onboardingData.insurance_expiry}.`,
        priority: isOverdue ? 'critical' : 'high',
        due_at: `${onboardingData.insurance_expiry}T00:00:00.000Z`,
        status: isOverdue ? 'overdue' : 'pending',
        source: 'system',
        dedupe_key: `vehicle_insurance_expiry:${newVehicle.id}`,
      },
      { onConflict: 'dedupe_key' }
    )
  }

  if (onboardingData.revenue_license_expiry) {
    const isOverdue = onboardingData.revenue_license_expiry < todayStr
    await supabase.from('reminders').upsert(
      {
        reminder_number: `REM-LIC-${vCode}`,
        reminder_type: 'vehicle_revenue_license_expiry',
        entity_type: 'vehicle',
        entity_id: newVehicle.id,
        title: `Revenue License Expiry: ${regNorm}`,
        message: `Revenue license for ${newVehicle.vehicle_name} (${regNorm}) expires on ${onboardingData.revenue_license_expiry}.`,
        priority: isOverdue ? 'critical' : 'high',
        due_at: `${onboardingData.revenue_license_expiry}T00:00:00.000Z`,
        status: isOverdue ? 'overdue' : 'pending',
        source: 'system',
        dedupe_key: `vehicle_license_expiry:${newVehicle.id}`,
      },
      { onConflict: 'dedupe_key' }
    )
  }

  // 3. Record inspection entry in vehicle_inspections (DB DEFAULT assigns INS-YYYY-NNNNNN)
  const { data: inspection, error: inspErr } = await supabase
    .from('vehicle_inspections')
    .insert({
      vehicle_id: newVehicle.id,
      inspector_id: user?.id || null,
      inspection_type: onboardingData.inspection_type || 'pre_onboarding',
      inspection_date: new Date().toISOString(),
      odometer_reading: onboardingData.odometer_reading || null,
      fuel_level_percent: onboardingData.fuel_level_percent || null,
      overall_condition: onboardingData.overall_condition,
      status: 'completed',
      checklist_data: onboardingData.checklist_data || {},
      damage_notes: onboardingData.damage_notes || null,
      photo_urls: Array.isArray(onboardingData.photo_urls) ? onboardingData.photo_urls : [],
      general_notes: onboardingData.general_notes || 'Pre-Fleet Onboarding Audit',
      created_by: user?.id || null,
    })
    .select()
    .single()

    if (inspErr || !inspection) {
      return { success: false, error: `Failed to record onboarding inspection: ${inspErr?.message || 'Unknown error'}` }
    }

  // 4. Update vehicle status based on inspection overall result:
  // Technical Inspection PASS -> Vehicle enters 'pending_management_approval'
  // Technical Inspection FAIL -> Vehicle enters 'inspection_failed'
  let finalStatus: string = 'pending_inspection'
  if (onboardingData.overall_condition === 'pass') {
    finalStatus = 'pending_management_approval'
  } else if (['fail', 'damage_found', 'maintenance_required'].includes(onboardingData.overall_condition)) {
    finalStatus = 'inspection_failed'
  } else {
    finalStatus = 'pending_management_approval'
  }

  await supabase
    .from('vehicles')
    .update({ status: finalStatus, current_mileage: onboardingData.odometer_reading || 0 })
    .eq('id', newVehicle.id)

  const assignedOnboardInspNum = String(inspection.inspection_number || inspection.id)

  if (onboardingData.odometer_reading && onboardingData.odometer_reading > 0) {
    await supabase.from('vehicle_odometer_logs').insert({
      vehicle_id: newVehicle.id,
      odometer: onboardingData.odometer_reading,
      source_type: 'onboarding_inspection',
      source_id: inspection.id,
      notes: `Onboarding inspection (${assignedOnboardInspNum})`,
      recorded_by: user?.id || null,
    })
  }

  // 5. Audit Logging
  await supabase.rpc('log_audit_action_internal', {
    p_action: 'ONBOARDING_INSPECTION_COMPLETED',
    p_entity_type: 'vehicle',
    p_entity_id: newVehicle.id,
    p_description: `Onboarding inspection (${assignedOnboardInspNum}) completed for ${newVehicle.registration_number}: Result=${onboardingData.overall_condition.toUpperCase()}, Status=${finalStatus}`,
    p_metadata: { inspection_id: inspection.id, inspection_number: assignedOnboardInspNum, status: finalStatus },
  })

    try {
      revalidatePath('/dashboard/fleet')
      revalidatePath('/dashboard/vehicles')
      revalidatePath('/dashboard/maintenance/inspections')
      revalidatePath('/dashboard/maintenance')
    } catch { /* non-fatal */ }

    return { success: true, vehicle_id: newVehicle.id, inspection_id: inspection.id, status: finalStatus }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record onboarding inspection.',
    }
  }
}

export interface ManagementDecisionInput {
  vehicleId: string
  decision: 'fleet_partner_on_call' | 'in_house_fleet' | 'standby_pool' | 'rejected'
  agreedPayoutRate?: number
  holdingType?: 'in_house' | 'owner_held'
  managementNotes?: string
}

export async function resolveOnboardingManagementDecisionAction(input: ManagementDecisionInput) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { vehicleId, decision, agreedPayoutRate, holdingType, managementNotes } = input

    const { data: vehicle, error: vErr } = await supabase
      .from('vehicles')
      .select('id, registration_number, vehicle_name, vehicle_owner_id, owner_contact_name, owner_contact_phone')
      .eq('id', vehicleId)
      .single()

    if (vErr || !vehicle) {
      return { success: false, error: `Vehicle not found: ${vErr?.message || 'Invalid vehicle ID'}` }
    }

  let finalStatus = 'pending_management_approval'
  let finalHoldingType = holdingType || 'owner_held'
  let agreementStatus = 'pending_dispatch'

  if (decision === 'fleet_partner_on_call') {
    finalStatus = 'available_on_call'
    finalHoldingType = 'owner_held'
    agreementStatus = 'pending_dispatch'
  } else if (decision === 'in_house_fleet') {
    finalStatus = 'available'
    finalHoldingType = 'in_house'
    agreementStatus = 'exempt'
  } else if (decision === 'standby_pool') {
    finalStatus = 'standby_pool'
    finalHoldingType = 'owner_held'
    agreementStatus = 'pending_dispatch'
  } else if (decision === 'rejected') {
    finalStatus = 'rejected'
    agreementStatus = 'exempt'
  }

  // Auto-sync owner to vehicle_owners table if vehicle_owner_id is missing
  let linkedOwnerId = vehicle.vehicle_owner_id
  const ownerName = vehicle.owner_contact_name?.trim()
  const ownerPhone = vehicle.owner_contact_phone?.trim()

  if (!linkedOwnerId && (ownerName || ownerPhone)) {
    const normPhone = ownerPhone ? ownerPhone.replace(/[^\d+]/g, '') : ''

    if (normPhone) {
      const { data: byPhone } = await supabase
        .from('vehicle_owners')
        .select('id')
        .or(`mobile.ilike.%${normPhone}%,whatsapp.ilike.%${normPhone}%`)
        .maybeSingle()
      if (byPhone) linkedOwnerId = byPhone.id
    }

    if (!linkedOwnerId && ownerName) {
      const { data: byName } = await supabase
        .from('vehicle_owners')
        .select('id')
        .ilike('full_name', ownerName)
        .maybeSingle()
      if (byName) linkedOwnerId = byName.id
    }

    if (!linkedOwnerId) {
      const { data: newOwner } = await supabase
        .from('vehicle_owners')
        .insert({
          full_name: ownerName || 'Partner Owner',
          mobile: ownerPhone || null,
          whatsapp: ownerPhone || null,
          owner_type: 'individual',
          is_active: true,
          notes: 'Auto-created via Management Approval',
          created_by: user?.id || null,
        })
        .select('id')
        .single()

      if (newOwner) linkedOwnerId = newOwner.id
    }
  }

  const updatePayload: Record<string, unknown> = {
    status: finalStatus,
    holding_type: finalHoldingType,
    owner_agreement_status: agreementStatus,
    management_decision: decision,
    management_notes: managementNotes?.trim() || null,
    management_reviewed_at: new Date().toISOString(),
    updated_by: user?.id || null,
  }

  if (linkedOwnerId) {
    updatePayload.vehicle_owner_id = linkedOwnerId
  }

  if (typeof agreedPayoutRate === 'number' && agreedPayoutRate >= 0) {
    updatePayload.agreed_payout_rate = agreedPayoutRate
  }

  const { error: updateErr } = await supabase
    .from('vehicles')
    .update(updatePayload)
    .eq('id', vehicleId)

    if (updateErr) {
      return { success: false, error: `Failed to update vehicle management decision: ${updateErr.message}` }
    }

    // Audit Log
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'MANAGEMENT_ONBOARDING_DECISION',
      p_entity_type: 'vehicle',
      p_entity_id: vehicleId,
      p_description: `Management decision [${decision.toUpperCase()}] for ${vehicle.registration_number}: Status=${finalStatus}, Holding=${finalHoldingType}, Agreed Rate=LKR ${agreedPayoutRate || 0}`,
      p_metadata: { decision, status: finalStatus, holding_type: finalHoldingType },
    })

    try {
      revalidatePath('/dashboard/fleet')
      revalidatePath('/dashboard/vehicles')
      revalidatePath('/dashboard/fleet/owners')
      revalidatePath('/dashboard/maintenance/inspections')
      revalidatePath('/dashboard/maintenance')
    } catch { /* non-fatal */ }

    return { success: true, status: finalStatus }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update management decision.',
    }
  }
}

export async function reconcileMissingVehicleOwnersAction() {
  const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : await createClient()

  const { data: unlinkedVehicles, error: fetchErr } = await supabase
    .from('vehicles')
    .select('id, owner_contact_name, owner_contact_phone, vehicle_name, registration_number')
    .is('vehicle_owner_id', null)
    .eq('is_archived', false)
    .not('owner_contact_name', 'is', null)

  if (fetchErr || !unlinkedVehicles || unlinkedVehicles.length === 0) {
    return { success: true, reconciledCount: 0 }
  }

  let reconciledCount = 0

  for (const v of unlinkedVehicles) {
    const ownerName = v.owner_contact_name?.trim()
    const ownerPhone = v.owner_contact_phone?.trim()

    if (!ownerName || ownerName === '') continue

    let linkedOwnerId: string | null = null
    const normPhone = ownerPhone ? ownerPhone.replace(/[^\d+]/g, '') : ''

    if (normPhone) {
      const { data: byPhone } = await supabase
        .from('vehicle_owners')
        .select('id')
        .or(`mobile.ilike.%${normPhone}%,whatsapp.ilike.%${normPhone}%`)
        .maybeSingle()
      if (byPhone) linkedOwnerId = byPhone.id
    }

    if (!linkedOwnerId && ownerName) {
      const { data: byName } = await supabase
        .from('vehicle_owners')
        .select('id')
        .ilike('full_name', ownerName)
        .maybeSingle()
      if (byName) linkedOwnerId = byName.id
    }

    if (!linkedOwnerId) {
      const { data: newOwner } = await supabase
        .from('vehicle_owners')
        .insert({
          full_name: ownerName,
          mobile: ownerPhone || null,
          whatsapp: ownerPhone || null,
          owner_type: 'individual',
          is_active: true,
          notes: 'Auto-reconciled legacy owner record',
          created_by: null,
        })
        .select('id')
        .single()

      if (newOwner) {
        linkedOwnerId = newOwner.id
      }
    }

    if (linkedOwnerId) {
      await supabase
        .from('vehicles')
        .update({ vehicle_owner_id: linkedOwnerId })
        .eq('id', v.id)
      reconciledCount++
    }
  }

  if (reconciledCount > 0) {
    revalidatePath('/dashboard/fleet/owners')
    revalidatePath('/dashboard/vehicles')
    revalidatePath('/dashboard/fleet')
  }

  return { success: true, reconciledCount }
}
