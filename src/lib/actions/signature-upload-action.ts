'use server'

import { createClient } from '@/lib/supabase/server'
import {
  uploadSignatureFileOnServer,
  type SignatureUploadResult,
} from '@/lib/storage/signature-server-upload'

/** Validates the active staff user and delegates signature file upload to the shared server helper. */
export async function uploadEntitySignatureAction(
  formData: FormData
): Promise<SignatureUploadResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('is_active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.is_active) {
      return { success: false, error: 'Unauthorized account.' }
    }

    const file = formData.get('signature_file') as File | null
    const folder = formData.get('entity_folder')?.toString() || 'entities'
    const entityId = formData.get('entity_id')?.toString() || 'draft'

    return await uploadSignatureFileOnServer({
      supabase,
      file,
      folder,
      entityId,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to upload E-signature.'
    return { success: false, error: message }
  }
}
