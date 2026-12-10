import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  normalizeVehicleMediaCategory,
  resolveCategoryForMediaFile,
  sanitizeVehicleFolderSegment,
  VEHICLE_MEDIA_CATEGORY_MAP,
} from '@/lib/fleet/vehicle-media-types'
import { createPcloudDirectUploadSession } from '@/lib/storage/pcloud-sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const WRITE_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
]

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: WRITE_ROLES })
    if (!auth.ok) return auth.response

    const parsed = await parseJsonBody(request)
    if (!parsed.ok) return parsed.response

    const body = parsed.body
    const vehicleId = String(body.vehicleId || '').trim()
    const fileName = String(body.fileName || '').trim()
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : null
    const rawCategory = String(body.mediaCategory || 'raw_photo').trim()
    const reqRegNumber = typeof body.registrationNumber === 'string' ? body.registrationNumber.trim() : ''

    if (!vehicleId) {
      return jsonErr('vehicleId is required to create a pCloud upload session.', 400)
    }
    if (!fileName) {
      return jsonErr('fileName is required to create a pCloud upload session.', 400)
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
      vehicle.registration_number ||
      reqRegNumber ||
      vehicle.vehicle_code ||
      vehicle.vehicle_name ||
      vehicle.id

    const vehicleSegment = sanitizeVehicleFolderSegment(folderLabel)
    const resolvedCategory = resolveCategoryForMediaFile(
      { name: fileName, type: mimeType },
      normalizeVehicleMediaCategory(rawCategory)
    )
    const cfg = VEHICLE_MEDIA_CATEGORY_MAP[resolvedCategory]
    const subfolder = `Vehicles/${vehicleSegment}/${cfg.pcloudFolder}`

    const session = await createPcloudDirectUploadSession({
      subfolder,
      filename: fileName,
    })

    if (!session.ok) {
      return jsonErr(session.error, 400)
    }

    return jsonOk({
      ...session,
      resolvedCategory,
      categoryFolder: cfg.pcloudFolder,
      vehicleFolderLabel: vehicleSegment,
    })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Unexpected error initializing pCloud upload session.',
      500
    )
  }
}
