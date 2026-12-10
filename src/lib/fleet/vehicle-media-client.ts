'use client'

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

/**
 * Sequentially uploads photos & videos through `/api/vehicles/media` straight to pCloud.
 * Emits real-time XHR byte progress (`0%–92%`) + server-to-pCloud sync phase (`95%–100%`).
 */
export async function uploadQueuedVehicleMediaBatch(params: {
  vehicleId: string
  queuedMedia: QueuedVehicleMediaItem[]
  onFileProgress?: (index: number, total: number, fileName: string) => void
  onBatchProgress?: (progress: BatchUploadProgressState) => void
  syncTargetLabel?: string
  signal?: AbortSignal
}): Promise<BatchVehicleMediaUploadResult> {
  const { vehicleId, queuedMedia, onFileProgress, onBatchProgress, syncTargetLabel, signal } = params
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
    const catFolder = VEHICLE_MEDIA_CATEGORY_MAP[item.media_category]?.pcloudFolder || syncTargetLabel || 'pCloud'
    onFileProgress?.(i + 1, queuedMedia.length, item.file.name)

    batchState = updateBatchItemProgress(
      batchState,
      item.localId,
      { phase: 'uploading', percent: 0, loadedBytes: 0 },
      { currentFileIndex: i + 1, syncTargetLabel: catFolder }
    )
    onBatchProgress?.(batchState)

    try {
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
      if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
        errors.push(...payload.errors)
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          { phase: 'error', error: payload.errors[0] },
          { currentFileIndex: i + 1 }
        )
      } else {
        batchState = updateBatchItemProgress(
          batchState,
          item.localId,
          { phase: 'done', percent: 100, loadedBytes: Math.max(item.file.size, 1) },
          { currentFileIndex: i + 1, syncTargetLabel: catFolder }
        )
      }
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
