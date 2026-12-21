'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { uploadSignatureFileOnServer } from '@/lib/storage/signature-server-upload'

const VALID_ROLES = [
  'owner',
  'manager',
  'booking_staff',
  'operations_staff',
  'marketing_staff',
  'finance_staff',
  'viewer',
] as const

const VALID_DIVISION_ACCESS = ['rent_a_car', 'hiring', 'both'] as const

const createStaffSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  role: z.enum(VALID_ROLES, 'Invalid role selected'),
  divisionAccess: z.enum(VALID_DIVISION_ACCESS).optional().default('both'),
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
      division_access: parsed.data.divisionAccess,
      phone: values.phone,
    },
  })

  if (createError || !newUser.user) {
    return { success: false, error: createError?.message || 'Failed to create user.' }
  }

  // Persist division_access and optional designation onto profile
  const initialProfilePatch: Record<string, unknown> = {
    division_access: parsed.data.divisionAccess,
    updated_at: new Date().toISOString(),
  }
  if (values.designation?.trim()) {
    initialProfilePatch.designation = values.designation.trim()
  }
  const { error: patchErr } = await adminSupabase
    .from('profiles')
    .update(initialProfilePatch)
    .eq('id', newUser.user.id)

  if (patchErr && /division_access|42703|PGRST204/i.test(patchErr.message || '')) {
    const fallbackPatch = { ...initialProfilePatch }
    delete fallbackPatch.division_access
    if (Object.keys(fallbackPatch).length > 1) {
      await adminSupabase.from('profiles').update(fallbackPatch).eq('id', newUser.user.id)
    }
  }

  // Audit log
  await supabase.rpc('log_audit_action_internal', {
    p_action: 'CREATE_STAFF',
    p_entity_type: 'profile',
    p_entity_id: newUser.user.id,
    p_description: `Owner created staff account for ${values.fullName} (${values.role}, access: ${parsed.data.divisionAccess})`,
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

export interface UpdateStaffProfileDetailsInput {
  targetUserId?: string
  fullName?: string
  phone?: string | null
  designation?: string | null
  divisionAccess?: 'rent_a_car' | 'hiring' | 'both'
  nic?: string | null
  address?: string | null
  signatureUrl?: string | null
  removeSignature?: boolean
}

export interface UpdateStaffProfileDetailsResult {
  success: boolean
  error?: string
  signatureUrl?: string | null
  designation?: string | null
}

function normalizeDivisionAccessInput(val: unknown): 'rent_a_car' | 'hiring' | 'both' | undefined {
  if (val === 'rent_a_car' || val === 'hiring' || val === 'both') return val
  return undefined
}

function parseStaffProfileDetailsInput(
  input: FormData | UpdateStaffProfileDetailsInput,
  fallbackUserId: string
) {
  const isFormData = typeof (input as FormData)?.get === 'function'
  if (isFormData) {
    const fd = input as FormData
    const nicRaw = fd.get('nic')
    const addressRaw = fd.get('address')
    const phoneRaw = fd.get('phone')
    const signatureUrlRaw = fd.get('signature_url')
    const divisionAccessRaw = fd.get('division_access')

    return {
      targetUserId: fd.get('target_user_id')?.toString().trim() || fallbackUserId,
      designation: fd.get('designation')?.toString().trim() || null,
      divisionAccess: normalizeDivisionAccessInput(divisionAccessRaw?.toString().trim()),
      nic: nicRaw !== null ? nicRaw.toString().trim() || null : undefined,
      address: addressRaw !== null ? addressRaw.toString().trim() || null : undefined,
      fullName: fd.get('full_name')?.toString().trim(),
      phone: phoneRaw !== null ? phoneRaw.toString().trim() || null : undefined,
      removeSignature: fd.get('remove_signature')?.toString() === 'true',
      signatureUrl:
        signatureUrlRaw !== null ? signatureUrlRaw.toString().trim() || null : undefined,
      file: fd.get('signature_file') as File | null,
    }
  }

  const data = input as UpdateStaffProfileDetailsInput
  return {
    targetUserId: data.targetUserId?.trim() || fallbackUserId,
    designation: data.designation?.trim() || null,
    divisionAccess: normalizeDivisionAccessInput(data.divisionAccess),
    nic: data.nic !== undefined ? data.nic?.trim() || null : undefined,
    address: data.address !== undefined ? data.address?.trim() || null : undefined,
    fullName: data.fullName?.trim(),
    phone: data.phone !== undefined ? data.phone?.trim() || null : undefined,
    removeSignature: Boolean(data.removeSignature),
    signatureUrl:
      data.signatureUrl !== undefined ? data.signatureUrl?.trim() || null : undefined,
    file: null as File | null,
  }
}

/** Updates a staff or owner profile's designation, contact details, and saved digital signature URL. */
export async function updateStaffProfileDetailsAction(
  input: FormData | UpdateStaffProfileDetailsInput
): Promise<UpdateStaffProfileDetailsResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user: caller },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !caller) {
      return { success: false, error: 'Not authenticated. Please sign in again.' }
    }

    const parsed = parseStaffProfileDetailsInput(input, caller.id)

    const { data: callerProfile, error: callerErr } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', caller.id)
      .maybeSingle()

    if (callerErr || !callerProfile || !callerProfile.is_active) {
      return { success: false, error: 'Active staff profile could not be verified.' }
    }

    const isOwner = callerProfile.role === 'owner'
    if (caller.id !== parsed.targetUserId && !isOwner) {
      return { success: false, error: 'Only an owner can update another user’s profile.' }
    }

    if (parsed.fullName !== undefined && parsed.fullName.length > 0 && parsed.fullName.length < 2) {
      return { success: false, error: 'Full name must be at least 2 characters.' }
    }

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    const { data: targetProfile } = await dbClient
      .from('profiles')
      .select('id')
      .eq('id', parsed.targetUserId)
      .maybeSingle()

    if (!targetProfile) {
      return { success: false, error: 'Target staff profile was not found.' }
    }

    const updatePayload: Record<string, unknown> = {
      designation: parsed.designation,
      updated_at: new Date().toISOString(),
    }
    if (parsed.nic !== undefined) {
      updatePayload.nic = parsed.nic
    }
    if (parsed.address !== undefined) {
      updatePayload.address = parsed.address
    }
    if (parsed.fullName && parsed.fullName.length >= 2) {
      updatePayload.full_name = parsed.fullName
    }
    if (parsed.phone !== undefined) {
      updatePayload.phone = parsed.phone || null
    }
    if (parsed.divisionAccess !== undefined && isOwner) {
      updatePayload.division_access = parsed.divisionAccess
    }

    let uploadedUrl: string | null | undefined = undefined

    if (parsed.removeSignature) {
      updatePayload.signature_url = null
      uploadedUrl = null
    } else if (parsed.file && typeof parsed.file !== 'string' && parsed.file.size > 0) {
      const uploadRes = await uploadSignatureFileOnServer({
        supabase,
        file: parsed.file,
        folder: 'staff',
        entityId: parsed.targetUserId,
      })
      if (!uploadRes.success || !uploadRes.signatureUrl) {
        return {
          success: false,
          error: uploadRes.error || 'Failed to upload signature image.',
        }
      }
      uploadedUrl = uploadRes.signatureUrl
      updatePayload.signature_url = uploadedUrl
    } else if (parsed.signatureUrl !== undefined) {
      uploadedUrl = parsed.signatureUrl
      updatePayload.signature_url = parsed.signatureUrl
    }

    let { error: updateErr } = await dbClient
      .from('profiles')
      .update(updatePayload)
      .eq('id', parsed.targetUserId)

    if (updateErr && /division_access|42703|PGRST204/i.test(updateErr.message || '')) {
      const fallbackPayload = { ...updatePayload }
      delete fallbackPayload.division_access
      const retry = await dbClient
        .from('profiles')
        .update(fallbackPayload)
        .eq('id', parsed.targetUserId)
      updateErr = retry.error
    }

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    try {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'UPDATE_STAFF_SIGNATURE_DESIGNATION',
        p_entity_type: 'profile',
        p_entity_id: parsed.targetUserId,
        p_description: `Updated designation (${parsed.designation || 'none'}) and signature settings`,
      })
    } catch {
      // Non-fatal audit log failure
    }

    try {
      revalidatePath('/dashboard/users')
      revalidatePath('/dashboard/profile')
      revalidatePath('/dashboard/agreements')
    } catch {
      // Ignore path revalidation errors inside non-standard contexts
    }

    return {
      success: true,
      signatureUrl: uploadedUrl,
      designation: parsed.designation,
    }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to update staff signature & designation.'
    return { success: false, error: message }
  }
}
