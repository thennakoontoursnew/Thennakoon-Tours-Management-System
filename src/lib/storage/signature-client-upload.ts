import { createClient } from '@/lib/supabase/client'
import { archiveBlobToPcloudInBackground } from './pcloud-client-archive'
import {
  SIGNATURE_BUCKET,
  type SignatureFolder,
  buildSignatureStoragePath,
  resolveSignatureFileMetadata,
} from './signature-upload-shared'

export interface ClientSignatureUploadResult {
  success: boolean
  signatureUrl?: string
  error?: string
}

/**
 * Uploads a signature image directly from the browser to Supabase Storage so Server Actions
 * never receive binary File payloads, with a Route Handler fallback if direct Storage fails.
 */
export async function uploadSignatureFileClient(
  file: File,
  options: { entityFolder: SignatureFolder; entityId?: string }
): Promise<ClientSignatureUploadResult> {
  try {
    const validation = resolveSignatureFileMetadata({
      name: file.name,
      type: file.type,
      size: file.size,
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const storagePath = buildSignatureStoragePath(
      options.entityFolder,
      options.entityId,
      validation.ext
    )

    try {
      const supabase = createClient()
      const { error: directErr } = await supabase.storage
        .from(SIGNATURE_BUCKET)
        .upload(storagePath, file, {
          contentType: validation.contentType,
          upsert: true,
        })

      if (!directErr) {
        const { data: urlData } = supabase.storage
          .from(SIGNATURE_BUCKET)
          .getPublicUrl(storagePath)
        if (urlData?.publicUrl) {
          const mirrorFilename =
            storagePath.split('/').pop() || file.name || `signature.${validation.ext}`
          archiveBlobToPcloudInBackground({
            blob: file,
            filename: mirrorFilename,
            subfolder: `Signatures/${options.entityFolder}`,
            contentType: validation.contentType,
          })
          return { success: true, signatureUrl: urlData.publicUrl }
        }
      }
    } catch {
      // Fall back to Route Handler upload
    }

    const fd = new FormData()
    fd.append('signature_file', file)
    fd.append('entity_folder', options.entityFolder)
    if (options.entityId) {
      fd.append('entity_id', options.entityId)
    }

    const response = await fetch('/api/signatures/upload', {
      method: 'POST',
      body: fd,
    })

    const payload = (await response.json().catch(() => null)) as
      | ClientSignatureUploadResult
      | null

    if (!response.ok || !payload?.success || !payload.signatureUrl) {
      return {
        success: false,
        error: payload?.error || `Failed to upload signature (HTTP ${response.status}).`,
      }
    }

    return { success: true, signatureUrl: payload.signatureUrl }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to upload E-signature.'
    return { success: false, error: message }
  }
}
