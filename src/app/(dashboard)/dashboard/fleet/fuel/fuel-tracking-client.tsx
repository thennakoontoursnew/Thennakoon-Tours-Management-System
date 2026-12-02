'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Fuel, Plus, Trash2, Pencil, Filter, AlertCircle, Car, Gauge, Search, RotateCcw, TrendingUp } from 'lucide-react'
import { createFuelLogAction, updateFuelLogAction, deleteFuelLogAction } from './fuel-actions'

interface FuelLog {
  id: string
  vehicle_id: string
  driver_id?: string | null
  log_date: string
  fuel_type: string
  liters: number
  cost_per_liter: number
  total_cost: number
  odometer_reading?: number | null
  is_full_tank?: boolean
  km_since_last_refuel?: number | null
  km_per_liter?: number | null
  liters_per_100km?: number | null
  station_name?: string | null
  station_location?: string | null
  receipt_number?: string | null
  notes?: string | null
  vehicle?: { id?: string; vehicle_name: string; registration_number: string }
  driver?: { full_name: string }
}

interface Vehicle {
  id: string
  vehicle_name: string
  registration_number: string
  fuel_type?: string
  current_mileage?: number | null
}

interface Driver {
  id: string
  full_name: string
}

interface FuelTrackingClientProps {
  fuelLogs: FuelLog[]
  vehicles: Vehicle[]
  drivers: Driver[]
  analytics: {
    totalCost: number
    totalLiters: number
    avgCostPerLiter: number
    avgKmPerLiter: number
    trackedKm: number
    logsThisMonth: number
    costThisMonth: number
  }
}

const FUEL_TYPES = ['diesel', 'petrol', 'electric', 'hybrid', 'cng', 'lpg']

function FuelLogModal({
  onClose,
  vehicles,
  drivers,
  initialLog,
}: {
  onClose: () => void
  vehicles: Vehicle[]
  drivers: Driver[]
  initialLog?: FuelLog | null
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const isEditing = Boolean(initialLog?.id)

  const [form, setForm] = useState(() =>
    initialLog?.id
      ? {
          vehicle_id: initialLog.vehicle_id || '',
          driver_id: initialLog.driver_id || '',
          log_date: initialLog.log_date || today,
          fuel_type: initialLog.fuel_type || 'diesel',
          liters: String(initialLog.liters ?? ''),
          cost_per_liter: String(initialLog.cost_per_liter ?? ''),
          odometer_reading:
            initialLog.odometer_reading !== null && initialLog.odometer_reading !== undefined
              ? String(initialLog.odometer_reading)
              : '',
          is_full_tank: initialLog.is_full_tank !== undefined ? Boolean(initialLog.is_full_tank) : true,
          station_name: initialLog.station_name || '',
          station_location: initialLog.station_location || '',
          receipt_number: initialLog.receipt_number || '',
          notes: initialLog.notes || '',
        }
      : {
          vehicle_id: vehicles[0]?.id || '',
          driver_id: '',
          log_date: today,
          fuel_type: vehicles[0]?.fuel_type || 'diesel',
          liters: '',
          cost_per_liter: '',
          odometer_reading: '',
          is_full_tank: true,
          station_name: '',
          station_location: '',
          receipt_number: '',
          notes: '',
        }
  )

  const totalCost = form.liters && form.cost_per_liter ? (Number(form.liters) * Number(form.cost_per_liter)).toFixed(2) : '0.00'

  const handleVehicleChange = (newVehicleId: string) => {
    const picked = vehicles.find((v) => v.id === newVehicleId)
    setForm((prev) => ({
      ...prev,
      vehicle_id: newVehicleId,
      fuel_type: picked?.fuel_type || prev.fuel_type,
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.vehicle_id) {
      setError('Please select a vehicle')
      return
    }
    if (!form.liters || !form.cost_per_liter) {
      setError('Liters and cost per liter are required')
      return
    }
    setSaving(true)
    setError('')

    try {
      const result = isEditing && initialLog?.id
        ? await updateFuelLogAction(initialLog.id, form)
        : await createFuelLogAction(form)
      if (result?.error) {
        setError(result.error)
        return
      }
      router.refresh()
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 p-5 flex items-center justify-between z-10">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-400/10 rounded-lg">
              <Fuel size={18} className="text-emerald-600" />
            </div>
            <h2 className="font-black text-slate-900 dark:text-white text-base">
              {isEditing ? 'Edit Fuel Entry' : 'Log Fuel Entry'}
            </h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xl font-bold cursor-pointer">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-600 dark:text-rose-400 text-sm">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {vehicles.length === 0 && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-700 dark:text-amber-300">
              No fleet vehicles registered yet. Add a vehicle in Fleet Management before recording fuel logs.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                Vehicle <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={form.vehicle_id}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <option value="">Select vehicle...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicle_name} ({v.registration_number})
                    {v.current_mileage ? ` — ${Number(v.current_mileage).toLocaleString()} KM` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                Date <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="date"
                value={form.log_date}
                onChange={(e) => setForm({ ...form, log_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Driver</label>
              <select
                value={form.driver_id}
                onChange={(e) => setForm({ ...form, driver_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <option value="">No driver</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Fuel Type</label>
              <select
                value={form.fuel_type}
                onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                {FUEL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                Liters <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="number"
                min="0.1"
                step="0.01"
                value={form.liters}
                onChange={(e) => setForm({ ...form, liters: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                LKR / Liter <span className="text-rose-500">*</span>
              </label>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={form.cost_per_liter}
                onChange={(e) => setForm({ ...form, cost_per_liter: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block">Total Cost</span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_full_tank}
                  onChange={(e) => setForm({ ...form, is_full_tank: e.target.checked })}
                  className="rounded border-emerald-400 accent-emerald-600"
                />
                <span>Full Tank Refill (computes KM/L vs previous odometer)</span>
              </label>
            </div>
            <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-lg">
              LKR {Number(totalCost).toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Odometer (KM)</label>
              <input
                type="number"
                min="0"
                value={form.odometer_reading}
                onChange={(e) => setForm({ ...form, odometer_reading: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="Current KM reading"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Receipt No.</label>
              <input
                type="text"
                value={form.receipt_number}
                onChange={(e) => setForm({ ...form, receipt_number: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="Receipt number"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Station Name</label>
              <input
                type="text"
                value={form.station_name}
                onChange={(e) => setForm({ ...form, station_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="Fuel station (e.g. Ceypetco / LIOC)"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Location</label>
              <input
                type="text"
                value={form.station_location}
                onChange={(e) => setForm({ ...form, station_location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="City / area"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                placeholder="Optional notes"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || vehicles.length === 0}
              className="px-5 py-2 rounded-xl text-sm font-bold bg-emerald-500 text-white hover:bg-emerald-400 transition-all disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Log Fuel Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function FuelTrackingClient({ fuelLogs, vehicles, drivers, analytics }: FuelTrackingClientProps) {
  const router = useRouter()
  const [showModal, setShowModal] = useState(false)
  const [editingLog, setEditingLog] = useState<FuelLog | null>(null)
  const [vehicleFilter, setVehicleFilter] = useState('')
  const [fuelTypeFilter, setFuelTypeFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return fuelLogs.filter((log) => {
      if (vehicleFilter && log.vehicle_id !== vehicleFilter) return false
      if (fuelTypeFilter && log.fuel_type !== fuelTypeFilter) return false
      if (!q) return true
      const hay = [
        log.vehicle?.vehicle_name,
        log.vehicle?.registration_number,
        log.driver?.full_name,
        log.station_name,
        log.station_location,
        log.receipt_number,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [fuelLogs, vehicleFilter, fuelTypeFilter, searchQuery])

  const perVehicleSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        vehicleId: string
        name: string
        plate: string
        cost: number
        liters: number
        trackedKm: number
        trackedLiters: number
        logsCount: number
      }
    >()
    for (const log of fuelLogs) {
      const vid = log.vehicle_id
      const cur = map.get(vid) || {
        vehicleId: vid,
        name: log.vehicle?.vehicle_name || 'Vehicle',
        plate: log.vehicle?.registration_number || 'N/A',
        cost: 0,
        liters: 0,
        trackedKm: 0,
        trackedLiters: 0,
        logsCount: 0,
      }
      cur.cost += Number(log.total_cost || 0)
      cur.liters += Number(log.liters || 0)
      cur.logsCount += 1
      if (Number(log.km_per_liter || 0) > 0 && Number(log.km_since_last_refuel || 0) > 0) {
        cur.trackedKm += Number(log.km_since_last_refuel || 0)
        cur.trackedLiters += Number(log.liters || 0)
      }
      map.set(vid, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost)
  }, [fuelLogs])

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this fuel log entry? Linked finance expense will also be removed.')) return
    setDeletingId(id)
    try {
      await deleteFuelLogAction(id)
      router.refresh()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      {showModal && (
        <FuelLogModal
          key={editingLog?.id || 'new'}
          onClose={() => {
            setShowModal(false)
            setEditingLog(null)
          }}
          vehicles={vehicles}
          drivers={drivers}
          initialLog={editingLog}
        />
      )}

      <div className="space-y-6 max-w-6xl mx-auto pb-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Fuel Tracking</h1>
            <p className="text-slate-500 text-xs mt-1">
              Monitor vehicle refueling, odometer-based KM/L efficiency, and automated Finance expense sync.
            </p>
          </div>
          <button
            onClick={() => {
              setEditingLog(null)
              setShowModal(true)
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-emerald-500 text-white hover:bg-emerald-400 transition-all shadow-sm cursor-pointer"
          >
            <Plus size={16} />
            Log Fuel Entry
          </button>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Fuel Cost</span>
            <span className="font-mono font-black text-slate-900 dark:text-white text-base">
              LKR {analytics.totalCost.toLocaleString()}
            </span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-emerald-500 block">Total Liters</span>
            <span className="font-mono font-black text-emerald-500 text-base">
              {analytics.totalLiters.toLocaleString(undefined, { maximumFractionDigits: 1 })} L
            </span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-amber-500 block">Avg Cost / Liter</span>
            <span className="font-mono font-black text-amber-500 text-base">
              LKR {analytics.avgCostPerLiter.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-cyan-500 block">Fleet Avg KM/L</span>
            <span className="font-mono font-black text-cyan-500 text-base">
              {analytics.avgKmPerLiter > 0 ? `${analytics.avgKmPerLiter} KM/L` : '—'}
            </span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-blue-500 block">This Month Logs</span>
            <span className="font-mono font-black text-blue-500 text-base">{analytics.logsThisMonth}</span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-purple-500 block">Month Spend</span>
            <span className="font-mono font-black text-purple-500 text-base">
              LKR {analytics.costThisMonth.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Per-Vehicle Fuel Summary Cards */}
        {perVehicleSummary.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
              <TrendingUp size={14} className="text-emerald-500" />
              <span>Vehicle Fuel Consumption &amp; Efficiency Breakdown</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {perVehicleSummary.slice(0, 4).map((v) => {
                const eff = v.trackedLiters > 0 ? (v.trackedKm / v.trackedLiters).toFixed(2) : null
                return (
                  <button
                    key={v.vehicleId}
                    type="button"
                    onClick={() => setVehicleFilter(vehicleFilter === v.vehicleId ? '' : v.vehicleId)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      vehicleFilter === v.vehicleId
                        ? 'border-emerald-500 bg-emerald-500/5'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 hover:border-emerald-400/50'
                    }`}
                  >
                    <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{v.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {v.plate} &bull; {v.logsCount} fill(s)
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs font-mono">
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">{v.liters.toFixed(1)} L</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">LKR {v.cost.toLocaleString()}</span>
                    </div>
                    {eff && (
                      <div className="mt-1 text-[10px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        Efficiency: {eff} KM/L ({v.trackedKm.toLocaleString()} km)
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <Filter size={14} className="text-slate-400" />
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search vehicle, plate, driver, station, receipt..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
          </div>
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            <option value="">All Vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicle_name} ({v.registration_number})
              </option>
            ))}
          </select>
          <select
            value={fuelTypeFilter}
            onChange={(e) => setFuelTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            <option value="">All Fuel Types</option>
            {FUEL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
          {(vehicleFilter || fuelTypeFilter || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setVehicleFilter('')
                setFuelTypeFilter('')
                setSearchQuery('')
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} /> Reset
            </button>
          )}
          <span className="text-xs text-slate-400 ml-auto">{filtered.length} entries</span>
        </div>

        {/* Fuel Logs Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3">
                <Fuel size={24} className="text-slate-400" />
              </div>
              <p className="text-slate-500 text-sm font-medium">
                {fuelLogs.length === 0 ? 'No fuel logs yet' : 'No matching fuel logs'}
              </p>
              <p className="text-slate-400 text-xs mt-1">
                {fuelLogs.length === 0
                  ? 'Start logging fuel entries to track fleet consumption, KM/L efficiency, and expenses.'
                  : 'Clear filters to inspect all recorded fuel logs.'}
              </p>
              {fuelLogs.length === 0 && (
                <button
                  onClick={() => {
                    setEditingLog(null)
                    setShowModal(true)
                  }}
                  className="mt-4 px-4 py-2 text-sm font-bold bg-emerald-500 text-white rounded-xl hover:bg-emerald-400 transition-all cursor-pointer"
                >
                  <Plus size={14} className="inline mr-1" /> Log First Entry
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <th className="text-left text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Date</th>
                    <th className="text-left text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Vehicle</th>
                    <th className="text-left text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Driver</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Liters</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Cost/L</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Total</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Odometer</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Efficiency</th>
                    <th className="text-left text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Station</th>
                    <th className="text-right text-[10px] font-bold uppercase text-slate-400 px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-slate-900 dark:text-white">{log.log_date}</div>
                        <div className="text-[10px] uppercase font-bold text-slate-400">{log.fuel_type}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Car size={13} className="text-slate-400 shrink-0" />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white text-xs">
                              {log.vehicle?.vehicle_name || '—'}
                            </div>
                            <div className="text-[10px] text-slate-400">{log.vehicle?.registration_number}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {log.driver?.full_name || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {Number(log.liters).toLocaleString()} L
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                          LKR {Number(log.cost_per_liter).toFixed(2)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          LKR {Number(log.total_cost).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {log.odometer_reading ? (
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-400 flex items-center justify-end gap-1">
                            <Gauge size={11} /> {Number(log.odometer_reading).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {log.km_per_liter ? (
                          <div>
                            <span className="font-mono font-bold text-xs text-cyan-600 dark:text-cyan-400">
                              {Number(log.km_per_liter).toFixed(2)} KM/L
                            </span>
                            {log.km_since_last_refuel && (
                              <div className="text-[10px] font-mono text-slate-400">
                                +{Number(log.km_since_last_refuel).toLocaleString()} km
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs text-slate-600 dark:text-slate-400">{log.station_name || '—'}</div>
                        {log.station_location && <div className="text-[10px] text-slate-400">{log.station_location}</div>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              setEditingLog(log)
                              setShowModal(true)
                            }}
                            className="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg transition-colors cursor-pointer"
                            title="Edit fuel log"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => handleDelete(log.id)}
                            disabled={deletingId === log.id}
                            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-colors cursor-pointer"
                            title="Delete fuel log"
                          >
                            {deletingId === log.id ? '...' : <Trash2 size={14} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase">
                      Total ({filtered.length} entries)
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                      {filtered.reduce((s, l) => s + Number(l.liters), 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} L
                    </td>
                    <td></td>
                    <td className="px-4 py-3 text-right font-mono font-black text-slate-900 dark:text-white">
                      LKR {filtered.reduce((s, l) => s + Number(l.total_cost), 0).toLocaleString()}
                    </td>
                    <td colSpan={4}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
