'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const VALID_ROLES = [
  'owner',
  'manager',
  'booking_staff',
  'operations_staff',
  'marketing_staff',
  'finance_staff',
  'viewer',
] as const

const createStaffSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  role: z.enum(VALID_ROLES, 'Invalid role selected'),
  phone: z.string().optional(),
  designation: z.string().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export async function createStaffUser(values: {
  fullName: string
  email: string
  role: string
  phone?: string
  designation?: string
  password: string
}) {
  const supabase = await createClient()

  const {
    data: { user: caller },
  } = await supabase.auth.getUser()

  if (!caller) return { success: false, error: 'Not authenticated.' }

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', caller.id)
    .single()

  if (!callerProfile || callerProfile.role !== 'owner') {
    return { success: false, error: 'Only the owner can create staff accounts.' }
  }

  // Validate with Zod (includes 'owner' for multi-owner support)
  const parsed = createStaffSchema.safeParse(values)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  // Use service-role key only on the server
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { success: false, error: 'Server configuration missing: SUPABASE_SERVICE_ROLE_KEY is not defined.' }
  }

  const adminSupabase = createAdminClient()

  // Create auth user via service role
  const { data: newUser, error: createError } = await adminSupabase.auth.admin.createUser({
    email: values.email,
    password: values.password,
    email_confirm: true,
    user_metadata: {
      full_name: values.fullName,
      role: values.role,
      phone: values.phone,
    },
  })

  if (createError || !newUser.user) {
    return { success: false, error: createError?.message || 'Failed to create user.' }
  }

  // Persist designation onto profile if supplied
  if (values.designation?.trim()) {
    await adminSupabase
      .from('profiles')
      .update({ designation: values.designation.trim(), updated_at: new Date().toISOString() })
      .eq('id', newUser.user.id)
  }

  // Audit log
  await supabase.rpc('log_audit_action_internal', {
    p_action: 'CREATE_STAFF',
    p_entity_type: 'profile',
    p_entity_id: newUser.user.id,
    p_description: `Owner created staff account for ${values.fullName} (${values.role})`,
  })

  revalidatePath('/dashboard/users')
  return { success: true }
}

export async function toggleUserActive(targetUserId: string, newActiveState: boolean) {
  const supabase = await createClient()

  const {
    data: { user: caller },
  } = await supabase.auth.getUser()

  if (!caller) return { success: false, error: 'Not authenticated.' }

  // Only owner can toggle
  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', caller.id)
    .single()

  if (!callerProfile || callerProfile.role !== 'owner') {
    return { success: false, error: 'Only the owner can change account status.' }
  }

  // Owner cannot deactivate themselves
  if (caller.id === targetUserId) {
    return { success: false, error: 'The owner cannot deactivate their own account.' }
  }

  // Check target is not another owner
  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', targetUserId)
    .single()

  if (!targetProfile) return { success: false, error: 'User not found.' }
  if (targetProfile.role === 'owner') {
    return { success: false, error: 'Cannot change the status of the owner account.' }
  }

  const { error } = await supabase
    .from('profiles')
    .update({ is_active: newActiveState })
    .eq('id', targetUserId)

  if (error) return { success: false, error: error.message }

  await supabase.rpc('log_audit_action_internal', {
    p_action: newActiveState ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
    p_entity_type: 'profile',
    p_entity_id: targetUserId,
    p_description: `Owner ${newActiveState ? 'activated' : 'deactivated'} account: ${targetProfile.full_name}`,
  })

  revalidatePath('/dashboard/users')
  return { success: true }
}

export async function updateStaffRole(targetUserId: string, newRole: string) {
  const supabase = await createClient()

  const {
    data: { user: caller },
  } = await supabase.auth.getUser()

  if (!caller) return { success: false, error: 'Not authenticated.' }

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', caller.id)
    .single()

  if (!callerProfile || callerProfile.role !== 'owner') {
    return { success: false, error: 'Only the owner can change roles.' }
  }

  if (!(VALID_ROLES as readonly string[]).includes(newRole)) {
    return { success: false, error: 'Invalid role selected.' }
  }

  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', targetUserId)
    .single()

  if (!targetProfile) {
    return { success: false, error: 'User not found.' }
  }

  if (targetProfile.role === 'owner' && newRole !== 'owner') {
    return { success: false, error: 'Existing owner accounts cannot be demoted.' }
  }

  const { error } = await supabase
    .from('profiles')
    .update({ role: newRole })
    .eq('id', targetUserId)

  if (error) return { success: false, error: error.message }

  revalidatePath('/dashboard/users')
  return { success: true }
}

export async function updateStaffProfileDetailsAction(formData: FormData): Promise<{
  success?: boolean
  error?: string
  signatureUrl?: string | null
  designation?: string | null
}> {
  try {
    const supabase = await createClient()
    const {
      data: { user: caller },
    } = await supabase.auth.getUser()

    if (!caller) return { error: 'Not authenticated.' }

    const targetUserId = formData.get('target_user_id')?.toString() || caller.id
    const designation = formData.get('designation')?.toString()?.trim() || null
    const nicRaw = formData.get('nic')
    const addressRaw = formData.get('address')
    const nic = nicRaw !== null ? nicRaw.toString().trim() || null : undefined
    const address = addressRaw !== null ? addressRaw.toString().trim() || null : undefined
    const fullName = formData.get('full_name')?.toString()?.trim()
    const phone = formData.get('phone')?.toString()?.trim()
    const removeSignature = formData.get('remove_signature')?.toString() === 'true'
    const file = formData.get('signature_file') as File | null

    const { data: callerProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .single()

    const isOwner = callerProfile?.role === 'owner'
    if (caller.id !== targetUserId && !isOwner) {
      return { error: 'Only the system owner can update another user’s profile.' }
    }

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    const updatePayload: Record<string, any> = {
      designation,
      updated_at: new Date().toISOString(),
    }
    if (nic !== undefined) {
      updatePayload.nic = nic
    }
    if (address !== undefined) {
      updatePayload.address = address
    }
    if (fullName && fullName.length >= 2) {
      updatePayload.full_name = fullName
    }
    if (phone !== undefined) {
      updatePayload.phone = phone || null
    }

    let uploadedUrl: string | null | undefined = undefined

    if (removeSignature) {
      updatePayload.signature_url = null
      uploadedUrl = null
    } else if (file && typeof file !== 'string' && file.size > 0) {
      const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
      if (!validTypes.includes(file.type)) {
        return { error: 'Invalid signature file format. Please upload PNG, JPG, or WEBP.' }
      }
      if (file.size > 5 * 1024 * 1024) {
        return { error: 'Signature file size exceeds 5MB limit.' }
      }

      try {
        await dbClient.storage.createBucket('signatures', { public: true })
      } catch (_) {}

      const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
      const storagePath = `staff/${targetUserId}-${Date.now()}.${ext}`
      const arrayBuffer = await file.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)

      const { error: uploadErr } = await dbClient.storage
        .from('signatures')
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: true,
        })

      if (uploadErr) {
        return { error: `Failed to upload signature image: ${uploadErr.message}` }
      }

      const { data: urlData } = dbClient.storage.from('signatures').getPublicUrl(storagePath)
      uploadedUrl = urlData.publicUrl
      updatePayload.signature_url = uploadedUrl
    }

    const { error: updateErr } = await dbClient
      .from('profiles')
      .update(updatePayload)
      .eq('id', targetUserId)

    if (updateErr) {
      return { error: updateErr.message }
    }

    try {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'UPDATE_STAFF_SIGNATURE_DESIGNATION',
        p_entity_type: 'profile',
        p_entity_id: targetUserId,
        p_description: `Updated designation (${designation || 'none'}) and signature settings`,
      })
    } catch (_) {}

    revalidatePath('/dashboard/users')
    revalidatePath('/dashboard/profile')
    revalidatePath('/dashboard/agreements')
    return { success: true, signatureUrl: uploadedUrl, designation }
  } catch (err: any) {
    return { error: err.message || 'Failed to update staff signature & designation.' }
  }
}
