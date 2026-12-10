export type VehicleMediaCategory =
  | 'raw_photo'
  | 'watermarked_photo'
  | 'raw_video'
  | 'edited_video'

export type VehicleMediaKind = 'photo' | 'video'

export interface VehicleMediaCategoryConfig {
  value: VehicleMediaCategory
  label: string
  shortLabel: string
  description: string
  pcloudFolder: 'Photos_Original' | 'Photos_Watermarked' | 'Videos_Raw' | 'Videos_Edited'
  kind: VehicleMediaKind
  maxBytes: number
  acceptAttr: string
}

export const MAX_VEHICLE_PHOTO_BYTES = 20 * 1024 * 1024 // 20 MB
export const MAX_VEHICLE_VIDEO_BYTES = 500 * 1024 * 1024 // 500 MB (direct browser-to-pCloud upload)

export const VEHICLE_MEDIA_CATEGORIES: VehicleMediaCategoryConfig[] = [
  {
    value: 'raw_photo',
    label: 'Original Photos',
    shortLabel: 'Original Photos',
    description: 'Unedited original camera/phone shots',
    pcloudFolder: 'Photos_Original',
    kind: 'photo',
    maxBytes: MAX_VEHICLE_PHOTO_BYTES,
    acceptAttr: '.jpg,.jpeg,.png,.webp,.heic,.heif,image/*',
  },
  {
    value: 'watermarked_photo',
    label: 'Watermarked Photos',
    shortLabel: 'Watermarked',
    description: 'Branded photos ready to post & share with clients',
    pcloudFolder: 'Photos_Watermarked',
    kind: 'photo',
    maxBytes: MAX_VEHICLE_PHOTO_BYTES,
    acceptAttr: '.jpg,.jpeg,.png,.webp,.heic,.heif,image/*',
  },
  {
    value: 'raw_video',
    label: 'Raw Videos',
    shortLabel: 'Raw Videos',
    description: 'Unedited walkaround & interior footage (.mp4, .mov, .webm)',
    pcloudFolder: 'Videos_Raw',
    kind: 'video',
    maxBytes: MAX_VEHICLE_VIDEO_BYTES,
    acceptAttr: '.mp4,.mov,.webm,.m4v,.mkv,.avi,video/*',
  },
  {
    value: 'edited_video',
    label: 'Edited Promotional Videos',
    shortLabel: 'Edited Videos',
    description: 'Finished Reels, TikToks & promotional ads',
    pcloudFolder: 'Videos_Edited',
    kind: 'video',
    maxBytes: MAX_VEHICLE_VIDEO_BYTES,
    acceptAttr: '.mp4,.mov,.webm,.m4v,.mkv,.avi,video/*',
  },
]

export const VEHICLE_MEDIA_CATEGORY_MAP: Record<
  VehicleMediaCategory,
  VehicleMediaCategoryConfig
> = VEHICLE_MEDIA_CATEGORIES.reduce(
  (acc, cfg) => {
    acc[cfg.value] = cfg
    return acc
  },
  {} as Record<VehicleMediaCategory, VehicleMediaCategoryConfig>
)

export const ALLOWED_VEHICLE_PHOTO_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
])

export const ALLOWED_VEHICLE_VIDEO_EXTENSIONS = new Set([
  'mp4',
  'mov',
  'webm',
  'm4v',
  'mkv',
  'avi',
])

export function isPhotoMediaFile(file: { name?: string | null; type?: string | null }): boolean {
  const mime = (file.type || '').toLowerCase()
  if (mime.startsWith('image/')) return true
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || ''
  return ALLOWED_VEHICLE_PHOTO_EXTENSIONS.has(ext)
}

export function isVideoMediaFile(file: { name?: string | null; type?: string | null }): boolean {
  const mime = (file.type || '').toLowerCase()
  if (mime.startsWith('video/')) return true
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || ''
  return ALLOWED_VEHICLE_VIDEO_EXTENSIONS.has(ext)
}

export function isSupportedVehicleMediaFile(file: {
  name?: string | null
  type?: string | null
}): boolean {
  return isPhotoMediaFile(file) || isVideoMediaFile(file)
}

export function normalizeVehicleMediaCategory(raw?: string | null): VehicleMediaCategory {
  if (
    raw === 'raw_photo' ||
    raw === 'watermarked_photo' ||
    raw === 'raw_video' ||
    raw === 'edited_video'
  ) {
    return raw
  }
  return 'raw_photo'
}

export function resolveCategoryForMediaFile(
  file: { name?: string | null; type?: string | null },
  preferredCategory: VehicleMediaCategory
): VehicleMediaCategory {
  const isVid = isVideoMediaFile(file)
  const isImg = isPhotoMediaFile(file)
  const name = file.name || ''

  if (isVid && VEHICLE_MEDIA_CATEGORY_MAP[preferredCategory].kind !== 'video') {
    return /edit|reel|tiktok|promo|ad|final/i.test(name) ? 'edited_video' : 'raw_video'
  }
  if (isImg && VEHICLE_MEDIA_CATEGORY_MAP[preferredCategory].kind !== 'photo') {
    return /watermark|wm|brand|logo|post/i.test(name) ? 'watermarked_photo' : 'raw_photo'
  }
  return preferredCategory
}

export function sanitizeVehicleFolderSegment(raw?: string | null): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'Vehicle'
}

export function buildVehicleMediaStreamUrl(
  pcloudPath: string,
  options?: { download?: boolean; fileName?: string | null; fileId?: string | null }
): string {
  const params = new URLSearchParams()
  params.set('path', pcloudPath)
  if (options?.fileId) params.set('fileId', options.fileId)
  if (options?.fileName) params.set('name', options.fileName)
  if (options?.download) params.set('download', '1')
  return `/api/pcloud/file?${params.toString()}`
}

export interface VehicleMediaRecord {
  id: string
  vehicle_id: string
  media_category: VehicleMediaCategory
  file_name: string
  mime_type?: string | null
  file_size?: number | null
  pcloud_file_id?: string | null
  pcloud_path: string
  pcloud_public_link?: string | null
  caption?: string | null
  display_order?: number | null
  uploaded_by?: string | null
  created_at?: string | null
}
