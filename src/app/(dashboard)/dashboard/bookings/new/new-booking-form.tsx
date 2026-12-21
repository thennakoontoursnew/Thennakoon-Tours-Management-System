'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { ArrowLeft, Save, AlertCircle, Phone, FileText, ExternalLink, DollarSign } from 'lucide-react'
import { SUPPORTED_CURRENCIES, CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES } from '@/lib/utils/formatters'
import { calculateRentalDuration, formatDurationBreakdownBadge, getBillableUnitsForRateType, deriveUnitRateForRateType, type RentalRateType } from '@/lib/utils/rental-duration'
import { getSuggestedVehicleRate, ServiceRateMode } from '@/lib/fleet/rate-helpers'
import type { BlockingInterval } from '@/lib/fleet/vehicle-availability'
import { useVehicleAvailability } from '@/hooks/use-vehicle-availability'
import { VehicleAvailabilityBar, VehicleConflictBanner } from '@/components/quotations/vehicle-availability-bar'
import { SearchableCustomerCombobox } from '@/components/shared/searchable-customer-combobox'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'
import QuickCustomerModal from '../../quotations/new/quick-customer-modal'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { toast } from '@/components/ui/app-toast'
import { DIVISION_META, type BusinessDivision, type DivisionAccess } from '@/lib/divisions/division-config'

interface BookingCustomerOption {
  id: string
  customer_code?: string | null
  full_name?: string | null
  mobile?: string | null
  whatsapp?: string | null
  nic?: string | null
  passport_number?: string | null
  company_name?: string | null
  email?: string | null
}

interface BookingVehicleOption {
  id: string
  vehicle_code?: string | null
  vehicle_name: string
  brand?: string | null
  model?: string | null
  fuel_type?: string | null
  transmission?: string | null
  registration_number: string
  status?: string | null
  holding_type?: string | null
  owner_contact_name?: string | null
  owner_contact_phone?: string | null
  agreed_payout_rate?: number | null
  daily_rate?: number | null
  monthly_rate?: number | null
  selling_daily_rate_with_driver?: number | null
  selling_monthly_rate_with_driver?: number | null
  driver_bata_per_day?: number | null
  refundable_deposit?: number | null
  allowed_km_per_day?: number | null
  extra_km_charge?: number | null
}

interface BookingLeadPrefill {
  id?: string
  customer_id?: string | null
  business_division?: string | null
  pickup_date?: string | null
  return_date?: string | null
  interested_vehicle_name?: string | null
  notes?: string | null
}

interface Props {
  customers: BookingCustomerOption[]
  vehicles: BookingVehicleOption[]
  initialBlockingIntervals?: BlockingInterval[]
  initialCustomerId?: string
  initialLead?: BookingLeadPrefill | null
  initialDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}

export default function NewBookingForm({
  customers,
  vehicles,
  initialBlockingIntervals = [],
  initialCustomerId,
  initialLead,
  initialDivision = 'rent_a_car',
  divisionAccess = 'both',
}: Props) {
  const router = useRouter()
  const resolvedDefaultDivision: BusinessDivision =
    divisionAccess === 'rent_a_car' || divisionAccess === 'hiring'
      ? divisionAccess
      : initialLead?.business_division === 'hiring' || initialLead?.business_division === 'rent_a_car'
      ? initialLead.business_division
      : initialDivision
  const [customersList, setCustomersList] = useState<BookingCustomerOption[]>(customers || [])
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [showUnavailableVehicles, setShowUnavailableVehicles] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [availStatus, setAvailStatus] = useState<string | null>(null)

  const [formData, setFormData] = useState(() => {
    const nowMs = Date.now()
    const todayStr = new Date(nowMs).toISOString().split('T')[0]
    const tomorrowStr = new Date(nowMs + 86400000).toISOString().split('T')[0]
    return {
      business_division: resolvedDefaultDivision,
      customer_id: initialCustomerId || initialLead?.customer_id || '',
      booking_date: todayStr,
      rental_start_at: initialLead?.pickup_date ? `${initialLead.pickup_date}T09:00` : `${todayStr}T09:00`,
      rental_end_at: initialLead?.return_date ? `${initialLead.return_date}T09:00` : `${tomorrowStr}T09:00`,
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
    }
  })

  const matchedVehicle = initialLead?.interested_vehicle_name
    ? vehicles.find((v) =>
        v.vehicle_name.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase()) ||
        v.registration_number.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase())
      )
    : null

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(matchedVehicle?.id || '')
  const [serviceMode, setServiceMode] = useState<ServiceRateMode>(
    resolvedDefaultDivision === 'hiring' ? 'with_driver' : 'self_drive'
  )
  const [rateType, setRateType] = useState<RentalRateType>('daily')
  const [vehicleRate, setVehicleRate] = useState<number>(
    matchedVehicle
      ? getSuggestedVehicleRate(
          matchedVehicle,
          resolvedDefaultDivision === 'hiring' ? 'with_driver' : 'self_drive'
        )
      : 0
  )
  const [allowedKm, setAllowedKm] = useState<number>(Number(matchedVehicle?.allowed_km_per_day || 100))
  const [extraKmRate, setExtraKmRate] = useState<number>(Number(matchedVehicle?.extra_km_charge || 50))
  const [manualUnits, setManualUnits] = useState<string>('')
  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId)
  const isOnCallPartner = selectedVehicle?.status === 'available_on_call' || selectedVehicle?.holding_type === 'owner_held'

  const rentalDuration = useMemo(
    () => calculateRentalDuration(formData.rental_start_at, formData.rental_end_at),
    [formData.rental_start_at, formData.rental_end_at]
  )

  const {
    availabilityMap,
    availableCount,
    unavailableCount,
    isRefreshing: isAvailabilityRefreshing,
    dateRangeLabel,
  } = useVehicleAvailability({
    vehicles,
    initialBlockingIntervals,
    startDate: formData.rental_start_at,
    endDate: formData.rental_end_at,
  })
  const selectedVehicleAvailability = selectedVehicleId ? availabilityMap[selectedVehicleId] : undefined
  const vehicleConflictReason =
    selectedVehicleAvailability && !selectedVehicleAvailability.isAvailable
      ? selectedVehicleAvailability.primaryReason
      : null
  const autoBillableUnits = useMemo(
    () => getBillableUnitsForRateType(rentalDuration, rateType),
    [rentalDuration, rateType]
  )
  const effectiveUnits = manualUnits !== '' && Number(manualUnits) > 0 ? Number(manualUnits) : autoBillableUnits
  const computedTotalCharge = Math.max(0, Math.round(Number(vehicleRate || 0) * effectiveUnits * 100) / 100)

  const handleScheduleChange = (field: 'rental_start_at' | 'rental_end_at', val: string) => {
    setFormData((prev) => ({ ...prev, [field]: val }))
    setManualUnits('')
  }

  const handleRateTypeChange = (nextRateType: RentalRateType) => {
    setRateType(nextRateType)
    setManualUnits('')
    if (selectedVehicle) {
      const baseDaily = getSuggestedVehicleRate(selectedVehicle, serviceMode)
      const explicitMonthly = serviceMode === 'self_drive' ? Number(selectedVehicle.monthly_rate || 0) : 0
      setVehicleRate(deriveUnitRateForRateType(baseDaily, nextRateType, explicitMonthly))
    }
  }

  const handleVehicleSelectChange = (vid: string, modeOverride?: ServiceRateMode, rateTypeOverride?: RentalRateType) => {
    const mode = modeOverride || serviceMode
    const rType = rateTypeOverride || rateType
    setSelectedVehicleId(vid)
    if (modeOverride) setServiceMode(modeOverride)
    if (rateTypeOverride) setRateType(rateTypeOverride)
    const v = vehicles.find((item) => item.id === vid)
    if (v) {
      const baseDaily = getSuggestedVehicleRate(v, mode)
      const explicitMonthly = mode === 'self_drive' ? Number(v.monthly_rate || 0) : 0
      setVehicleRate(deriveUnitRateForRateType(baseDaily, rType, explicitMonthly))
      setAllowedKm(Number(v.allowed_km_per_day || 100))
      setExtraKmRate(Number(v.extra_km_charge || 50))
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
    const valRes = validateRequiredRules([
      {
        key: 'customer_id',
        label: 'Customer',
        valid: Boolean(formData.customer_id?.trim()),
        message: 'Please select or add a customer',
        elementId: 'bk-customer-combobox',
      },
      {
        key: 'rental_start_at',
        label: 'Rental Start Date & Time',
        valid: Boolean(formData.rental_start_at?.trim()),
        elementId: 'bk-rental-start',
      },
      {
        key: 'rental_end_at',
        label: 'Rental End Date & Time',
        valid:
          Boolean(formData.rental_end_at?.trim()) &&
          (!formData.rental_start_at || formData.rental_end_at > formData.rental_start_at),
        message: !formData.rental_end_at?.trim()
          ? 'This field is required'
          : 'Return date & time must be after start date & time',
        elementId: 'bk-rental-end',
      },
      {
        key: 'vehicle_id',
        label: 'Fleet Vehicle',
        valid: Boolean(selectedVehicleId?.trim()),
        message: 'Please assign an available vehicle',
        elementId: 'bk-vehicle-combobox',
      },
    ])
    if (!valRes.valid) {
      setFieldErrors(valRes.errors)
      setError(valRes.summary)
      toast.error(valRes.summary)
      scrollAndFocusField(valRes.firstElementId)
      return
    }
    setFieldErrors({})
    if (vehicleConflictReason) {
      const msg = `Selected vehicle is not available for these dates (${vehicleConflictReason}). Please pick an available vehicle.`
      setError(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const vehicleMaster = vehicles.find((v) => v.id === selectedVehicleId)

      const isHiringDiv = formData.business_division === 'hiring'
      const defaultDeposit = isHiringDiv
        ? 0
        : safeNum(vehicleMaster?.refundable_deposit, 0)
      const payload = {
        ...formData,
        rental_start_at: `${formData.rental_start_at}:00Z`,
        rental_end_at: `${formData.rental_end_at}:00Z`,
        passenger_count: Math.max(1, safeNum(formData.passenger_count, 1)),
        exchange_rate: safeNum(formData.exchange_rate, 1.0) || 1.0,
        discount_amount: Math.max(0, safeNum(formData.discount_amount, 0)),
        tax_amount: Math.max(0, safeNum(formData.tax_amount, 0)),
        refundable_deposit: Math.max(0, safeNum(formData.refundable_deposit || defaultDeposit, 0)),
        advance_required: Math.max(0, safeNum(formData.advance_required, 0)),
        vehicles: [
          {
            vehicle_id: selectedVehicleId,
            rental_start_at: `${formData.rental_start_at}:00Z`,
            rental_end_at: `${formData.rental_end_at}:00Z`,
            vehicle_rate: Math.max(0, safeNum(computedTotalCharge || (vehicleMaster ? Number(vehicleMaster.daily_rate || 0) * effectiveUnits : 0), 0)),
            driver_charge: 0,
            deposit_amount: Math.max(0, defaultDeposit),
            allowed_km: Math.max(0, safeNum(allowedKm, 0)) || undefined,
            extra_km_charge: Math.max(0, safeNum(extraKmRate, 0)) || undefined,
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

      <form noValidate onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Booking Business Division</p>
            <p className="text-[11px] text-slate-400">
              {formData.business_division === 'hiring'
                ? 'Hiring (With Driver) — Uses HBK sequential numbering while sharing live fleet availability.'
                : 'Rent-a-Car (Self-Drive) — Uses BK sequential numbering while sharing live fleet availability.'}
            </p>
          </div>
          {divisionAccess === 'both' ? (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 gap-1">
              {(['rent_a_car', 'hiring'] as const).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => {
                    const nextMode: ServiceRateMode = div === 'hiring' ? 'with_driver' : 'self_drive'
                    setFormData((prev) => ({
                      ...prev,
                      business_division: div,
                      refundable_deposit: div === 'hiring' ? 0 : prev.refundable_deposit,
                    }))
                    if (selectedVehicleId) {
                      handleVehicleSelectChange(selectedVehicleId, nextMode)
                    } else {
                      setServiceMode(nextMode)
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    formData.business_division === div
                      ? div === 'hiring'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-400 text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {DIVISION_META[div].shortLabel}
                </button>
              ))}
            </div>
          ) : (
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {DIVISION_META[formData.business_division].label}
            </span>
          )}
        </div>

        {/* Customer & Schedule */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Customer & Rental Schedule
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Customer <RequiredMark />
              </label>
              <SearchableCustomerCombobox
                id="bk-customer-combobox"
                customers={customersList}
                value={formData.customer_id}
                onChange={(cid, custObj) => {
                  if (custObj && !customersList.some((c) => c.id === cid)) {
                    setCustomersList((prev) => [custObj, ...prev])
                  }
                  setFormData((prev) => ({ ...prev, customer_id: cid }))
                  if (fieldErrors.customer_id) setFieldErrors((p) => ({ ...p, customer_id: '' }))
                }}
                onQuickAddClick={() => setIsCustomerModalOpen(true)}
                hasError={Boolean(fieldErrors.customer_id)}
                required
              />
              <FieldErrorMessage message={fieldErrors.customer_id} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rental Start Date & Time <RequiredMark />
              </label>
              <input
                id="bk-rental-start"
                type="datetime-local"
                required
                value={formData.rental_start_at}
                onChange={(e) => {
                  handleScheduleChange('rental_start_at', e.target.value)
                  if (fieldErrors.rental_start_at) setFieldErrors((p) => ({ ...p, rental_start_at: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.rental_start_at)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_start_at} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rental End Date & Time <RequiredMark />
              </label>
              <input
                id="bk-rental-end"
                type="datetime-local"
                required
                value={formData.rental_end_at}
                onChange={(e) => {
                  handleScheduleChange('rental_end_at', e.target.value)
                  if (fieldErrors.rental_end_at) setFieldErrors((p) => ({ ...p, rental_end_at: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.rental_end_at)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_end_at} />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-amber-700 dark:text-amber-300">Calculated Duration:</span>
              <span className="font-black text-slate-900 dark:text-white">
                {formatDurationBreakdownBadge(rentalDuration)}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              24h = 1 day • 30d = 1 month • 365d = 1 year
            </span>
          </div>
        </div>

        {/* Vehicle Selection & Availability */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
              2. Vehicle Selection & Availability Validation
            </h3>
            <VehicleAvailabilityBar
              availableCount={availableCount}
              unavailableCount={unavailableCount}
              dateRangeLabel={dateRangeLabel}
              showUnavailable={showUnavailableVehicles}
              onToggleShowUnavailable={setShowUnavailableVehicles}
              isRefreshing={isAvailabilityRefreshing}
            />
          </div>
          {vehicleConflictReason && <VehicleConflictBanner reason={vehicleConflictReason} />}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Assign Fleet Vehicle <RequiredMark />
              </label>
              <SearchableVehicleCombobox
                id="bk-vehicle-combobox"
                vehicles={vehicles}
                value={selectedVehicleId}
                onChange={(vid) => {
                  handleVehicleSelectChange(vid)
                  if (fieldErrors.vehicle_id) setFieldErrors((p) => ({ ...p, vehicle_id: '' }))
                }}
                availabilityMap={availabilityMap}
                showUnavailable={showUnavailableVehicles}
                hasConflict={Boolean(vehicleConflictReason)}
                hasError={Boolean(fieldErrors.vehicle_id)}
                required
              />
              <FieldErrorMessage message={fieldErrors.vehicle_id} />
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
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Rate Basis</label>
                  <select
                    value={rateType}
                    onChange={(e) => handleRateTypeChange(e.target.value as RentalRateType)}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
                  >
                    <option value="daily">Daily (24h/day)</option>
                    <option value="monthly">Monthly (30d/mo)</option>
                    <option value="yearly">Yearly (365d/yr)</option>
                    <option value="hourly">Hourly</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      {rateType === 'monthly' ? 'Months (30d)' : rateType === 'yearly' ? 'Years (365d)' : rateType === 'hourly' ? 'Hours' : 'Days (24h)'} / Qty
                    </label>
                    {manualUnits !== '' && (
                      <button
                        type="button"
                        onClick={() => setManualUnits('')}
                        className="text-[10px] font-bold text-amber-600 hover:underline cursor-pointer"
                      >
                        Sync
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={manualUnits !== '' ? manualUnits : autoBillableUnits}
                    onChange={(e) => setManualUnits(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Unit Rate ({formData.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={vehicleRate}
                    onChange={(e) => setVehicleRate(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
                  />
                </div>
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Calculated Total</span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm">
                    {formData.currency} {computedTotalCharge.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Allowed KM ({formData.business_division === 'hiring' ? 'Package Total KM' : 'Mileage Allowance'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={allowedKm}
                    onChange={(e) => setAllowedKm(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Extra KM Rate ({formData.currency} / km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={extraKmRate}
                    onChange={(e) => setExtraKmRate(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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

      <QuickCustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onCustomerCreated={(newCust) => {
          setCustomersList((prev) => [newCust, ...prev])
          setFormData((prev) => ({ ...prev, customer_id: newCust.id }))
        }}
      />
    </div>
  )
}
