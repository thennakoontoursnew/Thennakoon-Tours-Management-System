import type { SupabaseClient } from '@supabase/supabase-js'
import { determineTelemetryStatus, resolveGeofenceLocation } from '@/lib/telemetry/geofence-utils'

export interface GPSLocationPoint {
  id: string
  vehicle_id: string
  vehicle_name: string
  registration_number: string
  vehicle_status: string
  tracker_id: string | null
  has_telemetry: boolean
  latitude: number | null
  longitude: number | null
  speed_kmh: number
  heading: number
  ignition_on: boolean
  battery_level_pct: number | null
  telemetry_status: 'moving' | 'stationary' | 'offline' | 'geofence_alert' | 'awaiting_signal'
  location_name: string
  recorded_at: string | null
  source: 'vehicle_cache' | 'vehicle_telemetry' | 'vehicle_gps_locations' | 'none'
}

interface VehicleTelemetryCacheRow {
  id: string
  vehicle_name: string
  registration_number: string
  status: string
  tracker_id: string | null
  gps_installed: boolean
  current_latitude: number | null
  current_longitude: number | null
  current_speed: number | null
  current_battery: number | null
  telemetry_status: string | null
  last_telemetry_at: string | null
}

interface VehicleGpsLocationRow {
  id: string
  vehicle_id: string
  latitude: number
  longitude: number
  speed_kmh: number | null
  heading: number | null
  ignition_on: boolean | null
  battery_level_pct: number | null
  location_name: string | null
  recorded_at: string
}

interface VehicleTelemetryRow {
  id: string
  vehicle_id: string | null
  tracker_id: string | null
  latitude: number
  longitude: number
  speed: number | null
  battery_level: number | null
  heading: number | null
  location_name: string | null
  created_at: string
}

export async function getLiveFleetGPSLocations(supabase: SupabaseClient): Promise<GPSLocationPoint[]> {
  const [vehiclesRes, gpsRes, telemetryRes] = await Promise.all([
    supabase
      .from('vehicles')
      .select(
        'id, vehicle_code, vehicle_name, brand, model, registration_number, status, tracker_id, gps_installed, current_latitude, current_longitude, current_speed, current_battery, telemetry_status, last_telemetry_at'
      )
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
    supabase
      .from('vehicle_gps_locations')
      .select('*')
      .order('recorded_at', { ascending: false })
      .limit(250),
    supabase
      .from('vehicle_telemetry')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(250),
  ])

  const vehicles = (vehiclesRes.data || []) as VehicleTelemetryCacheRow[]
  const gpsLogs = (gpsRes.data || []) as VehicleGpsLocationRow[]
  const telemetryLogs = (telemetryRes.data || []) as VehicleTelemetryRow[]

  return vehicles.map((v) => {
    const latestGps = gpsLogs.find((g) => g.vehicle_id === v.id)
    const latestTelemetry = telemetryLogs.find(
      (t) => t.vehicle_id === v.id || (v.tracker_id && t.tracker_id === v.tracker_id)
    )

    const cacheTime = v.last_telemetry_at ? new Date(v.last_telemetry_at).getTime() : 0
    const gpsTime = latestGps?.recorded_at ? new Date(latestGps.recorded_at).getTime() : 0
    const teleTime = latestTelemetry?.created_at ? new Date(latestTelemetry.created_at).getTime() : 0

    const hasCacheCoords =
      v.current_latitude !== null &&
      v.current_latitude !== undefined &&
      v.current_longitude !== null &&
      v.current_longitude !== undefined

    if (teleTime >= gpsTime && teleTime >= cacheTime && latestTelemetry) {
      const lat = Number(latestTelemetry.latitude)
      const lon = Number(latestTelemetry.longitude)
      const speed = Number(latestTelemetry.speed || 0)
      const battery =
        latestTelemetry.battery_level !== null && latestTelemetry.battery_level !== undefined
          ? Number(latestTelemetry.battery_level)
          : null
      const recordedAt = latestTelemetry.created_at
      return {
        id: latestTelemetry.id,
        vehicle_id: v.id,
        vehicle_name: v.vehicle_name,
        registration_number: v.registration_number,
        vehicle_status: v.status,
        tracker_id: v.tracker_id || latestTelemetry.tracker_id || null,
        has_telemetry: true,
        latitude: lat,
        longitude: lon,
        speed_kmh: speed,
        heading: Number(latestTelemetry.heading || 0),
        ignition_on: speed > 0,
        battery_level_pct: battery,
        telemetry_status: determineTelemetryStatus(speed, battery, recordedAt),
        location_name: latestTelemetry.location_name || resolveGeofenceLocation(lat, lon),
        recorded_at: recordedAt,
        source: 'vehicle_telemetry',
      }
    }

    if (gpsTime >= cacheTime && latestGps) {
      const lat = Number(latestGps.latitude)
      const lon = Number(latestGps.longitude)
      const speed = Number(latestGps.speed_kmh || 0)
      const battery =
        latestGps.battery_level_pct !== null && latestGps.battery_level_pct !== undefined
          ? Number(latestGps.battery_level_pct)
          : null
      const recordedAt = latestGps.recorded_at
      return {
        id: latestGps.id,
        vehicle_id: v.id,
        vehicle_name: v.vehicle_name,
        registration_number: v.registration_number,
        vehicle_status: v.status,
        tracker_id: v.tracker_id || null,
        has_telemetry: true,
        latitude: lat,
        longitude: lon,
        speed_kmh: speed,
        heading: Number(latestGps.heading || 0),
        ignition_on: Boolean(latestGps.ignition_on ?? speed > 0),
        battery_level_pct: battery,
        telemetry_status: determineTelemetryStatus(speed, battery, recordedAt),
        location_name: latestGps.location_name || resolveGeofenceLocation(lat, lon),
        recorded_at: recordedAt,
        source: 'vehicle_gps_locations',
      }
    }

    if (hasCacheCoords) {
      const lat = Number(v.current_latitude)
      const lon = Number(v.current_longitude)
      const speed = Number(v.current_speed || 0)
      const battery =
        v.current_battery !== null && v.current_battery !== undefined ? Number(v.current_battery) : null
      const recordedAt = v.last_telemetry_at || null
      return {
        id: `cache-${v.id}`,
        vehicle_id: v.id,
        vehicle_name: v.vehicle_name,
        registration_number: v.registration_number,
        vehicle_status: v.status,
        tracker_id: v.tracker_id || null,
        has_telemetry: true,
        latitude: lat,
        longitude: lon,
        speed_kmh: speed,
        heading: 0,
        ignition_on: speed > 0,
        battery_level_pct: battery,
        telemetry_status: determineTelemetryStatus(speed, battery, recordedAt),
        location_name: resolveGeofenceLocation(lat, lon),
        recorded_at: recordedAt,
        source: 'vehicle_cache',
      }
    }

    return {
      id: `untracked-${v.id}`,
      vehicle_id: v.id,
      vehicle_name: v.vehicle_name,
      registration_number: v.registration_number,
      vehicle_status: v.status,
      tracker_id: v.tracker_id || null,
      has_telemetry: false,
      latitude: null,
      longitude: null,
      speed_kmh: 0,
      heading: 0,
      ignition_on: false,
      battery_level_pct: null,
      telemetry_status: 'awaiting_signal',
      location_name: v.tracker_id ? 'Tracker Linked — Awaiting First Ping' : 'No Tracker Assigned',
      recorded_at: null,
      source: 'none',
    }
  })
}

export async function getGPSWorkspaceData(supabase: SupabaseClient) {
  const [locations, vehiclesRes, geofencesRes, telemetryLogsRes, tripLogsRes] = await Promise.all([
    getLiveFleetGPSLocations(supabase),
    supabase
      .from('vehicles')
      .select(
        'id, vehicle_code, vehicle_name, brand, model, registration_number, status, tracker_id, gps_installed, current_latitude, current_longitude, current_speed, current_battery, telemetry_status, last_telemetry_at'
      )
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
    supabase.from('vehicle_geofences').select('*').order('geofence_name', { ascending: true }),
    supabase
      .from('vehicle_telemetry')
      .select('*, vehicle:vehicles(vehicle_name, registration_number)')
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('trip_tracking_logs')
      .select('*, vehicle:vehicles(vehicle_name, registration_number), booking:bookings(booking_number)')
      .order('recorded_at', { ascending: false })
      .limit(50),
  ])

  return {
    locations,
    vehicles: vehiclesRes.data || [],
    geofences: geofencesRes.data || [],
    telemetryLogs: telemetryLogsRes.data || [],
    tripLogs: tripLogsRes.data || [],
  }
}
