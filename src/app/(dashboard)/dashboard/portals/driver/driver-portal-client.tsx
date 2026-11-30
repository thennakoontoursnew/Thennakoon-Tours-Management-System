'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  UserRound,
  Car,
  MapPin,
  Phone,
  Fuel,
  Gauge,
  CalendarOff,
  CheckCircle2,
  MessageCircle,
} from 'lucide-react'
import { formatWhatsAppPhone } from '@/lib/utils/whatsapp'
import {
  submitDriverOdometerAction,
  submitDriverFuelLogAction,
  submitDriverLeaveRequestAction,
} from '../portal-actions'

interface DriverPortalClientProps {
  portalData: any
  selectedDriverId: string
}

export function DriverPortalClient({ portalData, selectedDriverId }: DriverPortalClientProps) {
  const router = useRouter()

  const drivers = portalData.drivers || []
  const vehicles = portalData.vehicles || []
  const assignedTrips = portalData.assignedTrips || []
  const todayTrips = portalData.todayTrips || []
  const fuelLogs = portalData.fuelLogs || []
  const odometerLogs = portalData.odometerLogs || []
  const leaveRequests = portalData.leaveRequests || []

  const defaultVehicleId =
    assignedTrips[0]?.vehicle?.id || vehicles[0]?.id || ''

  // Odometer Form
  const [odoVehicleId, setOdoVehicleId] = useState(defaultVehicleId)
  const [odoValue, setOdoValue] = useState('')
  const [odoStage, setOdoStage] = useState<'handover' | 'return' | 'manual'>('handover')
  const [odoBookingNo, setOdoBookingNo] = useState('')
  const [odoNotes, setOdoNotes] = useState('')
  const [savingOdo, setSavingOdo] = useState(false)

  // Fuel Log Form
  const [fuelVehicleId, setFuelVehicleId] = useState(defaultVehicleId)
  const [fuelDate, setFuelDate] = useState(new Date().toISOString().slice(0, 10))
  const [fuelType, setFuelType] = useState('diesel')
  const [fuelLiters, setFuelLiters] = useState('')
  const [fuelRate, setFuelRate] = useState('')
  const [fuelOdo, setFuelOdo] = useState('')
  const [fuelStation, setFuelStation] = useState('')
  const [savingFuel, setSavingFuel] = useState(false)

  // Leave Request Form
  const [leaveDriverId, setLeaveDriverId] = useState(selectedDriverId || drivers[0]?.id || '')
  const [leaveStart, setLeaveStart] = useState(new Date().toISOString().slice(0, 10))
  const [leaveEnd, setLeaveEnd] = useState(new Date().toISOString().slice(0, 10))
  const [leaveType, setLeaveType] = useState<'annual_leave' | 'medical_leave' | 'personal' | 'training' | 'other'>('annual_leave')
  const [leaveReason, setLeaveReason] = useState('')
  const [leaveNotes, setLeaveNotes] = useState('')
  const [savingLeave, setSavingLeave] = useState(false)

  const [banner, setBanner] = useState<string | null>(null)

  const handleDriverChange = (nextId: string) => {
    if (!nextId) router.push('/dashboard/portals/driver')
    else router.push(`/dashboard/portals/driver?driverId=${nextId}`)
  }

  const handleOdometerSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingOdo(true)
    try {
      const res = await submitDriverOdometerAction({
        vehicle_id: odoVehicleId,
        odometer: Number(odoValue),
        log_stage: odoStage,
        booking_number: odoBookingNo || null,
        notes: odoNotes || null,
      })
      if (res.success) {
        setOdoValue('')
        setOdoNotes('')
        setBanner('Trip odometer reading logged & vehicle mileage updated.')
        router.refresh()
      } else {
        alert(res.error || 'Failed to save odometer reading.')
      }
    } finally {
      setSavingOdo(false)
    }
  }

  const handleFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingFuel(true)
    try {
      const res = await submitDriverFuelLogAction({
        vehicle_id: fuelVehicleId,
        driver_id: selectedDriverId || null,
        log_date: fuelDate,
        fuel_type: fuelType,
        liters: Number(fuelLiters),
        cost_per_liter: Number(fuelRate),
        odometer_reading: fuelOdo ? Number(fuelOdo) : null,
        station_name: fuelStation || null,
      })
      if (res.success) {
        setFuelLiters('')
        setFuelRate('')
        setFuelOdo('')
        setFuelStation('')
        setBanner('Fuel refill log submitted successfully.')
        router.refresh()
      } else {
        alert(res.error || 'Failed to log fuel refill.')
      }
    } finally {
      setSavingFuel(false)
    }
  }

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetDriverId = selectedDriverId || leaveDriverId
    if (!targetDriverId) {
      alert('Please select a driver.')
      return
    }
    setSavingLeave(true)
    try {
      const res = await submitDriverLeaveRequestAction({
        driver_id: targetDriverId,
        start_date: leaveStart,
        end_date: leaveEnd,
        unavailability_type: leaveType,
        reason: leaveReason,
        notes: leaveNotes || null,
      })
      if (res.success) {
        setLeaveReason('')
        setLeaveNotes('')
        setBanner('Driver leave request submitted to fleet availability schedule.')
        router.refresh()
      } else {
        alert(res.error || 'Failed to submit leave request.')
      }
    } finally {
      setSavingLeave(false)
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <UserRound size={24} className="text-amber-500" /> Driver Mobile Duty Portal
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Assigned trip schedule, passenger &amp; vehicle pickup details, start/end odometer &amp; fuel submissions, and leave requests.
          </p>
        </div>

        {drivers.length > 0 && (
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-400">Preview Driver:</span>
            <select
              value={selectedDriverId}
              onChange={(e) => handleDriverChange(e.target.value)}
              className="bg-transparent text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="">All Drivers (Duty Roster)</option>
              {drivers.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} ({d.driver_code})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{banner}</span>
          </div>
          <button onClick={() => setBanner(null)} className="underline text-[11px] font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Today&apos;s Duty Trips</span>
          <span className="font-mono font-black text-amber-500 text-xl">{todayTrips.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Assigned Trips</span>
          <span className="font-mono font-black text-blue-500 text-xl">{assignedTrips.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Fuel &amp; Odo Logs</span>
          <span className="font-mono font-black text-emerald-500 text-xl">
            {fuelLogs.length + odometerLogs.length}
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Leave Records</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl">{leaveRequests.length}</span>
        </div>
      </div>

      {/* Assigned Duty Trips */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">Assigned Duty Schedule &amp; Pickup Details</h2>
          <span className="text-xs text-slate-400">{assignedTrips.length} trips</span>
        </div>

        {assignedTrips.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 italic">No assigned trips found for selection.</div>
        ) : (
          <div className="space-y-3">
            {assignedTrips.map((t: any) => {
              const custPhone = t.booking?.customer?.whatsapp || t.booking?.customer?.mobile || ''
              const wa = formatWhatsAppPhone(custPhone)
              return (
                <div
                  key={t.id}
                  className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 space-y-3"
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-xs">
                        {t.booking?.booking_number || 'TRIP'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-600 border border-emerald-200">
                        {t.booking?.status || 'Active'}
                      </span>
                      {t.driver?.full_name && (
                        <span className="text-[11px] font-semibold text-slate-500">Driver: {t.driver.full_name}</span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {t.booking?.rental_start_at?.slice(0, 10)} → {t.booking?.rental_end_at?.slice(0, 10)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
                        <Car size={14} className="text-amber-500 shrink-0" />
                        <span>
                          {t.vehicle?.vehicle_name || 'Vehicle'} ({t.vehicle?.registration_number || 'Reg'})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <MapPin size={14} className="text-slate-400 shrink-0" />
                        <span>
                          {t.booking?.pickup_location || 'Pickup'} → {t.booking?.dropoff_location || 'Dropoff'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
                        <UserRound size={14} className="text-blue-500 shrink-0" />
                        <span>Passenger: {t.booking?.customer?.full_name || 'Customer'}</span>
                      </div>
                      {custPhone && (
                        <div className="flex items-center gap-3">
                          <a
                            href={`tel:${custPhone}`}
                            className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline font-mono"
                          >
                            <Phone size={12} /> {custPhone}
                          </a>
                          {wa && (
                            <a
                              href={`https://wa.me/${wa}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                            >
                              <MessageCircle size={12} /> WhatsApp
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Trip Odometer & Fuel Log Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Odometer Submission */}
        <form
          onSubmit={handleOdometerSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Gauge size={16} className="text-amber-500" />
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              Submit Trip Start / End Odometer
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Vehicle *</label>
              <select
                required
                value={odoVehicleId}
                onChange={(e) => setOdoVehicleId(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="">Select Vehicle...</option>
                {vehicles.map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} ({v.vehicle_name}) — {Number(v.current_mileage || 0).toLocaleString()} Km
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Stage *</label>
              <select
                value={odoStage}
                onChange={(e) => setOdoStage(e.target.value as 'handover' | 'return' | 'manual')}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="handover">Trip Start (Handover)</option>
                <option value="return">Trip End (Return)</option>
                <option value="manual">Daily Check Reading</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                Odometer Reading (Km) *
              </label>
              <input
                type="number"
                required
                min="1"
                value={odoValue}
                onChange={(e) => setOdoValue(e.target.value)}
                placeholder="e.g. 54320"
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Booking Ref (Optional)</label>
              <input
                type="text"
                value={odoBookingNo}
                onChange={(e) => setOdoBookingNo(e.target.value)}
                placeholder="e.g. TT-BK-10001"
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <input
            type="text"
            value={odoNotes}
            onChange={(e) => setOdoNotes(e.target.value)}
            placeholder="Trip / inspection notes (optional)"
            className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
          />

          <button
            type="submit"
            disabled={savingOdo}
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer disabled:opacity-50"
          >
            {savingOdo ? 'Submitting...' : 'Save Odometer Reading'}
          </button>
        </form>

        {/* Fuel Log Submission */}
        <form
          onSubmit={handleFuelSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Fuel size={16} className="text-emerald-500" />
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">Submit Fuel Refill Log</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Vehicle *</label>
              <select
                required
                value={fuelVehicleId}
                onChange={(e) => setFuelVehicleId(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="">Select Vehicle...</option>
                {vehicles.map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} ({v.vehicle_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Refill Date *</label>
              <input
                type="date"
                required
                value={fuelDate}
                onChange={(e) => setFuelDate(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Fuel Type</label>
              <select
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="diesel">Diesel</option>
                <option value="petrol">Petrol</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Litres *</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                required
                value={fuelLiters}
                onChange={(e) => setFuelLiters(e.target.value)}
                placeholder="35.5"
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">LKR / Litre *</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={fuelRate}
                onChange={(e) => setFuelRate(e.target.value)}
                placeholder="340"
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="number"
              min="1"
              value={fuelOdo}
              onChange={(e) => setFuelOdo(e.target.value)}
              placeholder="Current Odometer Km (optional)"
              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 font-mono"
            />
            <input
              type="text"
              value={fuelStation}
              onChange={(e) => setFuelStation(e.target.value)}
              placeholder="Fuel Station Name (e.g. Ceypetco Kohuwala)"
              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <button
            type="submit"
            disabled={savingFuel}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black cursor-pointer disabled:opacity-50"
          >
            {savingFuel ? 'Saving...' : 'Submit Fuel Log'}
          </button>
        </form>
      </div>

      {/* Leave Request Form & History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleLeaveSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <CalendarOff size={16} className="text-rose-500" />
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">Driver Leave Request</h2>
          </div>

          {!selectedDriverId && (
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Driver *</label>
              <select
                required
                value={leaveDriverId}
                onChange={(e) => setLeaveDriverId(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Select Driver...</option>
                {drivers.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name} ({d.driver_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) =>
                  setLeaveType(
                    e.target.value as 'annual_leave' | 'medical_leave' | 'personal' | 'training' | 'other'
                  )
                }
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
              >
                <option value="annual_leave">Annual Leave</option>
                <option value="medical_leave">Medical Leave</option>
                <option value="personal">Personal Leave</option>
                <option value="training">Training</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">From *</label>
              <input
                type="date"
                required
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">To *</label>
              <input
                type="date"
                required
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <input
            type="text"
            required
            value={leaveReason}
            onChange={(e) => setLeaveReason(e.target.value)}
            placeholder="Reason for leave *"
            className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
          />
          <textarea
            rows={2}
            value={leaveNotes}
            onChange={(e) => setLeaveNotes(e.target.value)}
            placeholder="Additional handover notes (optional)"
            className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700"
          />

          <button
            type="submit"
            disabled={savingLeave}
            className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-black cursor-pointer disabled:opacity-50"
          >
            {savingLeave ? 'Submitting...' : 'Submit Leave Request'}
          </button>
        </form>

        {/* Recent Odometer / Fuel / Leave Activity */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm border-b border-slate-100 dark:border-slate-800 pb-3">
            Recent Leave Requests &amp; Trip Logs
          </h2>

          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1 text-xs">
            {leaveRequests.map((lv: any) => (
              <div
                key={lv.id}
                className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {lv.driver?.full_name || 'Driver'} • {lv.unavailability_type.replace(/_/g, ' ')}
                  </span>
                  <div className="text-[11px] text-slate-500">{lv.reason}</div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {lv.start_at?.slice(0, 10)} → {lv.end_at?.slice(0, 10)}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[10px] font-bold uppercase">
                  {lv.status}
                </span>
              </div>
            ))}

            {fuelLogs.slice(0, 5).map((fl: any) => (
              <div
                key={fl.id}
                className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    Fuel Refill: {fl.vehicle?.registration_number || 'Vehicle'}
                  </span>
                  <div className="text-[10px] text-slate-400">
                    {fl.liters}L @ LKR {fl.cost_per_liter} ({fl.log_date})
                  </div>
                </div>
                <span className="font-mono font-bold">LKR {Number(fl.total_cost || 0).toLocaleString()}</span>
              </div>
            ))}

            {leaveRequests.length === 0 && fuelLogs.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400 italic">
                No driver leave or fuel activity logged yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
