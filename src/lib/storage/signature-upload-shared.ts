export const SIGNATURE_BUCKET = 'signatures'
export const SIGNATURE_MAX_BYTES = 5 * 1024 * 1024 // 5 MB

export const SIGNATURE_ALLOWED_FOLDERS = ['owners', 'customers', 'staff', 'entities'] as const
export type SignatureFolder = (typeof SIGNATURE_ALLOWED_FOLDERS)[number]

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
}

export type SignatureFileValidation =
  | { valid: true; contentType: string; ext: string }
  | { valid: false; error: string }

/** Validates signature image size and format using MIME type with filename extension fallback. */
export function resolveSignatureFileMetadata(file: {
  name?: string
  type?: string
  size: number
}): SignatureFileValidation {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return { valid: false, error: 'Please select a valid signature image file.' }
  }

  if (file.size > SIGNATURE_MAX_BYTES) {
    return { valid: false, error: 'Signature file size exceeds the 5MB limit.' }
  }

  const normalizedMime = (file.type || '').toLowerCase().trim()
  const rawExt = file.name?.split('.').pop()?.toLowerCase().trim() || ''

  if (normalizedMime in MIME_TO_EXT) {
    return {
      valid: true,
      contentType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
      ext: rawExt in EXT_TO_MIME ? rawExt : MIME_TO_EXT[normalizedMime],
    }
  }

  if (rawExt in EXT_TO_MIME) {
    return {
      valid: true,
      contentType: EXT_TO_MIME[rawExt],
      ext: rawExt,
    }
  }

  return { valid: false, error: 'Invalid file format. Please upload a PNG, JPG, or WEBP image.' }
}

/** Builds a sanitized storage object path inside the signatures bucket. */
export function buildSignatureStoragePath(
  folder: string | undefined,
  entityId: string | undefined,
  ext: string
): string {
  const safeFolder = SIGNATURE_ALLOWED_FOLDERS.includes(folder as SignatureFolder)
    ? folder
    : 'entities'
  const safeEntityId = (entityId || 'draft').replace(/[^a-zA-Z0-9_-]/g, '') || 'draft'
  const safeExt = ext in EXT_TO_MIME ? ext : 'png'
  return `${safeFolder}/${safeEntityId}-${Date.now()}.${safeExt}`
}
