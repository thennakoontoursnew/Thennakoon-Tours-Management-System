import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  isPhotoMediaFile,
  isSupportedVehicleMediaFile,
  isVideoMediaFile,
  MAX_VEHICLE_PHOTO_BYTES,
  MAX_VEHICLE_VIDEO_BYTES,
  normalizeVehicleMediaCategory,
  resolveCategoryForMediaFile,
  VEHICLE_MEDIA_CATEGORY_MAP,
  type VehicleMediaRecord,
} from '@/lib/fleet/vehicle-media-types'
import {
  deletePcloudFile,
  resolvePcloudRootFolder,
  tryGetPcloudPublicLink,
  uploadVehicleMediaToPcloud,
} from '@/lib/storage/pcloud-sync'
import { revalidatePath } from 'next/cache'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const READ_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
  'viewer',
  'driver',
]

const WRITE_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
]

function sanitizeMediaFilename(raw: string): string {
  const base = (raw || '').split(/[\\/]/).pop()?.trim() || ''
  const cleaned = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : `media_${Date.now()}.bin`
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: READ_ROLES })
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const vehicleId = url.searchParams.get('vehicleId')?.trim() || ''
    const category = url.searchParams.get('category')?.trim() || ''

    if (!vehicleId) {
      return jsonErr('vehicleId query parameter is required.', 400)
    }

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase
    let query = db
      .from('vehicle_media')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('created_at', { ascending: false })

    if (category && category !== 'all') {
      query = query.eq('media_category', normalizeVehicleMediaCategory(category))
    }

    const { data, error } = await query
    if (error) {
      if (/relation|vehicle_media|does not exist|PGRST205/i.test(error.message || '')) {
        return jsonOk({ data: [], migrationPending: true })
      }
      return jsonErr(`Failed to load vehicle media: ${error.message}`, 400)
    }

    return jsonOk({ data: data || [] })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected error fetching vehicle media.', 500)
  }
}

interface DirectMediaMetadataInput {
  vehicleId?: string
  vehicle_id?: string
  mediaCategory?: string
  media_category?: string
  fileName?: string
  file_name?: string
  mimeType?: string | null
  mime_type?: string | null
  fileSize?: number | null
  file_size?: number | null
  pcloudFileId?: string | number | null
  pcloud_file_id?: string | number | null
  pcloudPath?: string | null
  pcloud_path?: string | null
  caption?: string | null
}

async function registerDirectUploadedMedia(params: {
  request: Request
  userId: string
  supabase: SupabaseClient
}) {
  const parsed = await parseJsonBody(params.request)
  if (!parsed.ok) return parsed.response

  const body = parsed.body as DirectMediaMetadataInput
  const vehicleId = String(body.vehicleId || body.vehicle_id || '').trim()
  const rawFileName = String(body.fileName || body.file_name || '').trim()
  const rawPcloudPath = String(body.pcloudPath || body.pcloud_path || '').trim()
  const rawFileId = body.pcloudFileId ?? body.pcloud_file_id
  const pcloudFileId = rawFileId !== undefined && rawFileId !== null && String(rawFileId).trim() !== ''
    ? String(rawFileId).trim()
    : null
  const mimeType = (body.mimeType ?? body.mime_type ?? null) || null
  const fileSizeRaw = body.fileSize ?? body.file_size
  const fileSize = typeof fileSizeRaw === 'number' && Number.isFinite(fileSizeRaw) ? fileSizeRaw : null
  const captionRaw = body.caption
  const caption = typeof captionRaw === 'string' && captionRaw.trim().length > 0 ? captionRaw.trim() : null

  if (!vehicleId) return jsonErr('Target vehicleId is required.', 400)
  if (!rawFileName) return jsonErr('fileName is required.', 400)
  if (!rawPcloudPath) return jsonErr('pcloudPath is required.', 400)

  const rootFolder = resolvePcloudRootFolder()
  if (
    !rawPcloudPath.startsWith(`${rootFolder}/`) ||
    rawPcloudPath.includes('..') ||
    rawPcloudPath.includes('\\')
  ) {
    return jsonErr('Invalid pCloud path outside system root folder.', 403)
  }

  const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : params.supabase
  const { data: vehicle, error: vehErr } = await db
    .from('vehicles')
    .select('id, registration_number, vehicle_code, vehicle_name')
    .eq('id', vehicleId)
    .maybeSingle()

  if (vehErr || !vehicle) {
    return jsonErr('Target vehicle not found.', 404)
  }

  const targetCategory = resolveCategoryForMediaFile(
    { name: rawFileName, type: mimeType },
    normalizeVehicleMediaCategory(String(body.mediaCategory || body.media_category || 'raw_photo').trim())
  )
  const safeFilename = sanitizeMediaFilename(rawFileName)

  // Return existing row cleanly if already registered (idempotent retries)
  const { data: existingRows } = await db
    .from('vehicle_media')
    .select('*')
    .eq('vehicle_id', vehicleId)

  const duplicate = (existingRows || []).find(
    (row) =>
      (pcloudFileId && row.pcloud_file_id && String(row.pcloud_file_id) === pcloudFileId) ||
      (row.pcloud_path && row.pcloud_path.toLowerCase() === rawPcloudPath.toLowerCase())
  )
  if (duplicate) {
    return jsonOk({ uploaded: [duplicate as VehicleMediaRecord], errors: [] }, 200)
  }

  const publicLink = await tryGetPcloudPublicLink({
    fileId: pcloudFileId,
    path: rawPcloudPath,
  }).catch(() => null)

  const { data: inserted, error: insertErr } = await db
    .from('vehicle_media')
    .insert({
      vehicle_id: vehicleId,
      media_category: targetCategory,
      file_name: safeFilename,
      mime_type: mimeType,
      file_size: fileSize,
      pcloud_file_id: pcloudFileId,
      pcloud_path: rawPcloudPath,
      pcloud_public_link: publicLink,
      caption,
      uploaded_by: params.userId,
    })
    .select()
    .single()

  if (insertErr || !inserted) {
    return jsonErr(`Failed to register vehicle media metadata: ${insertErr?.message || 'Insert failed'}`, 400)
  }

  const vehicleFolderLabel =
    vehicle.registration_number || vehicle.vehicle_code || vehicle.vehicle_name || vehicle.id
  try {
    await params.supabase.rpc('log_audit_action_internal', {
      p_action: 'VEHICLE_MEDIA_UPLOADED',
      p_entity_type: 'vehicle',
      p_entity_id: vehicleId,
      p_description: `Uploaded ${safeFilename} directly to pCloud (${targetCategory}) for ${vehicleFolderLabel}`,
      p_metadata: {
        count: 1,
        categories: [targetCategory],
        pcloud_paths: [rawPcloudPath],
      },
    })
  } catch {
    // non-fatal
  }

  revalidatePath(`/dashboard/vehicles/${vehicleId}`)
  revalidatePath('/dashboard/vehicles')

  return jsonOk({ uploaded: [inserted as VehicleMediaRecord], errors: [] }, 201)
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: WRITE_ROLES })
    if (!auth.ok) return auth.response

    const contentType = request.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      return await registerDirectUploadedMedia({
        request,
        userId: auth.user.id,
        supabase: auth.supabase,
      })
    }

    if (!contentType.includes('multipart/form-data')) {
      return jsonErr('Multipart form data or JSON metadata payload is required.', 400)
    }

    const fd = await request.formData()
    const vehicleId = String(fd.get('vehicleId') || fd.get('vehicle_id') || '').trim()
    if (!vehicleId) {
      return jsonErr('Target vehicleId is required.', 400)
    }

    const preferredCategory = normalizeVehicleMediaCategory(
      String(fd.get('media_category') || 'raw_photo').trim()
    )
    const captionRaw = fd.get('caption')
    const caption =
      typeof captionRaw === 'string' && captionRaw.trim().length > 0 ? captionRaw.trim() : null

    const files: File[] = []
    for (const key of ['files', 'file']) {
      for (const entry of fd.getAll(key)) {
        if (entry && typeof entry !== 'string' && entry.size > 0) {
          files.push(entry)
        }
      }
    }

    if (files.length === 0) {
      return jsonErr('Please select at least one photo or video file to upload.', 400)
    }

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase

    const { data: vehicle, error: vehErr } = await db
      .from('vehicles')
      .select('id, registration_number, vehicle_code, vehicle_name')
      .eq('id', vehicleId)
      .maybeSingle()

    if (vehErr || !vehicle) {
      return jsonErr('Target vehicle not found.', 404)
    }

    const vehicleFolderLabel =
      vehicle.registration_number || vehicle.vehicle_code || vehicle.vehicle_name || vehicle.id

    const uploadedRecords: VehicleMediaRecord[] = []
    const errors: string[] = []

    for (const file of files) {
      if (!isSupportedVehicleMediaFile(file)) {
        errors.push(`${file.name}: Unsupported file format. Allowed: JPG, PNG, WEBP, HEIC, MP4, MOV, WEBM, MKV, AVI.`)
        continue
      }

      const targetCategory = resolveCategoryForMediaFile(file, preferredCategory)
      const cfg = VEHICLE_MEDIA_CATEGORY_MAP[targetCategory]
      const isVideo = isVideoMediaFile(file)
      const isPhoto = isPhotoMediaFile(file)

      if (isVideo && file.size > MAX_VEHICLE_VIDEO_BYTES) {
        errors.push(`${file.name}: Video exceeds maximum 500 MB upload limit.`)
        continue
      }
      if (isPhoto && !isVideo && file.size > MAX_VEHICLE_PHOTO_BYTES) {
        errors.push(`${file.name}: Photo exceeds maximum 20 MB upload limit.`)
        continue
      }

      const buffer = Buffer.from(await file.arrayBuffer())
      const safeFilename = sanitizeMediaFilename(file.name)

      // 100% pCloud-Direct upload — ZERO Supabase Storage bucket usage
      const pcloudRes = await uploadVehicleMediaToPcloud({
        buffer,
        filename: safeFilename,
        vehicleFolderLabel,
        categorySubfolder: cfg.pcloudFolder,
        contentType: file.type || undefined,
      })

      if (!pcloudRes.synced || !pcloudRes.path) {
        errors.push(`${file.name}: ${pcloudRes.error || 'Failed to upload directly to pCloud.'}`)
        continue
      }

      const { data: inserted, error: insertErr } = await db
        .from('vehicle_media')
        .insert({
          vehicle_id: vehicleId,
          media_category: targetCategory,
          file_name: safeFilename,
          mime_type: file.type || null,
          file_size: file.size,
          pcloud_file_id: pcloudRes.fileId !== undefined ? String(pcloudRes.fileId) : null,
          pcloud_path: pcloudRes.path,
          pcloud_public_link: pcloudRes.publicLink || null,
          caption,
          uploaded_by: auth.user.id,
        })
        .select()
        .single()

      if (insertErr || !inserted) {
        errors.push(`${file.name}: Uploaded to pCloud (${pcloudRes.path}), DB metadata error: ${insertErr?.message || 'Insert failed'}`)
        continue
      }

      uploadedRecords.push(inserted as VehicleMediaRecord)
    }

    if (uploadedRecords.length === 0) {
      return jsonErr(errors[0] || 'Failed to upload media files to pCloud.', 400)
    }

    try {
      await auth.supabase.rpc('log_audit_action_internal', {
        p_action: 'VEHICLE_MEDIA_UPLOADED',
        p_entity_type: 'vehicle',
        p_entity_id: vehicleId,
        p_description: `Uploaded ${uploadedRecords.length} media file(s) directly to pCloud for ${vehicleFolderLabel}`,
        p_metadata: {
          count: uploadedRecords.length,
          categories: Array.from(new Set(uploadedRecords.map((r) => r.media_category))),
          pcloud_paths: uploadedRecords.map((r) => r.pcloud_path),
        },
      })
    } catch {
      // non-fatal audit log failure
    }

    revalidatePath(`/dashboard/vehicles/${vehicleId}`)
    revalidatePath('/dashboard/vehicles')

    return jsonOk(
      {
        uploaded: uploadedRecords,
        errors,
      },
      201
    )
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error uploading vehicle media.', 500)
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: WRITE_ROLES })
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const id = url.searchParams.get('id')?.trim() || ''

    if (!id) {
      return jsonErr('Media record id is required.', 400)
    }

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase
    const { data: existing, error: fetchErr } = await db
      .from('vehicle_media')
      .select('id, vehicle_id, file_name, pcloud_file_id, pcloud_path')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr || !existing) {
      return jsonErr('Media record not found.', 404)
    }

    const pcloudDeleteRes = await deletePcloudFile({
      fileId: existing.pcloud_file_id,
      path: existing.pcloud_path,
    }).catch(() => ({ ok: false, error: 'Remote pCloud file cleanup skipped.' }))

    const { error: delErr } = await db.from('vehicle_media').delete().eq('id', id)
    if (delErr) {
      return jsonErr(`Failed to delete media metadata: ${delErr.message}`, 400)
    }

    try {
      await auth.supabase.rpc('log_audit_action_internal', {
        p_action: 'VEHICLE_MEDIA_DELETED',
        p_entity_type: 'vehicle',
        p_entity_id: existing.vehicle_id,
        p_description: `Removed media file ${existing.file_name} (${existing.pcloud_path})`,
        p_metadata: { media_id: id, pcloud_deleted: pcloudDeleteRes.ok },
      })
    } catch {
      // non-fatal
    }

    revalidatePath(`/dashboard/vehicles/${existing.vehicle_id}`)
    return jsonOk({ deletedId: id, pcloudDeleted: pcloudDeleteRes.ok })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Failed to delete vehicle media.', 500)
  }
}
