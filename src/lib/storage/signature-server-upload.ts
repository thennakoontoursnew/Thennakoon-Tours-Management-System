import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { schedulePcloudMirror } from './pcloud-sync'
import {
  SIGNATURE_BUCKET,
  buildSignatureStoragePath,
  resolveSignatureFileMetadata,
} from './signature-upload-shared'

export interface SignatureUploadResult {
  success: boolean
  signatureUrl?: string
  error?: string
}

/**
 * Validates and uploads a signature File to the public `signatures` bucket.
 * Uses the service-role admin client when configured so bucket creation and RLS never block valid staff requests.
 */
export async function uploadSignatureFileOnServer({
  supabase,
  file,
  folder,
  entityId,
}: {
  supabase: SupabaseClient
  file: File | null | undefined
  folder?: string
  entityId?: string
}): Promise<SignatureUploadResult> {
  try {
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
      return { success: false, error: 'Please select a valid signature image file.' }
    }

    const validation = resolveSignatureFileMetadata({
      name: file.name,
      type: file.type,
      size: file.size,
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
    const storageClient = hasServiceRole ? createAdminClient() : supabase

    if (hasServiceRole) {
      try {
        await storageClient.storage.createBucket(SIGNATURE_BUCKET, { public: true })
      } catch {
        // Bucket already exists or creation is non-fatal
      }
    }

    const storagePath = buildSignatureStoragePath(folder, entityId, validation.ext)
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const { error: uploadErr } = await storageClient.storage
      .from(SIGNATURE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: validation.contentType,
        upsert: true,
      })

    if (uploadErr) {
      return { success: false, error: `Failed to upload signature: ${uploadErr.message}` }
    }

    const { data: urlData } = storageClient.storage
      .from(SIGNATURE_BUCKET)
      .getPublicUrl(storagePath)

    if (!urlData?.publicUrl) {
      return { success: false, error: 'Uploaded signature URL could not be generated.' }
    }

    const mirrorSubfolder =
      folder && ['owners', 'customers', 'staff', 'entities'].includes(folder)
        ? `Signatures/${folder}`
        : 'Signatures/entities'
    const mirrorFilename =
      storagePath.split('/').pop() || `${entityId || 'signature'}.${validation.ext}`

    schedulePcloudMirror({
      buffer,
      filename: mirrorFilename,
      subfolder: mirrorSubfolder,
      contentType: validation.contentType,
    })

    return { success: true, signatureUrl: urlData.publicUrl }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to upload E-signature.'
    return { success: false, error: message }
  }
}
