import type { SupabaseClient } from '@supabase/supabase-js'
import {
  BlockingInterval,
  computeVehicleAvailabilityMap,
  doDateRangesOverlap,
  formatShortDateLabel,
  INACTIVE_BOOKING_STATUSES,
  INACTIVE_MAINTENANCE_STATUSES,
  normalizeDateYmd,
} from './vehicle-availability'

interface BookingRow {
  id: string
  booking_number: string | null
  quotation_id: string | null
  status: string | null
  rental_start_at: string | null
  rental_end_at: string | null
  is_archived: boolean | null
}

interface BookingVehicleRow {
  booking_id: string
  vehicle_id: string | null
  rental_start_at: string | null
  rental_end_at: string | null
}

interface MaintenanceTaskRow {
  id: string
  task_number: string | null
  vehicle_id: string | null
  title: string | null
  status: string | null
  scheduled_date: string | null
  start_date: string | null
  completion_date: string | null
}

/**
 * Fetches all active booking and maintenance date-blocking intervals from Supabase.
 */
export async function fetchBlockingIntervalsFromDb(
  supabase: SupabaseClient,
  options?: {
    startDate?: string | null
    endDate?: string | null
    excludeBookingId?: string | null
    excludeQuotationId?: string | null
  }
): Promise<BlockingInterval[]> {
  const bookingExcludeFilter = `(${INACTIVE_BOOKING_STATUSES.map((s) => `"${s}"`).join(',')})`
  const maintExcludeFilter = `(${INACTIVE_MAINTENANCE_STATUSES.map((s) => `"${s}"`).join(',')})`

  const [bookingsRes, maintRes] = await Promise.all([
    supabase
      .from('bookings')
      .select('id, booking_number, quotation_id, status, rental_start_at, rental_end_at, is_archived')
      .not('status', 'in', bookingExcludeFilter),
    supabase
      .from('maintenance_tasks')
      .select('id, task_number, vehicle_id, title, status, scheduled_date, start_date, completion_date')
      .not('status', 'in', maintExcludeFilter),
  ])

  const activeBookings = ((bookingsRes.data || []) as BookingRow[]).filter((b) => !b.is_archived)
  const bookingMap = new Map<string, BookingRow>(activeBookings.map((b) => [b.id, b]))
  const activeBookingIds = activeBookings.map((b) => b.id)

  let bookingVehicles: BookingVehicleRow[] = []
  if (activeBookingIds.length > 0) {
    const bvRes = await supabase
      .from('booking_vehicles')
      .select('booking_id, vehicle_id, rental_start_at, rental_end_at')
      .in('booking_id', activeBookingIds)
    bookingVehicles = (bvRes.data || []) as BookingVehicleRow[]
  }

  const intervals: BlockingInterval[] = []

  for (const bv of bookingVehicles) {
    if (!bv.vehicle_id) continue
    const booking = bookingMap.get(bv.booking_id)
    if (!booking) continue
    if (options?.excludeBookingId && booking.id === options.excludeBookingId) continue
    if (options?.excludeQuotationId && booking.quotation_id === options.excludeQuotationId) continue

    const startDate = normalizeDateYmd(bv.rental_start_at || booking.rental_start_at)
    const endDate = normalizeDateYmd(bv.rental_end_at || booking.rental_end_at)
    if (!startDate || !endDate || endDate < startDate) continue

    const numLabel = booking.booking_number || 'Active Booking'
    const rangeLabel =
      startDate === endDate
        ? formatShortDateLabel(startDate)
        : `${formatShortDateLabel(startDate)} – ${formatShortDateLabel(endDate)}`

    intervals.push({
      vehicleId: String(bv.vehicle_id),
      source: 'booking',
      referenceCode: numLabel,
      bookingId: String(booking.id),
      quotationId: booking.quotation_id ? String(booking.quotation_id) : undefined,
      startDate,
      endDate,
      reason: `Booked (${numLabel}: ${rangeLabel})`,
    })
  }

  for (const mt of (maintRes.data || []) as MaintenanceTaskRow[]) {
    if (!mt.vehicle_id) continue
    const statusLower = String(mt.status || '').toLowerCase().trim()
    const rawStart = normalizeDateYmd(mt.start_date || mt.scheduled_date)
    const rawEnd = normalizeDateYmd(mt.completion_date)

    const startDate = rawStart || (statusLower === 'in_progress' ? '0000-01-01' : '')
    if (!startDate) continue

    const endDate = rawEnd || (statusLower === 'in_progress' ? '9999-12-31' : startDate)
    if (endDate < startDate) continue

    const code = mt.task_number || 'Maintenance'
    let dateLabel = formatShortDateLabel(startDate)
    if (endDate === '9999-12-31') {
      dateLabel = rawStart ? `In Progress from ${formatShortDateLabel(startDate)}` : 'In Progress'
    } else if (endDate !== startDate) {
      dateLabel = `${formatShortDateLabel(startDate)} – ${formatShortDateLabel(endDate)}`
    }

    intervals.push({
      vehicleId: String(mt.vehicle_id),
      source: 'maintenance',
      referenceCode: code,
      startDate,
      endDate,
      reason: `Maintenance (${code}: ${dateLabel})`,
    })
  }

  const filterStart = normalizeDateYmd(options?.startDate)
  const filterEnd = normalizeDateYmd(options?.endDate)
  if (filterStart && filterEnd && filterEnd >= filterStart) {
    return intervals.filter((iv) => doDateRangesOverlap(filterStart, filterEnd, iv.startDate, iv.endDate))
  }

  return intervals
}

/**
 * Validates that every requested vehicle ID is free during [startDate, endDate].
 * Used by /api/quotations POST & PATCH server mutations.
 */
export async function validateVehiclesAvailabilityForDateRange(
  supabase: SupabaseClient,
  params: {
    vehicleIds: Array<string | null | undefined>
    startDate: string | null | undefined
    endDate: string | null | undefined
    excludeBookingId?: string | null
    excludeQuotationId?: string | null
    allowedVehicleIds?: string[]
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const uniqueIds = Array.from(
    new Set(
      params.vehicleIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    )
  )

  if (uniqueIds.length === 0) {
    return { ok: true }
  }

  const startYmd = normalizeDateYmd(params.startDate)
  const endYmd = normalizeDateYmd(params.endDate)

  const [vehiclesRes, blockingIntervals] = await Promise.all([
    supabase
      .from('vehicles')
      .select('id, vehicle_name, registration_number, status')
      .in('id', uniqueIds),
    fetchBlockingIntervalsFromDb(supabase, {
      startDate: startYmd,
      endDate: endYmd,
      excludeBookingId: params.excludeBookingId,
      excludeQuotationId: params.excludeQuotationId,
    }),
  ])

  const vehiclesList = (vehiclesRes.data || []) as Array<{
    id: string
    vehicle_name: string | null
    registration_number: string | null
    status: string | null
  }>
  const vehicleById = new Map(vehiclesList.map((v) => [v.id, v]))

  const availabilityMap = computeVehicleAvailabilityMap({
    vehicles: vehiclesList,
    blockingIntervals,
    startDate: startYmd,
    endDate: endYmd,
    excludeBookingId: params.excludeBookingId,
    excludeQuotationId: params.excludeQuotationId,
    allowedVehicleIds: params.allowedVehicleIds,
  })

  for (const vid of uniqueIds) {
    const status = availabilityMap[vid]
    if (status && !status.isAvailable) {
      const veh = vehicleById.get(vid)
      const label = veh?.registration_number || veh?.vehicle_name || vid
      const detail = status.primaryReason ? ` (${status.primaryReason})` : ''
      return {
        ok: false,
        error: `Vehicle ${label} is not available between ${startYmd || 'selected start'} and ${endYmd || 'selected end'}.${detail}`,
      }
    }
  }

  return { ok: true }
}
