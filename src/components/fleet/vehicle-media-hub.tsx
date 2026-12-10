'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Camera,
  Cloud,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Maximize2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  buildVehicleMediaStreamUrl,
  isVideoMediaFile,
  sanitizeVehicleFolderSegment,
  VEHICLE_MEDIA_CATEGORIES,
  VEHICLE_MEDIA_CATEGORY_MAP,
  type VehicleMediaCategory,
  type VehicleMediaRecord,
} from '@/lib/fleet/vehicle-media-types'
import {
  reportBatchVehicleMediaToast,
  revokeQueuedVehicleMediaPreviews,
  uploadQueuedVehicleMediaBatch,
  type QueuedVehicleMediaItem,
} from '@/lib/fleet/vehicle-media-client'
import { VehicleMediaStagingUploader } from '@/components/fleet/vehicle-media-staging-uploader'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import type { BatchUploadProgressState } from '@/lib/api/upload-with-progress'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface LegacyVehiclePhoto {
  id: string
  photo_url?: string | null
  url?: string | null
  caption?: string | null
}

interface VehicleMediaHubProps {
  vehicleId: string
  vehicleRegNo?: string | null
  initialMedia?: VehicleMediaRecord[]
  legacyPhotos?: LegacyVehiclePhoto[]
  canEdit?: boolean
}

function formatSize(bytes?: number | null): string {
  const b = Number(bytes || 0)
  if (b <= 0) return ''
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(b / 1024))} KB`
}

export function VehicleMediaHub({
  vehicleId,
  vehicleRegNo,
  initialMedia = [],
  legacyPhotos = [],
  canEdit = false,
}: VehicleMediaHubProps) {
  const router = useRouter()
  const [mediaList, setMediaList] = useState<VehicleMediaRecord[]>(initialMedia)
  const [activeFilter, setActiveFilter] = useState<'all' | VehicleMediaCategory>('all')
  const [showUploader, setShowUploader] = useState(false)
  const [queuedMedia, setQueuedMedia] = useState<QueuedVehicleMediaItem[]>([])
  const [uploading, setUploading] = useState(false)
  const [syncingPcloud, setSyncingPcloud] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [lightboxItem, setLightboxItem] = useState<VehicleMediaRecord | null>(null)

  const folderSegment = sanitizeVehicleFolderSegment(vehicleRegNo || vehicleId)

  const filteredMedia = useMemo(() => {
    if (activeFilter === 'all') return mediaList
    return mediaList.filter((m) => m.media_category === activeFilter)
  }, [mediaList, activeFilter])

  const counts = useMemo(() => {
    const map: Record<'all' | VehicleMediaCategory, number> = {
      all: mediaList.length,
      raw_photo: 0,
      watermarked_photo: 0,
      raw_video: 0,
      edited_video: 0,
    }
    for (const m of mediaList) {
      if (m.media_category in map) {
        map[m.media_category] += 1
      }
    }
    return map
  }, [mediaList])

  const handleUploadQueued = async () => {
    if (uploading || queuedMedia.length === 0) return
    setUploading(true)
    const count = queuedMedia.length
    const controller = new AbortController()
    abortControllerRef.current = controller
    try {
      const result = await uploadQueuedVehicleMediaBatch({
        vehicleId,
        registrationNumber: vehicleRegNo || undefined,
        queuedMedia,
        signal: controller.signal,
        onBatchProgress: (progress) => {
          setUploadProgress(progress)
        },
      })

      if (result.uploaded.length > 0) {
        setMediaList((prev) => [...result.uploaded, ...prev])
      }

      reportBatchVehicleMediaToast('Upload finished', count, result)
      if (!result.aborted && result.errors.length === 0) {
        revokeQueuedVehicleMediaPreviews(queuedMedia)
        setQueuedMedia([])
        setUploadProgress(null)
        if (result.uploaded.length > 0) {
          setShowUploader(false)
          router.refresh()
        }
      } else if (result.uploaded.length > 0) {
        const uploadedNames = new Set(result.uploaded.map((u) => u.file_name))
        setQueuedMedia((prev) => prev.filter((item) => !uploadedNames.has(item.file.name)))
        router.refresh()
      }
    } finally {
      abortControllerRef.current = null
      setUploading(false)
    }
  }

  const handleSyncFromPcloud = async () => {
    if (syncingPcloud) return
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
        setMediaList((prev) => {
          const seen = new Set(prev.map((m) => m.id))
          const uniqueNew = newlyImported.filter((m) => !seen.has(m.id))
          return [...uniqueNew, ...prev]
        })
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

  const handleDelete = async (item: VehicleMediaRecord) => {
    if (!confirm(`Delete "${item.file_name}" from pCloud (${item.pcloud_path})?`)) return
    setDeletingId(item.id)
    try {
      const res = await apiRequestJson(
        `/api/vehicles/media?id=${encodeURIComponent(item.id)}`,
        'DELETE',
        {}
      )
      if (!res.success) {
        toast.error(res.error || 'Failed to delete media file.')
        return
      }
      setMediaList((prev) => prev.filter((m) => m.id !== item.id))
      if (lightboxItem?.id === item.id) setLightboxItem(null)
      toast.success(`Deleted ${item.file_name}.`)
      router.refresh()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-2">
            <Camera size={15} />
            <span>Vehicle Media Gallery — Photos &amp; Promotional Videos ({mediaList.length})</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
            <Cloud size={12} className="text-emerald-500 shrink-0" />
            <span>100% pCloud-Direct Storage under</span>
            <code className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              /Thennakoon_Tours_System/Vehicles/{folderSegment}/
            </code>
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncFromPcloud}
              disabled={syncingPcloud}
              title="Scan Photos_Original, Photos_Watermarked, Videos_Raw, and Videos_Edited on pCloud"
              className="px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncingPcloud ? 'animate-spin' : ''} />
              <span>{syncingPcloud ? 'Syncing pCloud...' : 'Sync from pCloud'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploader((prev) => !prev)}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
            >
              {showUploader ? <X size={14} /> : <Plus size={14} />}
              <span>{showUploader ? 'Close Uploader' : 'Upload Photos / Videos'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Multi-File pCloud Uploader */}
      {canEdit && showUploader && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <VehicleMediaStagingUploader
            queuedMedia={queuedMedia}
            onChange={setQueuedMedia}
            entityFolderPreview={folderSegment}
            existingMedia={mediaList}
            defaultCategory={activeFilter === 'all' ? 'raw_photo' : activeFilter}
            uploadProgress={uploadProgress}
            onCancelUpload={() => abortControllerRef.current?.abort()}
          />
          {uploadProgress && queuedMedia.length === 0 && (
            <UploadProgressPanel
              progress={uploadProgress}
              onCancel={() => abortControllerRef.current?.abort()}
              compact
            />
          )}
          {queuedMedia.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <span className="text-xs font-semibold text-slate-500">
                {uploading && uploadProgress
                  ? `Transferring File ${uploadProgress.currentFileIndex} of ${uploadProgress.totalFiles} (${uploadProgress.overallPercent}%)...`
                  : `Ready to transfer ${queuedMedia.length} file(s) directly to pCloud (0 KB in Supabase Storage)`}
              </span>
              <button
                type="button"
                disabled={uploading}
                onClick={handleUploadQueued}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Upload size={14} />
                <span>
                  {uploading && uploadProgress
                    ? `Uploading ${uploadProgress.overallPercent}%...`
                    : uploading
                      ? 'Uploading to pCloud...'
                      : `Upload ${queuedMedia.length} File${queuedMedia.length === 1 ? '' : 's'} to pCloud`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5 Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeFilter === 'all'
              ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          All Media ({counts.all})
        </button>
        {VEHICLE_MEDIA_CATEGORIES.map((cat) => (
          <button
            key={cat.value}
            type="button"
            onClick={() => setActiveFilter(cat.value)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
              activeFilter === cat.value
                ? 'bg-amber-400 text-slate-950 shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {cat.kind === 'video' ? <Film size={12} /> : <ImageIcon size={12} />}
            <span>
              {cat.shortLabel} ({counts[cat.value]})
            </span>
          </button>
        ))}
      </div>

      {/* Media Grid */}
      {filteredMedia.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMedia.map((item) => {
            const catCfg = VEHICLE_MEDIA_CATEGORY_MAP[item.media_category]
            const isVideo =
              catCfg?.kind === 'video' ||
              isVideoMediaFile({ name: item.file_name, type: item.mime_type })
            const streamUrl = buildVehicleMediaStreamUrl(item.pcloud_path, {
              fileId: item.pcloud_file_id,
              fileName: item.file_name,
            })
            const downloadUrl = buildVehicleMediaStreamUrl(item.pcloud_path, {
              fileId: item.pcloud_file_id,
              fileName: item.file_name,
              download: true,
            })

            return (
              <div
                key={item.id}
                className="group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/40 flex flex-col shadow-2xs"
              >
                <div className="relative aspect-video bg-slate-950/5 dark:bg-slate-950 overflow-hidden">
                  {isVideo ? (
                    <video
                      src={streamUrl}
                      controls
                      preload="metadata"
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={streamUrl}
                        alt={item.caption || item.file_name}
                        loading="lazy"
                        onClick={() => setLightboxItem(item)}
                        className="w-full h-full object-cover cursor-pointer group-hover:scale-[1.02] transition-transform"
                      />
                      <button
                        type="button"
                        onClick={() => setLightboxItem(item)}
                        className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-slate-950/70 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        title="Open Lightbox"
                      >
                        <Maximize2 size={13} />
                      </button>
                    </>
                  )}

                  <span
                    className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold backdrop-blur-xs ${
                      isVideo
                        ? 'bg-purple-600/85 text-white'
                        : item.media_category === 'watermarked_photo'
                        ? 'bg-emerald-600/85 text-white'
                        : 'bg-slate-900/75 text-white'
                    }`}
                  >
                    {catCfg?.shortLabel || item.media_category}
                  </span>
                </div>

                <div className="p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {item.caption || item.file_name}
                    </p>
                    <p className="text-[10px] text-slate-400 font-mono truncate">
                      {catCfg?.pcloudFolder} {item.file_size ? `• ${formatSize(item.file_size)}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={downloadUrl}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-500/10"
                      title="Download original from pCloud"
                    >
                      <Download size={14} />
                    </a>
                    {item.pcloud_public_link && (
                      <a
                        href={item.pcloud_public_link}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-500 hover:bg-blue-500/10"
                        title="Open pCloud link"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                        title="Delete from pCloud & gallery"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
          <Camera size={28} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {activeFilter === 'all'
              ? 'No photos or promotional videos uploaded yet for this vehicle.'
              : `No files in ${VEHICLE_MEDIA_CATEGORY_MAP[activeFilter].label} yet.`}
          </p>
          {canEdit && !showUploader && (
            <button
              type="button"
              onClick={() => setShowUploader(true)}
              className="text-xs font-bold text-amber-500 hover:underline cursor-pointer"
            >
              + Upload directly to pCloud now
            </button>
          )}
        </div>
      )}

      {/* Legacy vehicle_photos fallback if present */}
      {legacyPhotos.length > 0 && activeFilter === 'all' && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Legacy Photos ({legacyPhotos.length})
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {legacyPhotos.map((photo) => {
              const url = String(photo.photo_url || photo.url || '')
              if (!url) return null
              return (
                <a
                  key={String(photo.id)}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 aspect-video"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={String(photo.caption || 'Vehicle photo')}
                    className="w-full h-full object-cover"
                  />
                </a>
              )
            })}
          </div>
        </div>
      )}

      {/* Interactive Lightbox Modal */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {lightboxItem.caption || lightboxItem.file_name}
                </p>
                <p className="text-[10px] font-mono text-slate-400 truncate">
                  {lightboxItem.pcloud_path}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildVehicleMediaStreamUrl(lightboxItem.pcloud_path, {
                    fileId: lightboxItem.pcloud_file_id,
                    fileName: lightboxItem.file_name,
                    download: true,
                  })}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1"
                >
                  <Download size={13} />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="bg-black flex items-center justify-center max-h-[75vh] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={buildVehicleMediaStreamUrl(lightboxItem.pcloud_path, {
                  fileId: lightboxItem.pcloud_file_id,
                  fileName: lightboxItem.file_name,
                })}
                alt={lightboxItem.caption || lightboxItem.file_name}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
