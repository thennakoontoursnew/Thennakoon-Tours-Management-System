'use client'

import { apiUploadFormData } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'
import type {
  VehicleMediaCategory,
  VehicleMediaRecord,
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
}

/**
 * Sequentially uploads photos & videos through `/api/vehicles/media` straight to pCloud.
 * Sequential execution ensures reliable folder creation and avoids saturating connections on large videos.
 */
export async function uploadQueuedVehicleMediaBatch(params: {
  vehicleId: string
  queuedMedia: QueuedVehicleMediaItem[]
  onFileProgress?: (index: number, total: number, fileName: string) => void
}): Promise<BatchVehicleMediaUploadResult> {
  const { vehicleId, queuedMedia, onFileProgress } = params
  const uploaded: VehicleMediaRecord[] = []
  const errors: string[] = []

  for (let i = 0; i < queuedMedia.length; i += 1) {
    const item = queuedMedia[i]
    onFileProgress?.(i + 1, queuedMedia.length, item.file.name)

    try {
      const fd = new FormData()
      fd.append('vehicleId', vehicleId)
      fd.append('media_category', item.media_category)
      if (item.caption.trim()) {
        fd.append('caption', item.caption.trim())
      }
      fd.append('file', item.file)

      const res = await apiUploadFormData<{
        uploaded?: VehicleMediaRecord[]
        errors?: string[]
      }>('/api/vehicles/media', fd, 'POST')

      if (!res.success) {
        errors.push(`${item.file.name}: ${res.error || 'Upload failed'}`)
        continue
      }

      if (Array.isArray(res.uploaded) && res.uploaded.length > 0) {
        uploaded.push(...res.uploaded)
      }
      if (Array.isArray(res.errors) && res.errors.length > 0) {
        errors.push(...res.errors)
      }
    } catch (err: unknown) {
      errors.push(`${item.file.name}: ${err instanceof Error ? err.message : 'Upload failed'}`)
    }
  }

  return { uploaded, errors }
}

export function reportBatchVehicleMediaToast(
  actionLabel: string,
  queuedCount: number,
  result: BatchVehicleMediaUploadResult
): void {
  if (result.errors.length > 0 && result.uploaded.length === 0) {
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
