'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { ArrowLeft, Save, AlertCircle, CheckCircle, Phone, FileText, ExternalLink, ShieldCheck, DollarSign } from 'lucide-react'
import { SUPPORTED_CURRENCIES, CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES } from '@/lib/utils/formatters'
import { getSuggestedVehicleRate, ServiceRateMode } from '@/lib/fleet/rate-helpers'
import { toast } from '@/components/ui/app-toast'

interface Props {
  customers: any[]
  vehicles: any[]
  initialCustomerId?: string
  initialLead?: any
}

export default function NewBookingForm({ customers, vehicles, initialCustomerId, initialLead }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [availStatus, setAvailStatus] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    customer_id: initialCustomerId || initialLead?.customer_id || '',
    booking_date: new Date().toISOString().split('T')[0],
    rental_start_at: initialLead?.pickup_date ? `${initialLead.pickup_date}T09:00` : `${new Date().toISOString().split('T')[0]}T09:00`,
    rental_end_at: initialLead?.return_date ? `${initialLead.return_date}T18:00` : `${new Date(Date.now() + 86400000).toISOString().split('T')[0]}T18:00`,
    pickup_location: '',
    dropoff_location: '',
    destination: initialLead?.interested_vehicle_name ? `Requested: ${initialLead.interested_vehicle_name}` : '',
    passenger_count: 1,
    special_requests: initialLead?.notes || '',
    currency: 'LKR',
    exchange_rate: 1.0,
    discount_amount: 0,
    tax_amount: 0,
    refundable_deposit: 0,
    advance_required: 0,
    status: 'confirmed',
  })

  const matchedVehicle = initialLead?.interested_vehicle_name
    ? vehicles.find((v) =>
        v.vehicle_name.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase()) ||
        v.registration_number.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase())
      )
    : null

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(matchedVehicle?.id || '')
  const [serviceMode, setServiceMode] = useState<ServiceRateMode>('self_drive')
  const [vehicleRate, setVehicleRate] = useState<number>(Number(matchedVehicle?.daily_rate || 0))
  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId)
  const isOnCallPartner = selectedVehicle?.status === 'available_on_call' || selectedVehicle?.holding_type === 'owner_held'

  const handleVehicleSelectChange = (vid: string, modeOverride?: ServiceRateMode) => {
    const mode = modeOverride || serviceMode
    setSelectedVehicleId(vid)
    if (modeOverride) setServiceMode(modeOverride)
    const v = vehicles.find((item) => item.id === vid)
    if (v) {
      setVehicleRate(getSuggestedVehicleRate(v, mode))
    } else {
      setVehicleRate(0)
    }
  }

  const safeNum = (v: unknown, fallback = 0) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : fallback
  }

  const handleCheckAvailability = async () => {
    if (!selectedVehicleId) return
    setAvailStatus('Checking availability...')
    try {
      const res = await apiRequestJson<{ isAvailable?: boolean; conflictReason?: string }>(
        '/api/bookings',
        'POST',
        {
          action: 'check_availability',
          vehicleId: selectedVehicleId,
          startAt: `${formData.rental_start_at}:00Z`,
          endAt: `${formData.rental_end_at}:00Z`,
        }
      )
      if (res.isAvailable) {
        setAvailStatus('✓ Vehicle is AVAILABLE for selected rental period.')
      } else {
        setAvailStatus(`✕ CONFLICT: ${res.conflictReason}`)
      }
    } catch {
      setAvailStatus('Could not verify availability right now. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    if (!formData.customer_id || !selectedVehicleId) {
      const msg = 'Please select both a customer and a vehicle.'
      setError(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const vehicleMaster = vehicles.find((v) => v.id === selectedVehicleId)

      const payload = {
        ...formData,
        rental_start_at: `${formData.rental_start_at}:00Z`,
        rental_end_at: `${formData.rental_end_at}:00Z`,
        passenger_count: Math.max(1, safeNum(formData.passenger_count, 1)),
        exchange_rate: safeNum(formData.exchange_rate, 1.0) || 1.0,
        discount_amount: Math.max(0, safeNum(formData.discount_amount, 0)),
        tax_amount: Math.max(0, safeNum(formData.tax_amount, 0)),
        refundable_deposit: Math.max(0, safeNum(formData.refundable_deposit || vehicleMaster?.refundable_deposit, 0)),
        advance_required: Math.max(0, safeNum(formData.advance_required, 0)),
        vehicles: [
          {
            vehicle_id: selectedVehicleId,
            rental_start_at: `${formData.rental_start_at}:00Z`,
            rental_end_at: `${formData.rental_end_at}:00Z`,
            vehicle_rate: Math.max(0, safeNum(vehicleRate || vehicleMaster?.daily_rate, 0)),
            driver_charge: 0,
            deposit_amount: Math.max(0, safeNum(vehicleMaster?.refundable_deposit, 0)),
            allowed_km: vehicleMaster?.allowed_km_per_day ? safeNum(vehicleMaster.allowed_km_per_day, 0) : undefined,
            extra_km_charge: vehicleMaster?.extra_km_charge ? safeNum(vehicleMaster.extra_km_charge, 0) : undefined,
          },
        ],
      }

      const res = await apiRequestJson<{ bookingId?: string }>('/api/bookings', 'POST', payload)
      if (!res.success || !res.bookingId) {
        const msg = res.error || 'Failed to create booking.'
        setError(msg)
        toast.error(msg)
        return
      }

      toast.success('Booking created successfully.')
      router.refresh()
      router.push(`/dashboard/bookings/${res.bookingId}`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error creating booking.'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard/bookings"
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Create New Booking</h1>
          <p className="text-xs text-slate-500">Reserve a fleet vehicle with real-time overlap validation.</p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6 shadow-sm">
        {/* Customer & Schedule */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Customer & Rental Schedule
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Customer *</label>
              <select
                required
                value={formData.customer_id}
                onChange={(e) => setFormData({ ...formData, customer_id: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="">-- Choose Customer --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.mobile})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Rental Start Date & Time *</label>
              <input
                type="datetime-local"
                required
                value={formData.rental_start_at}
                onChange={(e) => setFormData({ ...formData, rental_start_at: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Rental End Date & Time *</label>
              <input
                type="datetime-local"
                required
                value={formData.rental_end_at}
                onChange={(e) => setFormData({ ...formData, rental_end_at: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Vehicle Selection & Availability */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            2. Vehicle Selection & Availability Validation
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Assign Fleet Vehicle *</label>
              <select
                required
                value={selectedVehicleId}
                onChange={(e) => handleVehicleSelectChange(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="">-- Choose Vehicle --</option>
                {vehicles.map((v) => {
                  const isOnCall = v.status === 'available_on_call' || v.holding_type === 'owner_held'
                  return (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_name} ({v.registration_number}) {isOnCall ? '[ON-CALL PARTNER]' : ''} - Daily LKR {Number(v.daily_rate).toLocaleString()}
                    </option>
                  )
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Rental Type (Rate Mode)</label>
              <select
                value={serviceMode}
                onChange={(e) => handleVehicleSelectChange(selectedVehicleId, e.target.value as ServiceRateMode)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
              >
                <option value="self_drive">Self-Drive (Without Driver)</option>
                <option value="with_driver">With Driver (Chauffeur)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleCheckAvailability}
              className="px-4 py-2.5 bg-slate-900 text-white dark:bg-slate-800 rounded-xl text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              Check Availability
            </button>
          </div>

          {selectedVehicle && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Suggested Vehicle Rate ({formData.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={vehicleRate}
                  onChange={(e) => setVehicleRate(Number(e.target.value))}
                  className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-3 sm:pt-0">
                <span className="text-[11px] text-slate-500">Vehicle Rate Sheet:</span>
                <button
                  type="button"
                  onClick={() => handleVehicleSelectChange(selectedVehicleId, 'self_drive')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer ${
                    serviceMode === 'self_drive'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-700 dark:text-amber-300 font-bold'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Self-Drive: LKR {Number(selectedVehicle.daily_rate || 0).toLocaleString()}/day
                </button>
                {Number(selectedVehicle.selling_daily_rate_with_driver || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => handleVehicleSelectChange(selectedVehicleId, 'with_driver')}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer ${
                      serviceMode === 'with_driver'
                        ? 'bg-blue-500/20 border-blue-400 text-blue-700 dark:text-blue-300 font-bold'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    With Driver: LKR {Number(selectedVehicle.selling_daily_rate_with_driver).toLocaleString()}/day
                  </button>
                )}
              </div>
            </div>
          )}

          {/* On-Call Partner Dispatch Notice */}
          {isOnCallPartner && selectedVehicle && (
            <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-purple-700 dark:text-purple-300">
                  <Phone size={16} className="text-purple-500" />
                  <span>On-Call Partner Vehicle Notice</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-200 text-purple-800 dark:bg-purple-900 dark:text-purple-200 uppercase">
                  Owner Held
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                This vehicle is held by Owner: <strong>{selectedVehicle.owner_contact_name || 'Partner Owner'}</strong>
                {selectedVehicle.owner_contact_phone && (
                  <span>
                    {' '}(<a href={`tel:${selectedVehicle.owner_contact_phone}`} className="text-purple-600 underline font-mono">{selectedVehicle.owner_contact_phone}</a>)
                  </span>
                )}.
                {selectedVehicle.agreed_payout_rate ? (
                  <span> Negotiated Payout Rate: <strong className="font-mono text-purple-700 dark:text-purple-300">LKR {Number(selectedVehicle.agreed_payout_rate).toLocaleString()} /day</strong>.</span>
                ) : null}
              </p>
              <div className="pt-2 flex items-center justify-between border-t border-purple-500/20">
                <span className="text-[11px] text-slate-500">Call owner to confirm vehicle dispatch for this booking.</span>
                <Link
                  href={`/dashboard/agreements/owner/new?vehicle_id=${selectedVehicle.id}`}
                  target="_blank"
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-lg text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <FileText size={13} />
                  <span>Confirm Dispatch & Draft Owner Agreement</span>
                  <ExternalLink size={11} />
                </Link>
              </div>
            </div>
          )}

          {availStatus && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200">
              {availStatus}
            </div>
          )}
        </div>

        {/* Section 3: Currency & Pricing */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <DollarSign size={15} />
            <span>3. Currency & Financial Terms</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Currency</label>
              <select
                value={formData.currency}
                onChange={(e) => {
                  const cur = e.target.value
                  const newRate = cur === 'LKR' ? 1.0 : (Number(DEFAULT_EXCHANGE_RATES[cur as keyof typeof DEFAULT_EXCHANGE_RATES]) || 1.0)
                  setFormData({ ...formData, currency: cur, exchange_rate: newRate })
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-bold"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c} ({CURRENCY_SYMBOLS[c] || c})</option>
                ))}
              </select>
            </div>

            {formData.currency !== 'LKR' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Exchange Rate (1 {formData.currency} in LKR)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={formData.exchange_rate}
                  onChange={(e) => setFormData({ ...formData, exchange_rate: Number(e.target.value) })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Advance Required ({formData.currency})
              </label>
              <input
                type="number"
                min="0"
                value={formData.advance_required}
                onChange={(e) => setFormData({ ...formData, advance_required: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <Link
            href="/dashboard/bookings"
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Save size={16} />
            <span>{loading ? 'Creating...' : 'Create Booking'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
