import { logClientPdfDownload } from '@/lib/audit/audit-client'

export type PcloudPdfCategory =
  | 'Invoices'
  | 'Receipts'
  | 'Quotations'
  | 'Agreements/User'
  | 'Agreements/Owner'
  | 'Vouchers'

export type PcloudDocumentPrefix =
  | 'Invoice'
  | 'Receipt'
  | 'Quotation'
  | 'User-Agreement'
  | 'Owner-Agreement'
  | 'Extension'
  | 'Voucher'

/**
 * Generates deterministic corporate filenames (`TT-Invoice-INV-001.pdf`, `TT-Receipt-RCT-001.pdf`, etc.)
 * so re-downloading updated documents cleanly overwrites existing files in pCloud without duplicates.
 */
export function buildPcloudPdfFilename(
  prefix: PcloudDocumentPrefix,
  docNumber?: string | null,
  fallbackId?: string | null
): string {
  const raw = (docNumber || '').trim().replace(/\.pdf$/i, '')
  const fallback = (fallbackId || '').trim().slice(0, 8).toUpperCase() || 'DOC'
  const cleanNumber = raw.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || fallback

  const fullPrefix = `TT-${prefix}-`
  if (cleanNumber.toUpperCase().startsWith(fullPrefix.toUpperCase())) {
    return `${cleanNumber}.pdf`
  }
  return `${fullPrefix}${cleanNumber}.pdf`
}

const CATEGORY_ENTITY_TYPE_MAP: Record<PcloudPdfCategory, string> = {
  Invoices: 'invoice',
  Receipts: 'receipt',
  Quotations: 'quotation',
  'Agreements/User': 'user_agreement',
  'Agreements/Owner': 'owner_agreement',
  Vouchers: 'expense',
}

function extractRefFromArchiveFilename(filename: string): string {
  return filename
    .replace(/^TT-(Invoice|Receipt|Quotation|User-Agreement|Owner-Agreement|Extension|Voucher)-/i, '')
    .replace(/\.pdf$/i, '')
}

/**
 * Fires a non-blocking background archive request to `/api/storage/pcloud-archive`.
 * Never throws or delays primary UI uploads or downloads.
 */
export function archiveBlobToPcloudInBackground({
  blob,
  filename,
  subfolder,
  category,
  contentType = 'application/pdf',
  logDownload = false,
  entityId = null,
  referenceCode = null,
}: {
  blob: Blob
  filename: string
  subfolder?: string
  category?: PcloudPdfCategory
  contentType?: string
  logDownload?: boolean
  entityId?: string | null
  referenceCode?: string | null
}): void {
  if (typeof window === 'undefined' || !blob || blob.size === 0) return

  if (logDownload && contentType === 'application/pdf') {
    logClientPdfDownload({
      entityType: category ? CATEGORY_ENTITY_TYPE_MAP[category] || 'document' : 'document',
      entityId,
      referenceCode: referenceCode || extractRefFromArchiveFilename(filename),
      documentTitle: category || filename,
    })
  }

  const fd = new FormData()
  fd.append('file', blob, filename)
  fd.append('filename', filename)
  fd.append('content_type', contentType)
  if (subfolder) fd.append('subfolder', subfolder)
  if (category) fd.append('category', category)

  void fetch('/api/storage/pcloud-archive', {
    method: 'POST',
    body: fd,
  }).catch(() => {
    // Non-blocking cloud mirror; ignore offline/unconfigured failures
  })
}

/**
 * Extracts a PDF Blob from a jsPDF instance and archives it cleanly in background.
 */
export function archiveJsPdfInBackground(
  pdfDoc: { output: (type: 'blob') => Blob },
  options: {
    filename: string
    category: PcloudPdfCategory
    logDownload?: boolean
    entityId?: string | null
    referenceCode?: string | null
  }
): void {
  try {
    const rawBlob = pdfDoc.output('blob')
    const pdfBlob =
      rawBlob.type === 'application/pdf'
        ? rawBlob
        : new Blob([rawBlob], { type: 'application/pdf' })
    archiveBlobToPcloudInBackground({
      blob: pdfBlob,
      filename: options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`,
      category: options.category,
      contentType: 'application/pdf',
      logDownload: options.logDownload,
      entityId: options.entityId,
      referenceCode: options.referenceCode,
    })
  } catch {
    // Never interrupt local PDF download if blob extraction fails
  }
}
