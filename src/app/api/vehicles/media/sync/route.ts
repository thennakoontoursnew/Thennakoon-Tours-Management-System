import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  isPhotoMediaFile,
  isVideoMediaFile,
  sanitizeVehicleFolderSegment,
  VEHICLE_MEDIA_CATEGORIES,
  type VehicleMediaCategory,
  type VehicleMediaRecord,
} from '@/lib/fleet/vehicle-media-types'
import { listPcloudFolderContents, resolvePcloudRootFolder } from '@/lib/storage/pcloud-sync'
import { revalidatePath } from 'next/cache'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const WRITE_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
]

function inferMediaMimeType(filename: string, rawContentType?: string | null): string | null {
  if (rawContentType && rawContentType.includes('/')) return rawContentType
  const ext = (filename.split('.').pop() || '').toLowerCase()
  const mimeMap: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    m4v: 'video/x-m4v',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
  }
  return mimeMap[ext] || null
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: WRITE_ROLES })
    if (!auth.ok) return auth.response

    const parsed = await parseJsonBody(request)
    if (!parsed.ok) return parsed.response

    const vehicleId = String(parsed.body.vehicleId || '').trim()
    if (!vehicleId) {
      return jsonErr('vehicleId is required to sync vehicle media from pCloud.', 400)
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

    const folderLabel =
      vehicle.registration_number || vehicle.vehicle_code || vehicle.vehicle_name || vehicle.id
    const canonicalSegment = sanitizeVehicleFolderSegment(folderLabel)
    const rootFolder = resolvePcloudRootFolder()
    const baseFolderPath = `${rootFolder}/Vehicles/${canonicalSegment}`

    // Scan all 4 canonical media subfolders in parallel
    const scanResults = await Promise.all(
      VEHICLE_MEDIA_CATEGORIES.map(async (cat) => {
        const res = await listPcloudFolderContents(`${baseFolderPath}/${cat.pcloudFolder}`)
        return { category: cat, res }
      })
    )

    const failedScan = scanResults.find((item) => !item.res.ok)
    if (failedScan) {
      return jsonErr(failedScan.res.error || 'Failed to read pCloud vehicle media folders.', 400)
    }

    const { data: existingRows, error: existingErr } = await db
      .from('vehicle_media')
      .select('id, pcloud_file_id, pcloud_path')
      .eq('vehicle_id', vehicleId)

    if (existingErr) {
      return jsonErr(`Failed to check existing media records: ${existingErr.message}`, 400)
    }

    const existingIds = new Set<string>()
    const existingPaths = new Set<string>()
    for (const row of existingRows || []) {
      if (row.pcloud_file_id) existingIds.add(String(row.pcloud_file_id))
      if (row.pcloud_path) existingPaths.add(String(row.pcloud_path).toLowerCase())
    }

    let totalFound = 0
    const pendingInserts: Array<{
      vehicle_id: string
      media_category: VehicleMediaCategory
      file_name: string
      mime_type: string | null
      file_size: number
      pcloud_file_id: string
      pcloud_path: string
      uploaded_by: string
    }> = []

    for (const { category, res } of scanResults) {
      for (const file of res.files) {
        const isPhoto = isPhotoMediaFile({ name: file.name, type: file.contentType })
        const isVideo = isVideoMediaFile({ name: file.name, type: file.contentType })
        if (category.kind === 'photo' && !isPhoto) continue
        if (category.kind === 'video' && (!isVideo || isPhoto)) continue

        totalFound += 1

        if (existingIds.has(file.fileId) || existingPaths.has(file.path.toLowerCase())) {
          continue
        }

        existingIds.add(file.fileId)
        existingPaths.add(file.path.toLowerCase())

        pendingInserts.push({
          vehicle_id: vehicleId,
          media_category: category.value,
          file_name: file.name,
          mime_type: inferMediaMimeType(file.name, file.contentType),
          file_size: file.size || 0,
          pcloud_file_id: file.fileId,
          pcloud_path: file.path,
          uploaded_by: auth.user.id,
        })
      }
    }

    let importedRecords: VehicleMediaRecord[] = []
    if (pendingInserts.length > 0) {
      const { data: inserted, error: insertErr } = await db
        .from('vehicle_media')
        .insert(pendingInserts)
        .select()

      if (insertErr) {
        return jsonErr(`Failed to import discovered pCloud files: ${insertErr.message}`, 400)
      }
      importedRecords = (inserted || []) as VehicleMediaRecord[]

      try {
        await auth.supabase.rpc('log_audit_action_internal', {
          p_action: 'VEHICLE_MEDIA_PCLOUD_SYNC',
          p_entity_type: 'vehicle',
          p_entity_id: vehicleId,
          p_description: `Synced ${importedRecords.length} new media file(s) from pCloud folder (${baseFolderPath})`,
          p_metadata: {
            importedCount: importedRecords.length,
            totalFound,
            pcloud_paths: importedRecords.map((r) => r.pcloud_path),
          },
        })
      } catch {
        // non-fatal
      }
    }

    revalidatePath(`/dashboard/vehicles/${vehicleId}`)
    revalidatePath('/dashboard/vehicles')

    return jsonOk({
      importedCount: importedRecords.length,
      totalFound,
      importedRecords,
      folderPath: baseFolderPath,
    })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Unexpected error syncing vehicle media from pCloud.',
      500
    )
  }
}
