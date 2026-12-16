'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { driverSchema, formatZodIssueError } from '@/lib/validations/master-data'
import { getErrorMessage } from '@/lib/validations/zod-helpers'
import { schedulePcloudMirror } from '@/lib/storage/pcloud-sync'
import { executeLockedEntityUpdate } from '@/lib/audit/edit-lock-server'
import { z } from 'zod'

type DriverInput = z.infer<typeof driverSchema> & {
  changeReason?: string | null
  change_reason?: string | null
}

export async function createDriver(values: DriverInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const parsed = driverSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const payload = {
      ...parsed.data,
      date_of_birth: values.date_of_birth?.trim() || null,
      date_joined: values.date_joined?.trim() || null,
      license_expiry: values.license_expiry?.trim() || null,
      police_clearance_expiry: values.police_clearance_expiry?.trim() || null,
      medical_expiry: values.medical_expiry?.trim() || null,
      whatsapp: values.whatsapp?.trim() || null,
      email: values.email?.trim() || null,
      address: values.address?.trim() || null,
      emergency_contact_name: values.emergency_contact_name?.trim() || null,
      emergency_contact_phone: values.emergency_contact_phone?.trim() || null,
      notes: values.notes?.trim() || null,
      created_by: user.id,
      updated_by: user.id,
    }

    const { data: newDriver, error: insertError } = await supabase
      .from('drivers')
      .insert(payload)
      .select()
      .single()

    if (insertError || !newDriver) {
      const msg = insertError?.message.toLowerCase() || ''
      if (msg.includes('nic')) return { success: false, error: 'A driver with this NIC already exists.' }
      if (msg.includes('license_number')) return { success: false, error: 'A driver with this Driving License Number already exists.' }
      return { success: false, error: insertError?.message || 'Failed to create driver record.' }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CREATE_DRIVER',
      p_entity_type: 'driver',
      p_entity_id: newDriver.id,
      p_description: `Created driver ${newDriver.driver_code} (${newDriver.full_name})`,
    })

    revalidatePath('/dashboard/drivers')
    revalidatePath('/dashboard')
    return { success: true, driverId: newDriver.id }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to create driver.') }
  }
}

export async function updateDriver(id: string, values: DriverInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const parsed = driverSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const payload = {
      ...parsed.data,
      date_of_birth: values.date_of_birth?.trim() || null,
      date_joined: values.date_joined?.trim() || null,
      license_expiry: values.license_expiry?.trim() || null,
      police_clearance_expiry: values.police_clearance_expiry?.trim() || null,
      medical_expiry: values.medical_expiry?.trim() || null,
      whatsapp: values.whatsapp?.trim() || null,
      email: values.email?.trim() || null,
      address: values.address?.trim() || null,
      emergency_contact_name: values.emergency_contact_name?.trim() || null,
      emergency_contact_phone: values.emergency_contact_phone?.trim() || null,
      notes: values.notes?.trim() || null,
      updated_by: user.id,
    }

    const { data: existingDriver } = await supabase
      .from('drivers')
      .select('driver_code, full_name')
      .eq('id', id)
      .maybeSingle()

    const driverLabel = existingDriver
      ? `${existingDriver.driver_code || ''} (${parsed.data.full_name || existingDriver.full_name})`.trim()
      : parsed.data.full_name

    const lockRes = await executeLockedEntityUpdate({
      supabase,
      user,
      entityType: 'driver',
      entityId: id,
      entityLabel: driverLabel,
      referenceCode: existingDriver?.driver_code || null,
      candidatePayload: payload,
      changeReason: values.changeReason ?? values.change_reason ?? null,
      auditUpdateAction: 'UPDATE_DRIVER',
      auditEntityType: 'driver',
      descriptionPrefix: 'Updated driver',
    })

    if (!lockRes.success) {
      const msg = (lockRes.error || '').toLowerCase()
      let friendlyError = lockRes.error || 'Failed to update driver.'
      if (msg.includes('nic')) friendlyError = 'A driver with this NIC already exists.'
      else if (msg.includes('license_number')) friendlyError = 'A driver with this Driving License Number already exists.'
      return {
        success: false,
        error: friendlyError,
        requiresReason: Boolean(lockRes.requiresReason),
        modifiedFields: lockRes.modifiedFields || [],
        modifiedFieldLabels: lockRes.modifiedFieldLabels || [],
      }
    }

    revalidatePath('/dashboard/drivers')
    revalidatePath(`/dashboard/drivers/${id}`)
    revalidatePath('/dashboard/audit-logs')
    return {
      success: true,
      pendingApproval: Boolean(lockRes.pendingApproval),
      approvalRequestId: lockRes.approvalRequestId || null,
      appliedEmptyFields: lockRes.appliedEmptyFields || [],
      modifiedFields: lockRes.modifiedFields || [],
      staffEditCount: lockRes.staffEditCount,
      message: lockRes.message,
    }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update driver.') }
  }
}

export async function archiveDriver(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('drivers')
      .update({ is_archived: true, archived_at: new Date().toISOString(), updated_by: user.id })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'ARCHIVE_DRIVER',
      p_entity_type: 'driver',
      p_entity_id: id,
      p_description: 'Archived driver record',
    })

    revalidatePath('/dashboard/drivers')
    revalidatePath('/dashboard/drivers/archived')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to archive driver.') }
  }
}

export async function restoreDriver(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('drivers')
      .update({ is_archived: false, archived_at: null, updated_by: user.id })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'RESTORE_DRIVER',
      p_entity_type: 'driver',
      p_entity_id: id,
      p_description: 'Restored driver from archive',
    })

    revalidatePath('/dashboard/drivers')
    revalidatePath('/dashboard/drivers/archived')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to restore driver.') }
  }
}

// Driver Document Upload to Private driver-documents Bucket
export async function uploadDriverDocument(formData: FormData) {
  try {
    const driverId = formData.get('driver_id') as string
    const documentType = formData.get('document_type') as string
    const expiryDate = (formData.get('expiry_date') as string)?.trim() || null

    const file = formData.get('file') as File

    if (!driverId || !documentType || !file) {
      return { success: false, error: 'Driver ID, Document Type, and File are required.' }
    }

    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    if (!allowedMime.includes(file.type)) {
      return { success: false, error: 'Allowed formats: JPG, PNG, WEBP, and PDF.' }
    }
    if (file.size > 10 * 1024 * 1024) {
      return { success: false, error: 'File size exceeds 10MB limit.' }
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const fileExt = file.name.split('.').pop() || 'pdf'
    const fileName = `${documentType}_${Date.now()}.${fileExt}`
    const storagePath = `driver-documents/${driverId}/${fileName}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const adminSupabase = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    const { error: uploadError } = await adminSupabase.storage
      .from('driver-documents')
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      })

    if (uploadError) {
      return { success: false, error: `Storage upload failed: ${uploadError.message}` }
    }

    const { data: signedData } = await adminSupabase.storage
      .from('driver-documents')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365)

    const { error: dbError } = await supabase.from('driver_documents').insert({
      driver_id: driverId,
      document_type: documentType,
      storage_path: storagePath,
      public_url: signedData?.signedUrl || null,
      file_name: file.name,
      expiry_date: expiryDate,
      uploaded_by: user.id,
    })

    if (dbError) {
      await adminSupabase.storage.from('driver-documents').remove([storagePath])
      return { success: false, error: `Database insert failed: ${dbError.message}` }
    }

    schedulePcloudMirror({
      buffer,
      filename: fileName,
      subfolder: `Documents/Drivers/${driverId}`,
      contentType: file.type,
    })

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'UPLOAD_DRIVER_DOCUMENT',
      p_entity_type: 'driver_document',
      p_entity_id: driverId,
      p_description: `Uploaded ${documentType} document for driver`,
    })

    revalidatePath(`/dashboard/drivers/${driverId}`)
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Document upload failed.') }
  }
}

export async function deleteDriverDocument(documentId: string, driverId: string, storagePath: string) {
  try {
    const supabase = await createClient()
    const adminSupabase = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    if (storagePath) {
      await adminSupabase.storage.from('driver-documents').remove([storagePath])
    }

    const { error } = await supabase.from('driver_documents').delete().eq('id', documentId)
    if (error) return { success: false, error: error.message }

    revalidatePath(`/dashboard/drivers/${driverId}`)
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to delete driver document.') }
  }
}
