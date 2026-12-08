import { NextRequest } from 'next/server'
import { jsonErr, jsonOk, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { computeVehicleAvailabilityMap, normalizeDateYmd } from '@/lib/fleet/vehicle-availability'
import { fetchBlockingIntervalsFromDb } from '@/lib/fleet/vehicle-availability-server'

const AVAILABILITY_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
]

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: AVAILABILITY_ROLES })
    if (!auth.ok) return auth.response

    const { searchParams } = new URL(request.url)
    const startDate = normalizeDateYmd(searchParams.get('start'))
    const endDate = normalizeDateYmd(searchParams.get('end'))
    const excludeBookingId = searchParams.get('excludeBookingId')?.trim() || null
    const excludeQuotationId = searchParams.get('excludeQuotationId')?.trim() || null

    if (!startDate || !endDate) {
      return jsonErr('Both start and end dates (YYYY-MM-DD) are required.', 400)
    }

    if (endDate < startDate) {
      return jsonErr('End date cannot be earlier than start date.', 400)
    }

    const [{ data: vehicles }, existingQuotationItemsRes, blockingIntervals] = await Promise.all([
      auth.supabase
        .from('vehicles')
        .select('id, vehicle_name, registration_number, status')
        .eq('is_archived', false)
        .order('vehicle_name'),
      excludeQuotationId
        ? auth.supabase
            .from('quotation_items')
            .select('vehicle_id')
            .eq('quotation_id', excludeQuotationId)
        : Promise.resolve({ data: [] as Array<{ vehicle_id: string | null }> }),
      fetchBlockingIntervalsFromDb(auth.supabase, {
        startDate,
        endDate,
        excludeBookingId,
        excludeQuotationId,
      }),
    ])

    const allowedVehicleIds = ((existingQuotationItemsRes.data || []) as Array<{ vehicle_id: string | null }>)
      .map((row) => row.vehicle_id)
      .filter((id): id is string => Boolean(id))

    const availabilityMap = computeVehicleAvailabilityMap({
      vehicles: (vehicles || []) as Array<{
        id: string
        status?: string | null
        vehicle_name?: string | null
        registration_number?: string | null
      }>,
      blockingIntervals,
      startDate,
      endDate,
      excludeBookingId,
      excludeQuotationId,
      allowedVehicleIds,
    })

    const availableVehicleIds = Object.values(availabilityMap)
      .filter((entry) => entry.isAvailable)
      .map((entry) => entry.vehicleId)

    return jsonOk({
      startDate,
      endDate,
      availableVehicleIds,
      availabilityMap,
      blockingIntervals,
    })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Failed to check vehicle availability.',
      500
    )
  }
}
