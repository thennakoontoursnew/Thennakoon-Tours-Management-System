'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  Camera,
  Cloud,
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  isPhotoMediaFile,
  isSupportedVehicleMediaFile,
  isVideoMediaFile,
  MAX_VEHICLE_PHOTO_BYTES,
  MAX_VEHICLE_VIDEO_BYTES,
  resolveCategoryForMediaFile,
  sanitizeVehicleFolderSegment,
  VEHICLE_MEDIA_CATEGORIES,
  VEHICLE_MEDIA_CATEGORY_MAP,
  type VehicleMediaCategory,
  type VehicleMediaRecord,
  buildVehicleMediaStreamUrl,
} from '@/lib/fleet/vehicle-media-types'
import type { QueuedVehicleMediaItem } from '@/lib/fleet/vehicle-media-client'
import type { BatchUploadProgressState } from '@/lib/api/upload-with-progress'
import { InlineItemProgressBar, UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface VehicleMediaStagingUploaderProps {
  queuedMedia: QueuedVehicleMediaItem[]
  onChange: React.Dispatch<React.SetStateAction<QueuedVehicleMediaItem[]>>
  vehicleId?: string
  entityFolderPreview?: string | null
  existingMedia?: VehicleMediaRecord[]
  compact?: boolean
  defaultCategory?: VehicleMediaCategory
  uploadProgress?: BatchUploadProgressState | null
  onCancelUpload?: () => void
  onSyncedMedia?: (records: VehicleMediaRecord[]) => void
}

function formatFileSize(bytes?: number | null): string {
  const b = Number(bytes || 0)
  if (b <= 0) return ''
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`
  return `${Math.max(1, Math.round(b / 1024))} KB`
}

export function VehicleMediaStagingUploader({
  queuedMedia,
  onChange,
  vehicleId,
  entityFolderPreview,
  existingMedia = [],
  compact = false,
  defaultCategory = 'raw_photo',
  uploadProgress = null,
  onCancelUpload,
  onSyncedMedia,
}: VehicleMediaStagingUploaderProps) {
  const router = useRouter()
  const [selectedCategory, setSelectedCategory] = useState<VehicleMediaCategory>(defaultCategory)
  const [isDragging, setIsDragging] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [syncingPcloud, setSyncingPcloud] = useState(false)
  const [syncedMediaAdditions, setSyncedMediaAdditions] = useState<VehicleMediaRecord[]>([])

  const combinedExistingMedia =
    syncedMediaAdditions.length > 0
      ? [
          ...syncedMediaAdditions,
          ...existingMedia.filter((m) => !syncedMediaAdditions.some((s) => s.id === m.id)),
        ]
      : existingMedia

  const handleSyncPcloud = async () => {
    if (!vehicleId || syncingPcloud) return
    setSyncingPcloud(true)
    try {
      const res = await apiRequestJson<{
        importedCount?: number
        totalFound?: number
        importedRecords?: VehicleMediaRecord[]
      }>('/api/vehicles/media/sync', 'POST', { vehicleId })

      if (!res.success) {
        toast.error(res.error || 'Failed to scan pCloud folders.')
        return
      }

      const importedCount = Number(res.importedCount || 0)
      const totalFound = Number(res.totalFound || 0)
      const newlyImported = Array.isArray(res.importedRecords) ? res.importedRecords : []

      if (newlyImported.length > 0) {
        setSyncedMediaAdditions((prev) => {
          const seen = new Set(prev.map((p) => p.id))
          return [...newlyImported.filter((n) => !seen.has(n.id)), ...prev]
        })
        onSyncedMedia?.(newlyImported)
      }

      if (importedCount > 0) {
        toast.success(`Synced ${importedCount} new file(s) from pCloud`)
        router.refresh()
      } else if (totalFound > 0) {
        toast.info(`All ${totalFound} pCloud file(s) are already in sync.`)
      } else {
        toast.info('Synced 0 new file(s) — pCloud vehicle media folders are empty.')
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unexpected error scanning pCloud.')
    } finally {
      setSyncingPcloud(false)
    }
  }

  const batchInputRef = useRef<HTMLInputElement>(null)
  const categoryInputRef = useRef<HTMLInputElement>(null)
  const pendingCategoryRef = useRef<VehicleMediaCategory>(defaultCategory)
  const queuedRef = useRef<QueuedVehicleMediaItem[]>(queuedMedia)

  useEffect(() => {
    queuedRef.current = queuedMedia
  }, [queuedMedia])

  useEffect(() => {
    return () => {
      for (const item of queuedRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const folderSegment = sanitizeVehicleFolderSegment(entityFolderPreview || 'Registration_No')
  const activeCfg = VEHICLE_MEDIA_CATEGORY_MAP[selectedCategory]
  const pcloudPreviewPath = `/Thennakoon_Tours_System/Vehicles/${folderSegment}/${activeCfg.pcloudFolder}/`

  const enqueueFiles = (
    fileList: FileList | File[] | null | undefined,
    explicitCategory?: VehicleMediaCategory
  ) => {
    setValidationError(null)
    if (!fileList || fileList.length === 0) return

    const preferred = explicitCategory || selectedCategory
    const accepted: QueuedVehicleMediaItem[] = []
    const rejected: string[] = []

    for (const file of Array.from(fileList)) {
      if (!isSupportedVehicleMediaFile(file)) {
        rejected.push(`${file.name} (unsupported format — use JPG, PNG, WEBP, HEIC, MP4, MOV, or WEBM)`)
        continue
      }

      const isVid = isVideoMediaFile(file)
      const isImg = isPhotoMediaFile(file)

      if (isVid && file.size > MAX_VEHICLE_VIDEO_BYTES) {
        rejected.push(`${file.name} (video exceeds 500 MB limit)`)
        continue
      }
      if (isImg && !isVid && file.size > MAX_VEHICLE_PHOTO_BYTES) {
        rejected.push(`${file.name} (photo exceeds 20 MB limit)`)
        continue
      }

      const resolvedCat = resolveCategoryForMediaFile(file, preferred)
      const previewUrl =
        isImg || isVid ? URL.createObjectURL(file) : null

      accepted.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl,
        media_category: resolvedCat,
        caption: '',
      })
    }

    if (rejected.length > 0) {
      setValidationError(`Skipped: ${rejected.join('; ')}`)
    }
    if (accepted.length > 0) {
      onChange((prev) => [...prev, ...accepted])
    }
  }

  const triggerCategoryPicker = (cat: VehicleMediaCategory) => {
    setSelectedCategory(cat)
    pendingCategoryRef.current = cat
    if (categoryInputRef.current) {
      categoryInputRef.current.accept = VEHICLE_MEDIA_CATEGORY_MAP[cat].acceptAttr
      categoryInputRef.current.value = ''
      categoryInputRef.current.click()
    }
  }

  const updateItem = (localId: string, patch: Partial<QueuedVehicleMediaItem>) => {
    onChange((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    )
  }

  const removeItem = (localId: string) => {
    onChange((prev) => {
      const target = prev.find((i) => i.localId === localId)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((i) => i.localId !== localId)
    })
  }

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/40 ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Camera size={14} className="text-amber-500" />
            <span>Vehicle Photos &amp; Videos (Direct to pCloud · Zero Supabase Quota Used)</span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Attach original photos, watermarked social photos, raw videos, and edited Reels/ads (Photos ≤ 20 MB · Videos ≤ 500 MB).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
          {vehicleId && (
            <button
              type="button"
              onClick={handleSyncPcloud}
              disabled={syncingPcloud}
              title="Scan pCloud vehicle folders and import placed files"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-[11px] font-bold text-sky-700 dark:text-sky-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={11} className={syncingPcloud ? 'animate-spin' : ''} />
              <span>{syncingPcloud ? 'Syncing pCloud...' : 'Sync from pCloud'}</span>
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-600 dark:text-slate-300 max-w-full overflow-hidden">
            <Cloud size={12} className="text-emerald-500 shrink-0" />
            <span className="truncate">{pcloudPreviewPath}</span>
          </div>
        </div>
      </div>

      {/* 4 Category Quick-Attach Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {VEHICLE_MEDIA_CATEGORIES.map((cat) => {
          const queuedCount = queuedMedia.filter((q) => q.media_category === cat.value).length
          const existingCount = combinedExistingMedia.filter((m) => m.media_category === cat.value).length
          const isSelected = selectedCategory === cat.value

          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => triggerCategoryPicker(cat.value)}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                queuedCount > 0
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : isSelected
                  ? 'bg-amber-500/10 border-amber-400 text-amber-700 dark:text-amber-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold truncate">
                  {cat.kind === 'video' ? <Film size={12} /> : <ImageIcon size={12} />}
                  <span className="truncate">{cat.shortLabel}</span>
                </span>
                <Plus size={12} className="shrink-0" />
              </div>
              <div className="mt-1 text-[10px] text-slate-400 font-mono truncate">
                {cat.pcloudFolder}
                {queuedCount > 0 ? ` · +${queuedCount} queued` : ''}
                {existingCount > 0 ? ` · ${existingCount} saved` : ''}
              </div>
            </button>
          )
        })}
      </div>

      <input
        ref={categoryInputRef}
        type="file"
        multiple
        onChange={(e) => {
          enqueueFiles(e.target.files, pendingCategoryRef.current)
          e.target.value = ''
        }}
        className="hidden"
      />

      {validationError && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Multi-File Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          enqueueFiles(e.dataTransfer.files)
        }}
        className={`border-2 border-dashed rounded-xl p-4 transition-colors ${
          isDragging
            ? 'border-amber-500 bg-amber-500/10'
            : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-amber-400'
        }`}
      >
        <input
          ref={batchInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.mp4,.mov,.webm,.m4v,.mkv,.avi,image/*,video/*"
          onChange={(e) => {
            enqueueFiles(e.target.files)
            e.target.value = ''
          }}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => batchInputRef.current?.click()}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Upload size={18} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Drop multiple Photos / Videos here or click to browse
              </p>
              <p className="text-[10px] text-slate-400">
                Direct pCloud transfer to Vehicles/{folderSegment}/{activeCfg.pcloudFolder}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-bold text-slate-400">Default Category:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as VehicleMediaCategory)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
            >
              {VEHICLE_MEDIA_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Staged Media Queue */}
      {queuedMedia.length > 0 && (
        <div className="space-y-2">
          {uploadProgress && (
            <UploadProgressPanel
              progress={uploadProgress}
              onCancel={onCancelUpload}
              compact
            />
          )}

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Staged Media Queue ({queuedMedia.length} file{queuedMedia.length === 1 ? '' : 's'})
            </span>
            <button
              type="button"
              disabled={Boolean(uploadProgress && uploadProgress.phase !== 'done' && uploadProgress.phase !== 'error')}
              onClick={() => {
                for (const item of queuedMedia) {
                  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
                }
                onChange([])
              }}
              className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer disabled:opacity-40"
            >
              Clear Media Queue
            </button>
          </div>

          <div className="space-y-2">
            {queuedMedia.map((item) => {
              const isVid = isVideoMediaFile(item.file)
              const catCfg = VEHICLE_MEDIA_CATEGORY_MAP[item.media_category]
              const itemProg = uploadProgress?.itemStates[item.localId]
              return (
                <div
                  key={item.localId}
                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  {item.previewUrl && !isVid ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-16 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                    />
                  ) : item.previewUrl && isVid ? (
                    <video
                      src={item.previewUrl}
                      muted
                      playsInline
                      className="w-16 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-black"
                    />
                  ) : (
                    <div className="w-16 h-12 rounded-lg bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
                      {isVid ? <Film size={18} /> : <ImageIcon size={18} />}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.file.name}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {formatFileSize(item.file.size)} ·{' '}
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          {catCfg.pcloudFolder}/{item.file.name}
                        </span>
                      </p>
                    </div>

                    <select
                      value={item.media_category}
                      onChange={(e) =>
                        updateItem(item.localId, {
                          media_category: e.target.value as VehicleMediaCategory,
                        })
                      }
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-900 dark:text-white"
                    >
                      {VEHICLE_MEDIA_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => updateItem(item.localId, { caption: e.target.value })}
                        placeholder="Caption (optional)"
                        className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={Boolean(itemProg && (itemProg.phase === 'uploading' || itemProg.phase === 'syncing_pcloud'))}
                        onClick={() => removeItem(item.localId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0 disabled:opacity-40"
                        title="Remove media item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  </div>
                  <InlineItemProgressBar item={itemProg} syncLabel="Synced to pCloud ✓" />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Existing Uploaded Media Summary (Shown on Edit Forms) */}
      {combinedExistingMedia.length > 0 && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
            Existing pCloud Media ({combinedExistingMedia.length} file{combinedExistingMedia.length === 1 ? '' : 's'})
          </span>
          <div className="flex flex-wrap gap-2">
            {combinedExistingMedia.slice(0, 8).map((m) => {
              const cfg = VEHICLE_MEDIA_CATEGORY_MAP[m.media_category]
              const url = buildVehicleMediaStreamUrl(m.pcloud_path, {
                fileId: m.pcloud_file_id,
                fileName: m.file_name,
              })
              return (
                <a
                  key={m.id}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-400 inline-flex items-center gap-1.5 max-w-[220px]"
                >
                  {cfg?.kind === 'video' ? (
                    <Film size={12} className="text-purple-500 shrink-0" />
                  ) : (
                    <ImageIcon size={12} className="text-amber-500 shrink-0" />
                  )}
                  <span className="truncate">{m.file_name}</span>
                </a>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
