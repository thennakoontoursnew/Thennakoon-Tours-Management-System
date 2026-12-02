'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { determineTelemetryStatus, resolveGeofenceLocation } from '@/lib/telemetry/geofence-utils'

export interface GPSLocationPayload {
  vehicle_id: string
  latitude: number | string
  longitude: number | string
  speed_kmh?: number | string
  heading?: number | string
  ignition_on?: boolean
  battery_level_pct?: number | string
  location_name?: string | null
  recorded_at?: string
}

export interface TripEventPayload {
  booking_id: string
  vehicle_id?: string | null
  driver_id?: string | null
  event_type: string
  latitude?: number | string | null
  longitude?: number | string | null
  odometer_reading?: number | string | null
  fuel_level_pct?: number | string | null
  photo_url?: string | null
  notes?: string | null
}

// =============================================
// RECORD VEHICLE GPS LOCATION TELEMETRY
// =============================================
export async function recordGPSLocationAction(data: GPSLocationPayload) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const lat = Number(data.latitude)
  const lon = Number(data.longitude)
  const speed = Number(data.speed_kmh || 0)
  const heading = Number(data.heading || 0)
  const battery = Number(data.battery_level_pct || 100)
  if (!data.vehicle_id || isNaN(lat) || isNaN(lon)) {
    return { error: 'Valid vehicle, latitude, and longitude are required.' }
  }

  const nowIso = data.recorded_at || new Date().toISOString()
  const resolvedLocation = data.location_name?.trim() || resolveGeofenceLocation(lat, lon)

  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('tracker_id')
    .eq('id', data.vehicle_id)
    .maybeSingle()

  const { data: log, error } = await supabase
    .from('vehicle_gps_locations')
    .insert({
      vehicle_id: data.vehicle_id,
      latitude: lat,
      longitude: lon,
      speed_kmh: speed,
      heading,
      ignition_on: data.ignition_on !== undefined ? Boolean(data.ignition_on) : speed > 0,
      battery_level_pct: battery,
      location_name: resolvedLocation,
      recorded_at: nowIso,
    })
    .select()
    .single()

  if (error) return { error: error.message }

  // Mirror into vehicle_telemetry & vehicles cached columns so UI & Realtime stay unified
  try {
    await supabase.from('vehicle_telemetry').insert({
      vehicle_id: data.vehicle_id,
      tracker_id: vehicle?.tracker_id || null,
      latitude: lat,
      longitude: lon,
      speed,
      battery_level: battery,
      heading,
      location_name: resolvedLocation,
      raw_payload: { source: 'manual_dashboard_ping', recorded_by: user.id },
    })

    const status = determineTelemetryStatus(speed, battery, nowIso)
    await supabase
      .from('vehicles')
      .update({
        gps_installed: true,
        current_latitude: lat,
        current_longitude: lon,
        current_speed: speed,
        current_battery: battery,
        last_telemetry_at: nowIso,
        telemetry_status: status,
      })
      .eq('id', data.vehicle_id)
  } catch {
    // non-fatal mirror
  }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  return { success: true, log }
}

// =============================================
// LINK OR UNLINK HARDWARE TRACKER ID (IMEI)
// =============================================
export async function assignVehicleTrackerAction(vehicleId: string, trackerId: string | null) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const normalized = trackerId?.trim() || null

  if (normalized) {
    const { data: duplicate } = await supabase
      .from('vehicles')
      .select('id, vehicle_name, registration_number')
      .eq('tracker_id', normalized)
      .neq('id', vehicleId)
      .maybeSingle()

    if (duplicate) {
      return {
        error: `Tracker ID "${normalized}" is already linked to ${duplicate.vehicle_name} (${duplicate.registration_number}).`,
      }
    }
  }

  const { error } = await supabase
    .from('vehicles')
    .update({
      tracker_id: normalized,
      gps_installed: Boolean(normalized),
      updated_at: new Date().toISOString(),
    })
    .eq('id', vehicleId)

  if (error) return { error: error.message }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  revalidatePath(`/dashboard/vehicles/${vehicleId}`)
  return { success: true }
}

// =============================================
// GEOFENCE MANAGEMENT
// =============================================
export async function createGeofenceAction(data: {
  geofence_name: string
  center_latitude: number
  center_longitude: number
  radius_meters: number
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  if (!data.geofence_name?.trim() || isNaN(data.center_latitude) || isNaN(data.center_longitude)) {
    return { error: 'Geofence name, latitude, and longitude are required.' }
  }

  const { error } = await supabase.from('vehicle_geofences').insert({
    geofence_name: data.geofence_name.trim(),
    center_latitude: Number(data.center_latitude),
    center_longitude: Number(data.center_longitude),
    radius_meters: Math.max(100, Number(data.radius_meters || 3000)),
    is_active: true,
  })

  if (error) return { error: error.message }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  return { success: true }
}

export async function toggleGeofenceAction(id: string, isActive: boolean) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { error } = await supabase.from('vehicle_geofences').update({ is_active: isActive }).eq('id', id)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  return { success: true }
}

export async function deleteGeofenceAction(id: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { error } = await supabase.from('vehicle_geofences').delete().eq('id', id)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  return { success: true }
}

// =============================================
// RECORD TRIP TRACKING EVENT
// =============================================
export async function recordTripEventAction(data: TripEventPayload) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { data: event, error } = await supabase
    .from('trip_tracking_logs')
    .insert({
      booking_id: data.booking_id,
      vehicle_id: data.vehicle_id || null,
      driver_id: data.driver_id || null,
      event_type: data.event_type,
      latitude: data.latitude ? Number(data.latitude) : null,
      longitude: data.longitude ? Number(data.longitude) : null,
      odometer_reading: data.odometer_reading ? Number(data.odometer_reading) : null,
      fuel_level_pct: data.fuel_level_pct ? Number(data.fuel_level_pct) : null,
      photo_url: data.photo_url || null,
      notes: data.notes || null,
      recorded_by: user.id,
    })
    .select()
    .single()

  if (error) return { error: error.message }

  revalidatePath('/dashboard/fleet/gps')
  revalidatePath('/dashboard/fleet/telematics')
  revalidatePath('/dashboard/bookings')
  return { success: true, event }
}
