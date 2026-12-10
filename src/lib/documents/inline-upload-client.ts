'use client'

import {
  createInitialBatchProgress,
  updateBatchItemProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import type { DocumentEntityType } from '@/lib/documents/document-types'
import { toast } from '@/components/ui/app-toast'

export interface QueuedEntityDocument {
  localId: string
  file: File
  previewUrl: string | null
  document_type: string
  document_number: string
  issue_date: string
  expiry_date: string
  provider: string
  notes: string
}

export interface ExistingEntityDocumentSummary {
  id: string
  document_type: string
  document_number?: string | null
  expiry_date?: string | null
  file_name?: string | null
  file_url?: string | null
  public_url?: string | null
  pcloud_path?: string | null
  created_at?: string | null
}

const VEHICLE_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /insur|policy|ceylinco|slic|allianz|hnb|aia/i, type: 'insurance' },
  { pattern: /rev|licen|rl/i, type: 'revenue_license' },
  { pattern: /emiss|eco|smoke|vet/i, type: 'emission_test' },
  { pattern: /\bcr\b|regis|book/i, type: 'registration' },
  { pattern: /fit/i, type: 'fitness_certificate' },
  { pattern: /lease|finan|bank/i, type: 'lease_finance' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
]

const DRIVER_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /(licen|dl).*(front|f\b)|front.*(licen|dl)/i, type: 'driving_license_front' },
  { pattern: /(licen|dl).*(back|b\b|rear)|back.*(licen|dl)/i, type: 'driving_license_back' },
  { pattern: /licen|\bdl\b/i, type: 'driving_license_front' },
  { pattern: /nic.*(back|b\b|rear)|back.*nic/i, type: 'nic_back' },
  { pattern: /nic/i, type: 'nic_front' },
  { pattern: /police|clear|grama/i, type: 'police_clearance' },
  { pattern: /med|health|doctor/i, type: 'medical_certificate' },
  { pattern: /photo|selfie|portrait|face|avatar/i, type: 'profile_photo' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
  { pattern: /passport/i, type: 'passport' },
]

const OWNER_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /nic.*(back|b\b|rear)|back.*nic/i, type: 'nic_back' },
  { pattern: /nic/i, type: 'nic_front' },
  { pattern: /passport/i, type: 'passport' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
  { pattern: /\bbr\b|business|comp.*reg/i, type: 'company_registration' },
  { pattern: /auth|consent|power/i, type: 'authorization_letter' },
  { pattern: /agree|contract|signed/i, type: 'owner_agreement_copy' },
  { pattern: /\bcr\b|regis/i, type: 'registration' },
]

export function guessDocumentTypeFromFilename(
  entityType: DocumentEntityType,
  filename: string,
  fallbackType = 'other'
): string {
  const rules =
    entityType === 'vehicle'
      ? VEHICLE_FILENAME_RULES
      : entityType === 'driver'
      ? DRIVER_FILENAME_RULES
      : OWNER_FILENAME_RULES

  for (const rule of rules) {
    if (rule.pattern.test(filename)) {
      return rule.type
    }
  }
  return fallbackType
}

export function revokeQueuedDocumentPreviews(docs: QueuedEntityDocument[]): void {
  for (const doc of docs) {
    if (doc.previewUrl) {
      URL.revokeObjectURL(doc.previewUrl)
    }
  }
}

export interface BatchDocumentUploadResult {
  uploaded: number
  pcloudSyncedCount: number
  warnings: string[]
  errors: string[]
  aborted?: boolean
}

/**
 * Sequentially uploads queued files to `/api/documents` (Supabase Storage + DB table + pCloud entity folder).
 * Emits real-time XHR byte transfer progress + pCloud sync status per item and overall batch.
 */
export async function uploadQueuedEntityDocuments(params: {
  entityType: DocumentEntityType
  entityId: string
  queuedDocs: QueuedEntityDocument[]
  fallbackExpiries?: Partial<Record<string, string>>
  fallbackDocNumbers?: Partial<Record<string, string>>
  onBatchProgress?: (progress: BatchUploadProgressState) => void
  syncTargetLabel?: string
  signal?: AbortSignal
}): Promise<BatchDocumentUploadResult> {
  const {
    entityType,
    entityId,
    queuedDocs,
    fallbackExpiries,
    fallbackDocNumbers,
    onBatchProgress,
    syncTargetLabel,
    signal,
  } = params
  let uploaded = 0
  let pcloudSyncedCount = 0
  const warnings: string[] = []
  const errors: string[] = []
  let aborted = false

  if (queuedDocs.length === 0) {
    return { uploaded, pcloudSyncedCount, warnings, errors }
  }

  let batchState = createInitialBatchProgress(
    queuedDocs.map((d) => ({ id: d.localId, file: d.file })),
    syncTargetLabel || `${entityType} pCloud`
  )
  onBatchProgress?.(batchState)

  for (let i = 0; i < queuedDocs.length; i += 1) {
    if (signal?.aborted) {
      aborted = true
      errors.push(`${queuedDocs[i].file.name}: Cancelled by user`)
      break
    }

    const item = queuedDocs[i]
    batchState = updateBatchItemProgress(
      batchState,
      item.localId,
      { phase: 'uploading', percent: 0, loadedBytes: 0 },
      { currentFileIndex: i + 1 }
    )
    onBatchProgress?.(batchState)

    try {
      const fd = new FormData()
      fd.append('entityType', entityType)
      fd.append('entityId', entityId)
      fd.append('document_type', item.document_type || 'other')

      const docNo = item.document_number.trim() || fallbackDocNumbers?.[item.document_type]?.trim() || ''
      if (docNo) fd.append('document_number', docNo)

      if (item.issue_date) fd.append('issue_date', item.issue_date)

      const expiry = item.expiry_date || fallbackExpiries?.[item.document_type] || ''
      if (expiry) fd.append('expiry_date', expiry)

      if (item.provider.trim()) fd.append('provider', item.provider.trim())
      if (item.notes.trim()) fd.append('notes', item.notes.trim())
      fd.append('file', item.file)

      const res = await uploadFormDataWithProgress<{ pcloudSynced?: boolean }>('/api/documents', fd, {
        method: 'POST',
        signal,
        hasCloudSync: true,
        onProgress: (evt) => {
          batchState = updateBatchItemProgress(
            batchState,
            item.localId,
            {
              loadedBytes: evt.loadedBytes,
              totalBytes: evt.totalBytes,
              percent: evt.percent,
              phase: evt.phase,
            },
            { currentFileIndex: i + 1 }
          )
          onBatchProgress?.(batchState)
        },
      })

      if (!res.ok) {
        const errMsg = res.error || 'Upload failed'
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          { phase: 'error', error: errMsg },
          { currentFileIndex: i + 1 }
        )
        onBatchProgress?.(batchState)
        errors.push(`${item.file.name}: ${errMsg}`)
        if (res.aborted) {
          aborted = true
          break
        }
        continue
      }

      uploaded += 1
      if (res.data?.pcloudSynced) {
        pcloudSyncedCount += 1
      } else if (typeof res.data?.warning === 'string' && res.data.warning) {
        warnings.push(`${item.file.name}: ${res.data.warning}`)
      }

      batchState = updateBatchItemProgress(
        batchState,
        item.localId,
        { phase: 'done', percent: 100, loadedBytes: Math.max(item.file.size, 1) },
        { currentFileIndex: i + 1 }
      )
      onBatchProgress?.(batchState)
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Upload failed'
      batchState = updateBatchItemProgress(
        batchState,
        item.localId,
        { phase: 'error', error: errMsg },
        { currentFileIndex: i + 1 }
      )
      onBatchProgress?.(batchState)
      errors.push(`${item.file.name}: ${errMsg}`)
    }
  }

  return { uploaded, pcloudSyncedCount, warnings, errors, aborted }
}

export function reportBatchDocumentUploadToast(
  entityActionLabel: string,
  queuedCount: number,
  summary: BatchDocumentUploadResult
): void {
  if (summary.aborted) {
    toast.info(`${entityActionLabel}: upload cancelled (${summary.uploaded}/${queuedCount} doc(s) saved).`)
  } else if (summary.errors.length > 0) {
    toast.error(
      `${entityActionLabel}, uploaded ${summary.uploaded}/${queuedCount} doc(s). Some uploads failed: ${summary.errors[0]}`
    )
  } else if (summary.warnings.length > 0) {
    toast.info(
      `${entityActionLabel} & ${summary.uploaded} doc(s) uploaded. ${summary.warnings[0]}`
    )
  } else {
    toast.success(
      `${entityActionLabel} & ${summary.uploaded} document(s) synced to pCloud!`
    )
  }
}
