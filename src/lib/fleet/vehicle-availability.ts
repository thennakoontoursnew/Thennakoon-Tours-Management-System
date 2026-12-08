/**
 * Shared Date-Range Vehicle Availability Calculator (Client + Server Pure Module)
 *
 * Determines whether fleet vehicles are available during [startDate, endDate]
 * based on active bookings, scheduled/in-progress maintenance tasks, and vehicle status.
 */

export const INACTIVE_BOOKING_STATUSES = [
  'cancelled',
  'completed',
  'returned',
  'closed',
  'no_show',
] as const

export const UNAVAILABLE_VEHICLE_STATUSES = [
  'maintenance',
  'inactive',
  'retired',
  'sold',
] as const

export const INACTIVE_MAINTENANCE_STATUSES = [
  'completed',
  'cancelled',
  'closed',
  'skipped',
] as const

export interface BlockingInterval {
  vehicleId: string
  source: 'booking' | 'maintenance' | 'vehicle_status'
  referenceCode: string
  bookingId?: string
  quotationId?: string
  startDate: string // YYYY-MM-DD (inclusive)
  endDate: string   // YYYY-MM-DD (inclusive; '9999-12-31' for open-ended blocks)
  reason: string
}

export interface AvailabilityVehicleInput {
  id: string
  status?: string | null
  vehicle_name?: string | null
  registration_number?: string | null
}

export interface VehicleAvailabilityStatus {
  vehicleId: string
  isAvailable: boolean
  reasons: string[]
  primaryReason: string | null
}

const YMD_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Extracts YYYY-MM-DD from ISO timestamps or date strings.
 */
export function normalizeDateYmd(raw: string | null | undefined): string {
  if (!raw) return ''
  const trimmed = String(raw).trim()
  const m = trimmed.match(YMD_PREFIX_RE)
  if (m) return m[1]
  const ms = Date.parse(trimmed)
  if (!Number.isFinite(ms)) return ''
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * Formats YYYY-MM-DD concisely for UI pills (e.g. "Dec 8").
 */
export function formatShortDateLabel(ymd: string | null | undefined): string {
  const clean = normalizeDateYmd(ymd)
  if (!clean) return 'N/A'
  const parts = clean.split('-').map(Number)
  if (parts.length !== 3 || parts.some(isNaN)) return clean
  const monthIdx = parts[1] - 1
  const day = parts[2]
  const monthName = SHORT_MONTHS[monthIdx] || String(parts[1])
  return `${monthName} ${day}`
}

/**
 * Checks whether two inclusive YYYY-MM-DD date intervals overlap.
 */
export function doDateRangesOverlap(
  rangeStartYmd: string,
  rangeEndYmd: string,
  blockStartYmd: string,
  blockEndYmd: string
): boolean {
  if (!rangeStartYmd || !rangeEndYmd || !blockStartYmd || !blockEndYmd) return false
  if (rangeEndYmd < rangeStartYmd) return false
  return blockStartYmd <= rangeEndYmd && blockEndYmd >= rangeStartYmd
}

/**
 * Evaluates availability for every vehicle over [startDate, endDate].
 */
export function computeVehicleAvailabilityMap(params: {
  vehicles: AvailabilityVehicleInput[]
  blockingIntervals: BlockingInterval[]
  startDate: string | null | undefined
  endDate: string | null | undefined
  excludeBookingId?: string | null
  excludeQuotationId?: string | null
  allowedVehicleIds?: string[]
}): Record<string, VehicleAvailabilityStatus> {
  const startYmd = normalizeDateYmd(params.startDate)
  const endYmd = normalizeDateYmd(params.endDate)
  const hasValidRange = Boolean(startYmd && endYmd && endYmd >= startYmd)
  const allowedSet = new Set(params.allowedVehicleIds || [])
  const unavailableStatusSet = new Set<string>(UNAVAILABLE_VEHICLE_STATUSES)

  const intervalsByVehicle = new Map<string, BlockingInterval[]>()
  for (const interval of params.blockingIntervals || []) {
    if (!interval.vehicleId) continue
    if (params.excludeBookingId && interval.bookingId === params.excludeBookingId) continue
    if (params.excludeQuotationId && interval.quotationId === params.excludeQuotationId) continue
    const list = intervalsByVehicle.get(interval.vehicleId)
    if (list) list.push(interval)
    else intervalsByVehicle.set(interval.vehicleId, [interval])
  }

  const result: Record<string, VehicleAvailabilityStatus> = {}

  for (const v of params.vehicles || []) {
    const reasons: string[] = []
    const statusLower = String(v.status || 'available').toLowerCase().trim()

    if (unavailableStatusSet.has(statusLower) && !allowedSet.has(v.id)) {
      const label = statusLower.charAt(0).toUpperCase() + statusLower.slice(1)
      reasons.push(`Vehicle status is ${label}`)
    }

    if (hasValidRange) {
      const intervals = intervalsByVehicle.get(v.id) || []
      for (const interval of intervals) {
        if (doDateRangesOverlap(startYmd, endYmd, interval.startDate, interval.endDate)) {
          if (!reasons.includes(interval.reason)) {
            reasons.push(interval.reason)
          }
        }
      }
    }

    result[v.id] = {
      vehicleId: v.id,
      isAvailable: reasons.length === 0,
      reasons,
      primaryReason: reasons[0] || null,
    }
  }

  return result
}
