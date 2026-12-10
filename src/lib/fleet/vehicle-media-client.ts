'use client'

import { apiRequestJson } from '@/lib/api/client-fetch'
import {
  createInitialBatchProgress,
  updateBatchItemProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import { toast } from '@/components/ui/app-toast'
import {
  VEHICLE_MEDIA_CATEGORY_MAP,
  type VehicleMediaCategory,
  type VehicleMediaRecord,
} from '@/lib/fleet/vehicle-media-types'

export interface QueuedVehicleMediaItem {
  localId: string
  file: File
  previewUrl: string | null
  media_category: VehicleMediaCategory
  caption: string
}

export function revokeQueuedVehicleMediaPreviews(items: QueuedVehicleMediaItem[]): void {
  for (const item of items) {
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl)
    }
  }
}

export interface BatchVehicleMediaUploadResult {
  uploaded: VehicleMediaRecord[]
  errors: string[]
  aborted?: boolean
}

interface PcloudUploadSessionResponse {
  uploadUrl?: string
  uploadUrlWithParams?: string
  folderId?: number
  folderPath?: string
  targetFilePath?: string | null
  safeFilename?: string | null
  resolvedCategory?: VehicleMediaCategory
  categoryFolder?: string
}

interface PcloudDirectUploadResponse {
  result?: number
  error?: string
  metadata?: Array<{
    fileid?: number | string
    name?: string
    size?: number
    path?: string
  }>
}

const SMALL_SERVER_FALLBACK_MAX_BYTES = 3_500_000

/**
 * Sequentially uploads photos & large videos (up to 500 MB) directly from the browser
 * to pCloud via XHR (`uploadFormDataWithProgress`), bypassing Next.js / Vercel 4.5 MB payload limits,
 * then registers tiny JSON metadata rows in `/api/vehicles/media`.
 */
export async function uploadQueuedVehicleMediaBatch(params: {
  vehicleId: string
  registrationNumber?: string
  queuedMedia: QueuedVehicleMediaItem[]
  onFileProgress?: (index: number, total: number, fileName: string) => void
  onBatchProgress?: (progress: BatchUploadProgressState) => void
  syncTargetLabel?: string
  signal?: AbortSignal
}): Promise<BatchVehicleMediaUploadResult> {
  const {
    vehicleId,
    registrationNumber,
    queuedMedia,
    onFileProgress,
    onBatchProgress,
    syncTargetLabel,
    signal,
  } = params
  const uploaded: VehicleMediaRecord[] = []
  const errors: string[] = []
  let aborted = false

  if (queuedMedia.length === 0) {
    return { uploaded, errors }
  }

  let batchState = createInitialBatchProgress(
    queuedMedia.map((m) => ({ id: m.localId, file: m.file })),
    syncTargetLabel || 'pCloud'
  )
  onBatchProgress?.(batchState)

  for (let i = 0; i < queuedMedia.length; i += 1) {
    if (signal?.aborted) {
      aborted = true
      errors.push(`${queuedMedia[i].file.name}: Cancelled by user`)
      break
    }

    const item = queuedMedia[i]
    const catFolder =
      VEHICLE_MEDIA_CATEGORY_MAP[item.media_category]?.pcloudFolder || syncTargetLabel || 'pCloud'
    onFileProgress?.(i + 1, queuedMedia.length, item.file.name)

    batchState = updateBatchItemProgress(
      batchState,
      item.localId,
      { phase: 'uploading', percent: 0, loadedBytes: 0 },
      { currentFileIndex: i + 1, syncTargetLabel: catFolder }
    )
    onBatchProgress?.(batchState)

    try {
      // Step A: Request pCloud direct upload session & ensure target folder exists
      const sessionRes = await apiRequestJson<PcloudUploadSessionResponse>(
        '/api/pcloud/upload-session',
        'POST',
        {
          vehicleId,
          registrationNumber,
          mediaCategory: item.media_category,
          fileName: item.file.name,
          mimeType: item.file.type || null,
        }
      )

      if (sessionRes.success && sessionRes.uploadUrlWithParams) {
        const resolvedCatFolder = sessionRes.categoryFolder || catFolder

        // Step B: Direct XHR upload from browser -> pCloud (bypasses Vercel 4.5 MB limit)
        const pcloudFd = new FormData()
        pcloudFd.append('file', item.file, sessionRes.safeFilename || item.file.name)

        const pcloudRes = await uploadFormDataWithProgress<PcloudDirectUploadResponse>(
          sessionRes.uploadUrlWithParams,
          pcloudFd,
          {
            method: 'POST',
            signal,
            withCredentials: false,
            hasCloudSync: false,
            onProgress: (evt) => {
              const cappedPercent = Math.min(95, Math.round(evt.percent * 0.99))
              batchState = updateBatchItemProgress(
                batchState,
                item.localId,
                {
                  loadedBytes: evt.loadedBytes,
                  totalBytes: evt.totalBytes,
                  percent: cappedPercent,
                  phase: 'uploading',
                },
                { currentFileIndex: i + 1, syncTargetLabel: resolvedCatFolder }
              )
              onBatchProgress?.(batchState)
            },
          }
        )

        if (!pcloudRes.ok) {
          const errMsg = pcloudRes.error || 'Direct upload to pCloud failed.'
          batchState = updateBatchItemProgress(
            batchState,
            item.localId,
            { phase: 'error', error: errMsg },
            { currentFileIndex: i + 1 }
          )
          onBatchProgress?.(batchState)
          errors.push(`${item.file.name}: ${errMsg}`)
          if (pcloudRes.aborted) {
            aborted = true
            break
          }
          continue
        }

        // Step C: Record tiny JSON metadata row in Postgres
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          {
            loadedBytes: Math.max(item.file.size, 1),
            totalBytes: Math.max(item.file.size, 1),
            percent: 97,
            phase: 'syncing_pcloud',
          },
          { currentFileIndex: i + 1, syncTargetLabel: resolvedCatFolder }
        )
        onBatchProgress?.(batchState)

        const meta0 = Array.isArray(pcloudRes.data?.metadata)
          ? pcloudRes.data?.metadata[0]
          : undefined
        const uploadedFileName =
          meta0?.name || sessionRes.safeFilename || item.file.name
        const pcloudFileId =
          meta0?.fileid !== undefined && meta0?.fileid !== null
            ? String(meta0.fileid)
            : null
        const pcloudPath =
          sessionRes.targetFilePath ||
          (sessionRes.folderPath ? `${sessionRes.folderPath}/${uploadedFileName}` : null)

        const registerRes = await apiRequestJson<{
          uploaded?: VehicleMediaRecord[]
          errors?: string[]
        }>('/api/vehicles/media', 'POST', {
          vehicleId,
          mediaCategory: sessionRes.resolvedCategory || item.media_category,
          fileName: uploadedFileName,
          mimeType: item.file.type || null,
          fileSize: meta0?.size || item.file.size,
          pcloudFileId,
          pcloudPath,
          caption: item.caption.trim() || null,
        })

        if (!registerRes.success) {
          const regErr = registerRes.error || 'Uploaded to pCloud, failed saving metadata.'
          batchState = updateBatchItemProgress(
            batchState,
            item.localId,
            { phase: 'error', error: regErr },
            { currentFileIndex: i + 1 }
          )
          onBatchProgress?.(batchState)
          errors.push(`${item.file.name}: ${regErr}`)
          continue
        }

        if (Array.isArray(registerRes.uploaded) && registerRes.uploaded.length > 0) {
          uploaded.push(...registerRes.uploaded)
        }
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          { phase: 'done', percent: 100, loadedBytes: Math.max(item.file.size, 1) },
          { currentFileIndex: i + 1, syncTargetLabel: resolvedCatFolder }
        )
        onBatchProgress?.(batchState)
        continue
      }

      // Fallback to Next.js API multipart route only for small files <= 3.5 MB
      if (item.file.size <= SMALL_SERVER_FALLBACK_MAX_BYTES) {
        const fd = new FormData()
        fd.append('vehicleId', vehicleId)
        fd.append('media_category', item.media_category)
        if (item.caption.trim()) {
          fd.append('caption', item.caption.trim())
        }
        fd.append('file', item.file)

        const res = await uploadFormDataWithProgress<{
          uploaded?: VehicleMediaRecord[]
          errors?: string[]
        }>('/api/vehicles/media', fd, {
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
              { currentFileIndex: i + 1, syncTargetLabel: catFolder }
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

        const payload = res.data
        if (Array.isArray(payload?.uploaded) && payload.uploaded.length > 0) {
          uploaded.push(...payload.uploaded)
        }
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          { phase: 'done', percent: 100, loadedBytes: Math.max(item.file.size, 1) },
          { currentFileIndex: i + 1, syncTargetLabel: catFolder }
        )
        onBatchProgress?.(batchState)
        continue
      }

      const sessionErr =
        sessionRes.error || 'Unable to open direct pCloud upload session for large file.'
      batchState = updateBatchItemProgress(
        batchState,
        item.localId,
        { phase: 'error', error: sessionErr },
        { currentFileIndex: i + 1 }
      )
      onBatchProgress?.(batchState)
      errors.push(`${item.file.name}: ${sessionErr}`)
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

  return { uploaded, errors, aborted }
}

export function reportBatchVehicleMediaToast(
  actionLabel: string,
  queuedCount: number,
  result: BatchVehicleMediaUploadResult
): void {
  if (result.aborted) {
    toast.info(`${actionLabel}: upload cancelled (${result.uploaded.length}/${queuedCount} completed).`)
  } else if (result.errors.length > 0 && result.uploaded.length === 0) {
    toast.error(`${actionLabel}, media upload failed: ${result.errors[0]}`)
  } else if (result.errors.length > 0) {
    toast.info(
      `${actionLabel}: uploaded ${result.uploaded.length}/${queuedCount} media file(s) to pCloud. Note: ${result.errors[0]}`
    )
  } else if (result.uploaded.length > 0) {
    toast.success(
      `${actionLabel} & ${result.uploaded.length} media file(s) uploaded directly to pCloud!`
    )
  }
}
