import type { SupabaseClient } from '@supabase/supabase-js'

export interface CalendarEvent {
  id: string
  event_type?: 'booking' | 'maintenance'
  booking_number: string
  customer_name: string
  vehicle_name: string
  registration_number?: string | null
  pickup_location?: string | null
  dropoff_location?: string | null
  start_date: string
  end_date: string
  status: string
  href?: string
}

type RelationValue<T> = T | T[] | null | undefined

export interface RawCalendarBookingRow {
  id: string
  booking_number: string
  rental_start_at: string | null
  rental_end_at: string | null
  pickup_location?: string | null
  dropoff_location?: string | null
  status: string
  customer?: RelationValue<{ full_name?: string | null }>
  booking_vehicles?: Array<{
    vehicle?: RelationValue<{
      vehicle_name?: string | null
      registration_number?: string | null
    }>
  }> | null
}

export interface RawCalendarMaintenanceRow {
  id: string
  task_number: string | null
  title: string | null
  status: string | null
  scheduled_date: string | null
  start_date: string | null
  completion_date: string | null
  vehicle?: RelationValue<{
    vehicle_name?: string | null
    registration_number?: string | null
  }>
}

function pickOne<T>(rel: RelationValue<T>): T | null {
  if (!rel) return null
  return Array.isArray(rel) ? (rel[0] ?? null) : rel
}

export function toColomboDateOnly(value?: string | Date | null): string {
  if (!value) return ''
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  }
  const dateObj = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(dateObj.getTime())) {
    return typeof value === 'string' ? value.slice(0, 10) : ''
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dateObj)
  const y = parts.find((p) => p.type === 'year')?.value
  const m = parts.find((p) => p.type === 'month')?.value
  const d = parts.find((p) => p.type === 'day')?.value
  if (y && m && d) return `${y}-${m}-${d}`
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`
}

export function getColomboTodayInfo() {
  const todayStr = toColomboDateOnly(new Date())
  const [y, m, d] = todayStr.split('-').map(Number)
  return {
    todayStr,
    year: y || new Date().getFullYear(),
    month: m || new Date().getMonth() + 1,
    day: d || new Date().getDate(),
  }
}

export async function fetchCalendarMonthEvents(
  supabase: SupabaseClient,
  year?: number,
  month?: number
): Promise<CalendarEvent[]> {
  const todayInfo = getColomboTodayInfo()
  const targetYear = year ?? todayInfo.year
  const targetMonth = month ?? todayInfo.month

  const lastDay = new Date(targetYear, targetMonth, 0).getDate()
  const startDateOnly = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`
  const endDateOnly = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  const monthStartIso = `${startDateOnly}T00:00:00.000+05:30`
  const monthEndIso = `${endDateOnly}T23:59:59.999+05:30`

  const [bookingsRes, maintenanceRes] = await Promise.all([
    supabase
      .from('bookings')
      .select(
        'id, booking_number, rental_start_at, rental_end_at, pickup_location, dropoff_location, status, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))'
      )
      .lte('rental_start_at', monthEndIso)
      .gte('rental_end_at', monthStartIso)
      .eq('is_archived', false)
      .not('status', 'in', '(cancelled,no_show)')
      .order('rental_start_at', { ascending: true }),
    supabase
      .from('maintenance_tasks')
      .select(
        'id, task_number, title, status, scheduled_date, start_date, completion_date, vehicle:vehicles(vehicle_name, registration_number)'
      )
      .not('status', 'eq', 'cancelled')
      .or(
        `and(scheduled_date.gte.${startDateOnly},scheduled_date.lte.${endDateOnly}),and(start_date.gte.${startDateOnly},start_date.lte.${endDateOnly})`
      ),
  ])

  const bookings = (bookingsRes.data || []) as unknown as RawCalendarBookingRow[]
  const bookingEvents: CalendarEvent[] = bookings.map((b) => {
    const customer = pickOne(b.customer)
    const bv = (b.booking_vehicles || [])[0]
    const vehicle = pickOne(bv?.vehicle)
    return {
      id: b.id,
      event_type: 'booking',
      booking_number: b.booking_number,
      customer_name: customer?.full_name || 'N/A',
      vehicle_name: vehicle?.vehicle_name || 'Vehicle',
      registration_number: vehicle?.registration_number || null,
      pickup_location: b.pickup_location || null,
      dropoff_location: b.dropoff_location || null,
      start_date: toColomboDateOnly(b.rental_start_at),
      end_date: toColomboDateOnly(b.rental_end_at),
      status: b.status,
      href: `/dashboard/bookings/${b.id}`,
    }
  })

  const maintRows = (maintenanceRes.data || []) as unknown as RawCalendarMaintenanceRow[]
  const maintenanceEvents: CalendarEvent[] = maintRows
    .map((m): CalendarEvent | null => {
      const start = toColomboDateOnly(m.start_date || m.scheduled_date)
      if (!start) return null
      const end = toColomboDateOnly(m.completion_date || m.start_date || m.scheduled_date) || start
      const vehicle = pickOne(m.vehicle)
      return {
        id: `maint-${m.id}`,
        event_type: 'maintenance',
        booking_number: m.task_number || 'MAINT',
        customer_name: m.title || 'Scheduled Maintenance',
        vehicle_name: vehicle?.vehicle_name || 'Fleet Vehicle',
        registration_number: vehicle?.registration_number || null,
        start_date: start,
        end_date: end,
        status: m.status || 'scheduled',
        href: '/dashboard/maintenance',
      }
    })
    .filter((item): item is CalendarEvent => item !== null)

  return [...bookingEvents, ...maintenanceEvents]
}
