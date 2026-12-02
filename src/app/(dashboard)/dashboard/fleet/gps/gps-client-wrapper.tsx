'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  MapPin,
  Car,
  Zap,
  Battery,
  ShieldCheck,
  Plus,
  Navigation,
  Activity,
  Radio,
  Cpu,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Link2,
  Compass,
  Clock,
} from 'lucide-react'
import {
  recordGPSLocationAction,
  assignVehicleTrackerAction,
  createGeofenceAction,
  toggleGeofenceAction,
  deleteGeofenceAction,
} from './gps-actions'
import { SRI_LANKA_LANDMARKS } from '@/lib/telemetry/geofence-utils'
import type { GPSLocationPoint } from '@/lib/fleet/gps-service'

interface VehicleGpsRecord {
  id: string
  vehicle_name: string
  registration_number: string
  status: string
  tracker_id?: string | null
  last_telemetry_at?: string | null
}

interface GeofenceRecord {
  id: string
  geofence_name: string
  center_latitude: number | string
  center_longitude: number | string
  radius_meters: number
  is_active: boolean
}

interface TelemetryLogRecord {
  id: string
  tracker_id?: string | null
  latitude: number | string
  longitude: number | string
  speed?: number | null
  location_name?: string | null
  created_at?: string | null
  vehicle?: { vehicle_name?: string; registration_number?: string } | null
}

interface TripLogRecord {
  id: string
  event_type: string
  notes?: string | null
  recorded_at?: string | null
  vehicle?: { vehicle_name?: string; registration_number?: string } | null
  booking?: { booking_number?: string } | null
}

interface GPSClientWrapperProps {
  locations: GPSLocationPoint[]
  vehicles: VehicleGpsRecord[]
  geofences: GeofenceRecord[]
  telemetryLogs?: TelemetryLogRecord[]
  tripLogs: TripLogRecord[]
}

type GpsTab = 'monitor' | 'devices' | 'geofences'

export function GPSClientWrapper({
  locations,
  vehicles,
  geofences,
  telemetryLogs = [],
  tripLogs,
}: GPSClientWrapperProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<GpsTab>('monitor')
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [focusedVehicleId, setFocusedVehicleId] = useState<string>('')

  const [recordingPing, setRecordingPing] = useState(false)
  const [showEventModal, setShowEventModal] = useState(false)
  const [realtimeConnected, setRealtimeConnected] = useState(false)
  const [lastPingTime, setLastPingTime] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)

  // Manual Ping Form State
  const [simVehicleId, setSimVehicleId] = useState('')
  const [simLat, setSimLat] = useState('6.9271')
  const [simLng, setSimLng] = useState('79.8612')
  const [simSpeed, setSimSpeed] = useState('55')
  const [simLocationName, setSimLocationName] = useState('Colombo Central Depot')

  // Tracker assignment inline edits (falls back to v.tracker_id if unedited)
  const [trackerDrafts, setTrackerDrafts] = useState<Record<string, string>>({})
  const [savingTrackerId, setSavingTrackerId] = useState<string | null>(null)

  // Geofence Form State
  const [geoName, setGeoName] = useState('')
  const [geoLat, setGeoLat] = useState('6.9271')
  const [geoLng, setGeoLng] = useState('79.8612')
  const [geoRadius, setGeoRadius] = useState('3000')
  const [savingGeo, setSavingGeo] = useState(false)

  // Supabase Realtime Telemetry Subscription
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('fleet-telematics-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'vehicle_telemetry' }, () => {
        setLastPingTime(new Date().toLocaleTimeString())
        router.refresh()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'vehicle_gps_locations' }, () => {
        setLastPingTime(new Date().toLocaleTimeString())
        router.refresh()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'vehicles' }, () => {
        setLastPingTime(new Date().toLocaleTimeString())
        router.refresh()
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true)
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [router])

  const handleSendTelemetryPing = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!simVehicleId) {
      alert('Please select a vehicle to log telemetry')
      return
    }

    setRecordingPing(true)
    try {
      const res = await recordGPSLocationAction({
        vehicle_id: simVehicleId,
        latitude: simLat,
        longitude: simLng,
        speed_kmh: simSpeed,
        location_name: simLocationName,
        ignition_on: Number(simSpeed) > 0,
      })

      if (res.success) {
        setShowEventModal(false)
        setFocusedVehicleId(simVehicleId)
        setLastPingTime(new Date().toLocaleTimeString())
        router.refresh()
      } else {
        alert(res.error || 'Failed to log GPS telemetry')
      }
    } finally {
      setRecordingPing(false)
    }
  }

  const handleSaveTracker = async (vehicleId: string, serverTrackerId: string | null | undefined) => {
    setSavingTrackerId(vehicleId)
    try {
      const nextValue = trackerDrafts[vehicleId] !== undefined ? trackerDrafts[vehicleId] : serverTrackerId || ''
      const res = await assignVehicleTrackerAction(vehicleId, nextValue || null)
      if (!res.success) {
        alert(res.error || 'Failed to assign tracker ID')
        return
      }
      router.refresh()
    } finally {
      setSavingTrackerId(null)
    }
  }

  const handleCreateGeofence = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingGeo(true)
    try {
      const res = await createGeofenceAction({
        geofence_name: geoName,
        center_latitude: Number(geoLat),
        center_longitude: Number(geoLng),
        radius_meters: Number(geoRadius),
      })
      if (!res.success) {
        alert(res.error || 'Failed to add geofence')
        return
      }
      setGeoName('')
      router.refresh()
    } finally {
      setSavingGeo(false)
    }
  }

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    setCopiedUrl(label)
    setTimeout(() => setCopiedUrl(null), 2000)
  }

  const filteredLocations = useMemo(() => {
    return locations.filter((loc) => {
      if (selectedVehicleId && loc.vehicle_id !== selectedVehicleId) return false
      if (statusFilter === 'moving' && loc.telemetry_status !== 'moving') return false
      if (statusFilter === 'stationary' && loc.telemetry_status !== 'stationary') return false
      if (statusFilter === 'awaiting' && loc.has_telemetry) return false
      if (statusFilter === 'linked' && !loc.tracker_id) return false
      return true
    })
  }, [locations, selectedVehicleId, statusFilter])

  const liveTrackedCount = locations.filter((l) => l.has_telemetry).length
  const movingCount = locations.filter((l) => l.has_telemetry && Number(l.speed_kmh) > 3).length
  const linkedTrackersCount = vehicles.filter((v) => Boolean(v.tracker_id)).length
  const activeGeofencesCount = geofences.filter((g) => g.is_active).length

  const focusedLoc = useMemo(() => {
    return (
      locations.find((l) => l.vehicle_id === focusedVehicleId && l.has_telemetry) ||
      locations.find((l) => l.has_telemetry && l.latitude !== null && l.longitude !== null) ||
      null
    )
  }, [locations, focusedVehicleId])

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Manual Telemetry Ping Modal */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-black text-slate-900 dark:text-white text-base">Record GPS Telemetry Ping</h3>
              <button onClick={() => setShowEventModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                ✕
              </button>
            </div>

            <form onSubmit={handleSendTelemetryPing} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Select Vehicle *</label>
                <select
                  required
                  value={simVehicleId}
                  onChange={(e) => setSimVehicleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                >
                  <option value="">Choose Vehicle...</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_name} ({v.registration_number}) {v.tracker_id ? `[${v.tracker_id}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Latitude *</label>
                  <input
                    type="text"
                    required
                    value={simLat}
                    onChange={(e) => setSimLat(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Longitude *</label>
                  <input
                    type="text"
                    required
                    value={simLng}
                    onChange={(e) => setSimLng(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Speed (KM/H)</label>
                  <input
                    type="number"
                    value={simSpeed}
                    onChange={(e) => setSimSpeed(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Location Name (Optional)</label>
                  <input
                    type="text"
                    value={simLocationName}
                    onChange={(e) => setSimLocationName(e.target.value)}
                    placeholder="Auto-resolved if blank"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {SRI_LANKA_LANDMARKS.slice(0, 4).map((lm) => (
                  <button
                    key={lm.name}
                    type="button"
                    onClick={() => {
                      setSimLat(String(lm.lat))
                      setSimLng(String(lm.lng))
                      setSimLocationName(lm.name)
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-amber-500/10 hover:text-amber-600 cursor-pointer"
                  >
                    {lm.name.split(' ')[0]}
                  </button>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordingPing}
                  className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 transition-all cursor-pointer disabled:opacity-50"
                >
                  {recordingPing ? 'Logging...' : 'Log GPS Ping'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Navigation size={24} className="text-amber-500" /> Live GPS &amp; Fleet Telematics
            </h1>
            {realtimeConnected && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
                REALTIME LIVE
              </span>
            )}
          </div>
          <p className="text-slate-500 text-xs mt-1">
            Dual Traccar hardware &amp; OwnTracks mobile ingestion, live coordinates, device linking, trip logs &amp; geofences.
          </p>
        </div>

        <button
          onClick={() => {
            setSimVehicleId(vehicles[0]?.id || '')
            setShowEventModal(true)
          }}
          disabled={vehicles.length === 0}
          className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <Plus size={15} /> Log Telemetry Ping
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Fleet Vehicles</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl">{vehicles.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Trackers Linked</span>
          <span className="font-mono font-black text-blue-500 text-xl">{linkedTrackersCount}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Live Signal / Moving</span>
          <span className="font-mono font-black text-emerald-500 text-xl">
            {liveTrackedCount} / {movingCount}
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Geofences Active</span>
          <span className="font-mono font-black text-amber-500 text-xl">
            {activeGeofencesCount} <span className="text-[10px] text-slate-400">+{SRI_LANKA_LANDMARKS.length} hubs</span>
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-purple-500 block">Telemetry Socket</span>
          <span className="font-mono font-bold text-emerald-500 text-xs flex items-center gap-1.5 uppercase mt-1">
            <Radio size={14} className={realtimeConnected ? 'animate-pulse text-emerald-500' : 'text-slate-400'} />
            {realtimeConnected ? 'CONNECTED' : 'CONNECTING'}
          </span>
          {lastPingTime && <span className="text-[9px] text-slate-400 block mt-0.5 font-mono">Ping: {lastPingTime}</span>}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'monitor', label: 'Live Fleet Monitor', icon: Compass },
          { id: 'devices', label: `Tracker Setup (${linkedTrackersCount}/${vehicles.length})`, icon: Link2 },
          { id: 'geofences', label: `Trip Logs & Geofences (${telemetryLogs.length + tripLogs.length})`, icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as GpsTab)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={14} />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: LIVE FLEET MONITOR */}
      {activeTab === 'monitor' && (
        <div className="space-y-5">
          {focusedLoc && focusedLoc.latitude !== null && focusedLoc.longitude !== null && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <MapPin size={15} className="text-amber-500" />
                  <span className="font-bold text-slate-900 dark:text-white">
                    {focusedLoc.vehicle_name} ({focusedLoc.registration_number})
                  </span>
                  <span className="text-slate-400 font-mono text-[11px]">
                    {focusedLoc.location_name} &bull; {Number(focusedLoc.latitude).toFixed(4)},{' '}
                    {Number(focusedLoc.longitude).toFixed(4)}
                  </span>
                </div>
                <a
                  href={`https://www.google.com/maps?q=${focusedLoc.latitude},${focusedLoc.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-bold flex items-center gap-1 hover:bg-blue-500/20"
                >
                  <ExternalLink size={12} /> Open in Google Maps
                </a>
              </div>
              <div className="h-64 w-full bg-slate-100 dark:bg-slate-850">
                <iframe
                  title={`Map for ${focusedLoc.vehicle_name}`}
                  className="w-full h-full border-0"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(focusedLoc.longitude) - 0.03}%2C${
                    Number(focusedLoc.latitude) - 0.02
                  }%2C${Number(focusedLoc.longitude) + 0.03}%2C${Number(focusedLoc.latitude) + 0.02}&layer=mapnik&marker=${
                    focusedLoc.latitude
                  }%2C${focusedLoc.longitude}`}
                />
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-amber-500" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Live Filter:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
              >
                <option value="all">All Statuses ({locations.length})</option>
                <option value="moving">Moving</option>
                <option value="stationary">Stationary / Parked</option>
                <option value="linked">Hardware Linked ({linkedTrackersCount})</option>
                <option value="awaiting">Awaiting Signal</option>
              </select>
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
              >
                <option value="">All Fleet Vehicles</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicle_name} ({v.registration_number}) {v.tracker_id ? `[${v.tracker_id}]` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {vehicles.length === 0 ? (
            <div className="py-16 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800">
              <Car size={32} className="text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No Active Fleet Vehicles Found</p>
              <p className="text-xs text-slate-400 mt-1">
                Add vehicles and link their Traccar IMEI or OwnTracks Tracker ID to begin real-time GPS tracking.
              </p>
            </div>
          ) : filteredLocations.length === 0 ? (
            <div className="py-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-xs text-slate-400">
              No vehicles match the selected filter criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLocations.map((loc) => {
                const isLive = Boolean(loc.has_telemetry && loc.latitude !== null && loc.longitude !== null)
                const speed = Number(loc.speed_kmh || 0)
                const isMoving = isLive && loc.telemetry_status === 'moving'
                const isFocused = focusedLoc?.vehicle_id === loc.vehicle_id && isLive

                return (
                  <div
                    key={loc.id || loc.vehicle_id}
                    className={`p-5 bg-white dark:bg-slate-900 rounded-2xl border shadow-xs space-y-3 transition-all ${
                      isFocused ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-black text-slate-900 dark:text-white text-sm">{loc.vehicle_name}</h3>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="font-mono text-[11px] text-slate-400">{loc.registration_number}</span>
                          {loc.tracker_id ? (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold border border-purple-500/20">
                              {loc.tracker_id}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActiveTab('devices')}
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-amber-500 cursor-pointer"
                            >
                              + Link Tracker
                            </button>
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 border shrink-0 ${
                          !isLive
                            ? 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:border-slate-700'
                            : isMoving
                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-200'
                            : loc.telemetry_status === 'offline'
                            ? 'bg-rose-500/10 text-rose-500 border-rose-200'
                            : 'bg-blue-500/10 text-blue-600 border-blue-200'
                        }`}
                      >
                        <Zap size={12} className={isMoving ? 'animate-pulse text-emerald-500' : ''} />
                        {!isLive
                          ? 'Awaiting Ping'
                          : isMoving
                          ? `${speed} KM/H`
                          : loc.telemetry_status === 'offline'
                          ? 'Offline'
                          : 'Stationary'}
                      </span>
                    </div>

                    <div className="p-3 bg-slate-50 dark:bg-slate-850/50 rounded-xl space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-semibold">
                        <MapPin size={14} className={isLive ? 'text-amber-500 shrink-0' : 'text-slate-400 shrink-0'} />
                        <span className="truncate">{loc.location_name}</span>
                      </div>
                      {isLive ? (
                        <div className="font-mono text-[10px] text-slate-400 pl-5">
                          Coords: {Number(loc.latitude).toFixed(4)}, {Number(loc.longitude).toFixed(4)}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 pl-5">
                          Send a webhook or manual telemetry ping to view live coordinates.
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span className="flex items-center gap-1">
                        <Battery size={13} className={isLive ? 'text-emerald-500' : 'text-slate-400'} />
                        {loc.battery_level_pct !== null && loc.battery_level_pct !== undefined
                          ? `Battery: ${loc.battery_level_pct}%`
                          : 'No battery telemetry'}
                      </span>
                      {isLive && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setFocusedVehicleId(loc.vehicle_id)}
                            className="text-[10px] font-bold text-amber-500 hover:underline cursor-pointer"
                          >
                            Focus Map
                          </button>
                          <a
                            href={`https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] font-bold text-blue-500 hover:underline flex items-center gap-0.5"
                          >
                            Maps <ExternalLink size={10} />
                          </a>
                        </div>
                      )}
                    </div>
                    {loc.recorded_at && (
                      <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1 pt-0.5">
                        <Clock size={10} /> Last ping: {new Date(loc.recorded_at).toLocaleString()}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HARDWARE & MOBILE DEVICE LINKING */}
      {activeTab === 'devices' && (
        <div className="space-y-5">
          <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-sm space-y-3 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Cpu size={16} className="text-amber-400" />
                <span className="font-bold text-amber-400 uppercase tracking-wider text-[11px]">
                  GPS Hardware &amp; Mobile App Ingestion Endpoints
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">OwnTracks / Traccar / SinoTrack 4G</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px]">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-purple-400 font-bold block text-[9px] uppercase">OwnTracks / Mobile Endpoint</span>
                  <span className="text-slate-300">/api/telemetry/ping</span>
                </div>
                <button
                  onClick={() => handleCopy(`${window.location.origin}/api/telemetry/ping`, 'ping')}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  {copiedUrl === 'ping' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-amber-400 font-bold block text-[9px] uppercase">Traccar / SinoTrack 4G Endpoint</span>
                  <span className="text-slate-300">/api/telemetry/traccar</span>
                </div>
                <button
                  onClick={() => handleCopy(`${window.location.origin}/api/telemetry/traccar`, 'traccar')}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0 cursor-pointer"
                >
                  {copiedUrl === 'traccar' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Assign GPS Tracker ID / IMEI to Vehicles</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Match your Traccar uniqueId / IMEI or OwnTracks tid so incoming pings automatically update the right vehicle.
              </p>
            </div>
            {vehicles.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">No active vehicles available to configure.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Vehicle</th>
                      <th className="py-3 px-4">Plate</th>
                      <th className="py-3 px-4">Tracker ID / IMEI</th>
                      <th className="py-3 px-4">Last Ping</th>
                      <th className="py-3 px-4 text-right">Save</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {vehicles.map((v) => {
                      const draftValue = trackerDrafts[v.id] !== undefined ? trackerDrafts[v.id] : v.tracker_id || ''
                      return (
                        <tr key={v.id}>
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{v.vehicle_name}</td>
                          <td className="py-3 px-4 font-mono text-slate-500">{v.registration_number}</td>
                          <td className="py-3 px-4">
                            <input
                              type="text"
                              value={draftValue}
                              onChange={(e) => setTrackerDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))}
                              placeholder="e.g. 864251049912345 or OT-CAR01"
                              className="w-full max-w-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 font-mono text-xs text-slate-900 dark:text-white"
                            />
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                            {v.last_telemetry_at ? new Date(v.last_telemetry_at).toLocaleString() : 'Never'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={savingTrackerId === v.id}
                              onClick={() => handleSaveTracker(v.id, v.tracker_id)}
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              {savingTrackerId === v.id ? 'Saving...' : 'Save Tracker'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TRIP LOGS & GEOFENCES */}
      {activeTab === 'geofences' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Custom Fleet Geofences</h3>
            <form
              onSubmit={handleCreateGeofence}
              className="grid grid-cols-2 gap-2.5 text-xs p-3 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/70 dark:border-slate-800"
            >
              <div className="col-span-2">
                <input
                  type="text"
                  required
                  value={geoName}
                  onChange={(e) => setGeoName(e.target.value)}
                  placeholder="Zone Name (e.g. Kohuwala Office Depot)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="number"
                step="0.0001"
                required
                value={geoLat}
                onChange={(e) => setGeoLat(e.target.value)}
                placeholder="Latitude"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <input
                type="number"
                step="0.0001"
                required
                value={geoLng}
                onChange={(e) => setGeoLng(e.target.value)}
                placeholder="Longitude"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <input
                type="number"
                min="100"
                required
                value={geoRadius}
                onChange={(e) => setGeoRadius(e.target.value)}
                placeholder="Radius (meters)"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <button
                type="submit"
                disabled={savingGeo}
                className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
              >
                {savingGeo ? 'Adding...' : '+ Add Geofence'}
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {geofences.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">
                  No custom geofences yet ({SRI_LANKA_LANDMARKS.length} built-in Sri Lanka landmarks are automatically active).
                </div>
              ) : (
                geofences.map((g) => (
                  <div
                    key={g.id}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{g.geofence_name}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {Number(g.center_latitude).toFixed(4)}, {Number(g.center_longitude).toFixed(4)} &bull;{' '}
                        {g.radius_meters}m
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleGeofenceAction(g.id, !g.is_active)
                          router.refresh()
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer ${
                          g.is_active ? 'bg-emerald-500/10 text-emerald-600' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {g.is_active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteGeofenceAction(g.id)
                          router.refresh()
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Recent Telemetry Pings &amp; Trip Events</h3>
            {telemetryLogs.length === 0 && tripLogs.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No telemetry pings or trip events recorded yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                {telemetryLogs.slice(0, 20).map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {t.vehicle?.vehicle_name || t.tracker_id || 'Telemetry Ping'}
                        {t.vehicle?.registration_number ? ` (${t.vehicle.registration_number})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.location_name || 'GPS Coordinate Update'}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {Number(t.latitude).toFixed(4)}, {Number(t.longitude).toFixed(4)} &bull; {Number(t.speed || 0)} km/h
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {t.created_at ? new Date(t.created_at).toLocaleTimeString() : ''}
                    </span>
                  </div>
                ))}
                {tripLogs.slice(0, 10).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white capitalize">
                        {ev.event_type?.replace(/_/g, ' ')} {ev.booking?.booking_number ? `(${ev.booking.booking_number})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.vehicle?.vehicle_name || 'Vehicle'} {ev.notes ? `— ${ev.notes}` : ''}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {ev.recorded_at ? new Date(ev.recorded_at).toLocaleString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
