'use client'

import { toast } from '@/components/ui/app-toast'
import { logClientPdfDownload } from '@/lib/audit/audit-client'
import type { ActiveDivisionView, BusinessDivision } from '@/lib/divisions/division-config'

export type PcloudPdfCategory =
  | 'Invoices'
  | 'Receipts'
  | 'Quotations'
  | 'Bookings'
  | 'Agreements/User'
  | 'Agreements/Owner'
  | 'Vouchers'
  | 'Reports'

export type PcloudDocumentPrefix =
  | 'Invoice'
  | 'Receipt'
  | 'Quotation'
  | 'Booking'
  | 'User-Agreement'
  | 'Owner-Agreement'
  | 'Extension'
  | 'Voucher'
  | 'Report'

export interface PcloudClientArchiveResult {
  synced: boolean
  pcloudPath?: string
  error?: string
}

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
  Bookings: 'booking',
  'Agreements/User': 'user_agreement',
  'Agreements/Owner': 'owner_agreement',
  Vouchers: 'expense',
  Reports: 'report',
}

function extractRefFromArchiveFilename(filename: string): string {
  return filename
    .replace(
      /^TT-(Invoice|Receipt|Quotation|Booking|User-Agreement|Owner-Agreement|Extension|Voucher|Report)-/i,
      ''
    )
    .replace(/\.pdf$/i, '')
}

/**
 * Fires an automatic archive request to `/api/storage/pcloud-archive` and surfaces explicit
 * confirmation or error toast feedback when enabled.
 */
export async function archiveBlobToPcloudInBackground({
  blob,
  filename,
  subfolder,
  category,
  businessDivision,
  contentType = 'application/pdf',
  logDownload = false,
  entityId = null,
  referenceCode = null,
  notifyToast = true,
}: {
  blob: Blob
  filename: string
  subfolder?: string
  category?: PcloudPdfCategory
  businessDivision?: ActiveDivisionView | BusinessDivision | string | null
  contentType?: string
  logDownload?: boolean
  entityId?: string | null
  referenceCode?: string | null
  notifyToast?: boolean
}): Promise<PcloudClientArchiveResult> {
  if (typeof window === 'undefined' || !blob || blob.size === 0) {
    return { synced: false, error: 'Archive file is empty.' }
  }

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
  if (businessDivision) fd.append('business_division', String(businessDivision))

  try {
    const response = await fetch('/api/storage/pcloud-archive', {
      method: 'POST',
      body: fd,
    })

    const data = (await response.json().catch(() => null)) as {
      success?: boolean
      synced?: boolean
      path?: string
      error?: string
    } | null

    if (response.ok && (data?.synced || data?.success)) {
      const pcloudPath = data?.path || (category ? `/Thennakoon_Tours_System/${category}/${filename}` : filename)
      if (notifyToast) {
        toast.success(`Saved to pCloud ✓ (${category || 'Archive'})`)
      }
      return { synced: true, pcloudPath }
    }

    const errMsg = data?.error || `pCloud archive failed (${response.status})`
    if (notifyToast) {
      toast.error(`pCloud archive failed for ${filename}: ${errMsg}`)
    }
    return { synced: false, error: errMsg }
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Network error archiving to pCloud'
    if (notifyToast) {
      toast.error(`pCloud archive failed for ${filename}: ${errMsg}`)
    }
    return { synced: false, error: errMsg }
  }
}

/**
 * Extracts a PDF Blob from a jsPDF instance and archives it to pCloud with toast confirmation.
 */
export function archiveJsPdfInBackground(
  pdfDoc: { output: (type: 'blob') => Blob },
  options: {
    filename: string
    category: PcloudPdfCategory
    businessDivision?: ActiveDivisionView | BusinessDivision | string | null
    logDownload?: boolean
    entityId?: string | null
    referenceCode?: string | null
    notifyToast?: boolean
  }
): Promise<PcloudClientArchiveResult> {
  try {
    const rawBlob = pdfDoc.output('blob')
    const pdfBlob =
      rawBlob.type === 'application/pdf'
        ? rawBlob
        : new Blob([rawBlob], { type: 'application/pdf' })
    return archiveBlobToPcloudInBackground({
      blob: pdfBlob,
      filename: options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`,
      category: options.category,
      businessDivision: options.businessDivision,
      contentType: 'application/pdf',
      logDownload: options.logDownload,
      entityId: options.entityId,
      referenceCode: options.referenceCode,
      notifyToast: options.notifyToast ?? true,
    })
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Could not extract PDF for pCloud archive.'
    if (options.notifyToast !== false) {
      toast.error(errMsg)
    }
    return Promise.resolve({ synced: false, error: errMsg })
  }
}
