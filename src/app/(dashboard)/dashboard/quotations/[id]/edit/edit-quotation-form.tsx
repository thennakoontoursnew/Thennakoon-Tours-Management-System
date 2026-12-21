'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'
import { normalizeNewlines, SUPPORTED_CURRENCIES, CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES } from '@/lib/utils/formatters'
import {
  DIVISION_META,
  normalizeBusinessDivision,
  type BusinessDivision,
  type DivisionAccess,
} from '@/lib/divisions/division-config'
import {
  formatDeliveryDateLabel,
  resolveHiringBankDetails,
  resolveHiringTermsList,
} from '@/lib/divisions/hiring-quotation-defaults'
import {
  calculateRentalDuration,
  deriveUnitRateForRateType,
  formatDurationBreakdownBadge,
  getBillableUnitsForRateType,
  type RentalRateType,
} from '@/lib/utils/rental-duration'
import { getSuggestedVehicleRate, ServiceRateMode } from '@/lib/fleet/rate-helpers'
import type { BlockingInterval } from '@/lib/fleet/vehicle-availability'
import { useVehicleAvailability } from '@/hooks/use-vehicle-availability'
import {
  VehicleAvailabilityBar,
  VehicleConflictBanner,
} from '@/components/quotations/vehicle-availability-bar'
import { SearchableCustomerCombobox } from '@/components/shared/searchable-customer-combobox'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'
import { DocumentPdfPreviewModal } from '@/components/shared/document-pdf-preview-modal'
import { usePdfPreview } from '@/hooks/use-pdf-preview'
import { generateQuotationPDF } from '@/lib/documents/quotation-pdf'
import { buildQuotationPreviewPayload, fetchClientCompanySettingsCached } from '@/lib/documents/preview-snapshot-builders'
import QuickCustomerModal from '../../new/quick-customer-modal'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { ArrowLeft, Save, Plus, Trash2, AlertCircle, FileText, Building2, User, Calculator, ShieldAlert, Eye } from 'lucide-react'

interface Props {
  quotation: any
  customers: any[]
  vehicles: any[]
  initialBlockingIntervals?: BlockingInterval[]
  companySettings?: Record<string, unknown>
  divisionAccess?: DivisionAccess
}

export default function EditQuotationForm({
  quotation,
  customers,
  vehicles,
  initialBlockingIntervals = [],
  companySettings,
  divisionAccess = 'both',
}: Props) {
  const router = useRouter()
  const [customersList, setCustomersList] = useState<any[]>(customers || [])
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const pdfPreview = usePdfPreview()

  const [formData, setFormData] = useState({
    business_division: normalizeBusinessDivision(quotation.business_division) as BusinessDivision,
    nature_of_quotation: quotation.nature_of_quotation || (quotation.business_division === 'hiring' ? 'Hiring' : ''),
    delivery_date_label: quotation.delivery_date_label || '',
    payment_terms: quotation.payment_terms || (quotation.business_division === 'hiring' ? 'ON DELIVERY' : ''),
    due_date: quotation.due_date || '',
    customer_id: quotation.customer_id || '',
    quotation_date: quotation.quotation_date || new Date().toISOString().split('T')[0],
    rental_start_date: quotation.rental_start_date || new Date().toISOString().split('T')[0],
    rental_end_date: quotation.rental_end_date || new Date(Date.now() + 86400000).toISOString().split('T')[0],
    pickup_location: quotation.pickup_location || '',
    dropoff_location: quotation.dropoff_location || '',
    destination: quotation.destination || '',
    passenger_count: quotation.passenger_count || 1,
    purpose: quotation.purpose || '',
    currency: quotation.currency || 'LKR',
    exchange_rate: Number(quotation.exchange_rate || 1.0),
    discount_type: quotation.discount_type || 'none',
    discount_value: quotation.discount_value || 0,
    tax_rate: quotation.tax_rate || 0,
    refundable_deposit: quotation.refundable_deposit || 0,
    additional_charges: quotation.additional_charges || 0,
    notes: quotation.notes || '',
    // 12 Saved Snapshot Fields (Pre-normalized)
    special_notes: normalizeNewlines(quotation.special_notes),
    important_message: normalizeNewlines(quotation.important_message),
    bank_account_name_snapshot: quotation.bank_account_name_snapshot || '',
    bank_name_snapshot: quotation.bank_name_snapshot || '',
    bank_branch_snapshot: quotation.bank_branch_snapshot || '',
    bank_account_number_snapshot: quotation.bank_account_number_snapshot || '',
    bank_swift_code_snapshot: quotation.bank_swift_code_snapshot || '',
    payment_instructions_snapshot: normalizeNewlines(quotation.payment_instructions_snapshot),
    prepared_by_name_snapshot: quotation.prepared_by_name_snapshot || '',
    prepared_by_designation_snapshot: quotation.prepared_by_designation_snapshot || '',
    company_name_snapshot: quotation.company_name_snapshot || '',
    terms_and_conditions_snapshot: normalizeNewlines(quotation.terms_and_conditions_snapshot || quotation.terms_and_conditions),
  })

  const rentalDuration = useMemo(
    () => calculateRentalDuration(formData.rental_start_date, formData.rental_end_date),
    [formData.rental_start_date, formData.rental_end_date]
  )
  const rentalDays = rentalDuration.totalDays

  const [showUnavailableVehicles, setShowUnavailableVehicles] = useState(false)
  const initialQuotationVehicleIds = useMemo(
    () =>
      ((quotation.items || []) as Array<{ vehicle_id?: string | null }>)
        .map((it) => it.vehicle_id)
        .filter((id): id is string => Boolean(id)),
    [quotation.items]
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
    startDate: formData.rental_start_date,
    endDate: formData.rental_end_date,
    excludeQuotationId: quotation.id,
    allowedVehicleIds: initialQuotationVehicleIds,
  })

  const [items, setItems] = useState<any[]>(() =>
    (quotation.items || []).map((it: any) => {
      const savedUnits = Number(it.number_of_days || rentalDays)
      let inferredRateType: RentalRateType = 'daily'
      let isManual = false
      if (Math.abs(savedUnits - rentalDuration.totalDays) < 0.01) {
        inferredRateType = 'daily'
      } else if (savedUnits === 1 && rentalDuration.totalDays > 1) {
        inferredRateType = 'package'
      } else if (rentalDuration.monthsExact !== rentalDuration.totalDays && Math.abs(savedUnits - rentalDuration.monthsExact) < 0.02) {
        inferredRateType = 'monthly'
      } else if (rentalDuration.yearsExact !== rentalDuration.totalDays && Math.abs(savedUnits - rentalDuration.yearsExact) < 0.02) {
        inferredRateType = 'yearly'
      } else if (rentalDuration.totalHours !== rentalDuration.totalDays && Math.abs(savedUnits - rentalDuration.totalHours) < 0.01) {
        inferredRateType = 'hourly'
      } else {
        isManual = true
      }
      return {
        vehicle_id: it.vehicle_id || '',
        rental_mode: (String(it.description || '').toLowerCase().includes('with driver') ? 'with_driver' : 'self_drive') as ServiceRateMode,
        rate_type: inferredRateType,
        is_manual_qty: isManual,
        description: it.description || 'Vehicle Rental Service',
        quantity: it.quantity || 1,
        number_of_days: savedUnits > 0 ? savedUnits : rentalDays,
        unit_rate: it.unit_rate || 0,
        driver_charge: it.driver_charge || 0,
        additional_charge: it.additional_charge || 0,
        deposit_amount: it.deposit_amount || 0,
        allowed_km: it.allowed_km || 100,
        extra_km_charge: it.extra_km_charge || 50,
      }
    })
  )

  const handleDateChange = (field: string, val: string) => {
    const nextFormData = { ...formData, [field]: val }
    setFormData(nextFormData)
    const nextDuration = calculateRentalDuration(
      field === 'rental_start_date' ? val : formData.rental_start_date,
      field === 'rental_end_date' ? val : formData.rental_end_date
    )
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        number_of_days: getBillableUnitsForRateType(nextDuration, it.rate_type || 'daily'),
        is_manual_qty: false,
      }))
    )
  }

  const handleVehicleSelect = (idx: number, vehicleId: string, overrideMode?: ServiceRateMode, overrideRateType?: RentalRateType) => {
    const selected = vehicles.find((v) => v.id === vehicleId)
    setItems((prev) => {
      const copy = [...prev]
      const mode: ServiceRateMode = overrideMode || copy[idx].rental_mode || 'self_drive'
      const rType: RentalRateType = overrideRateType || copy[idx].rate_type || 'daily'
      copy[idx].vehicle_id = vehicleId
      copy[idx].rental_mode = mode
      copy[idx].rate_type = rType
      if (selected) {
        const modeTag = mode === 'with_driver' ? ' — With Driver' : ' — Self-Drive'
        const baseDailyRate = getSuggestedVehicleRate(selected, mode)
        const explicitMonthly = mode === 'self_drive' ? Number(selected.monthly_rate || 0) : 0
        copy[idx].description = `${selected.vehicle_name} (${selected.registration_number})${modeTag}`
        copy[idx].unit_rate = deriveUnitRateForRateType(baseDailyRate, rType, explicitMonthly)
        copy[idx].deposit_amount = Number(selected.refundable_deposit)
        copy[idx].allowed_km = Number(selected.allowed_km_per_day || 100)
        copy[idx].extra_km_charge = Number(selected.extra_km_charge || 50)
      }
      return copy
    })
  }

  const handleItemModeChange = (idx: number, mode: ServiceRateMode) => {
    const currentVehicleId = items[idx]?.vehicle_id
    if (currentVehicleId) {
      handleVehicleSelect(idx, currentVehicleId, mode)
    } else {
      setItems((prev) => {
        const copy = [...prev]
        copy[idx].rental_mode = mode
        return copy
      })
    }
  }

  const handleRateTypeChange = (idx: number, nextRateType: RentalRateType) => {
    const currentItem = items[idx]
    const nextUnits = getBillableUnitsForRateType(rentalDuration, nextRateType)
    if (currentItem?.vehicle_id) {
      const selected = vehicles.find((v) => v.id === currentItem.vehicle_id)
      const mode: ServiceRateMode = currentItem.rental_mode || 'self_drive'
      const baseDailyRate = selected ? getSuggestedVehicleRate(selected, mode) : 0
      const explicitMonthly = selected && mode === 'self_drive' ? Number(selected.monthly_rate || 0) : 0
      setItems((prev) => {
        const copy = [...prev]
        copy[idx] = {
          ...copy[idx],
          rate_type: nextRateType,
          number_of_days: nextUnits,
          is_manual_qty: false,
          unit_rate: selected ? deriveUnitRateForRateType(baseDailyRate, nextRateType, explicitMonthly) : copy[idx].unit_rate,
        }
        return copy
      })
    } else {
      setItems((prev) => {
        const copy = [...prev]
        copy[idx] = {
          ...copy[idx],
          rate_type: nextRateType,
          number_of_days: nextUnits,
          is_manual_qty: false,
        }
        return copy
      })
    }
  }

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        vehicle_id: '',
        rental_mode: 'self_drive' as ServiceRateMode,
        rate_type: 'daily' as RentalRateType,
        is_manual_qty: false,
        description: 'Vehicle Rental Service',
        quantity: 1,
        number_of_days: rentalDays,
        unit_rate: 0,
        driver_charge: 0,
        additional_charge: 0,
        deposit_amount: 0,
        allowed_km: 100,
        extra_km_charge: 50,
      },
    ])
  }

  const removeItemRow = (idx: number) => {
    if (items.length === 1) return
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  // Live Summary Calculations
  const calculatedSubtotal = useMemo(() => {
    return items.reduce((acc, it) => {
      const line = Number(it.number_of_days || 1) * Number(it.unit_rate || 0) * Number(it.quantity || 1)
      return acc + line + Number(it.driver_charge || 0) + Number(it.additional_charge || 0)
    }, 0)
  }, [items])

  const calculatedDiscount = useMemo(() => {
    if (formData.discount_type === 'percentage') {
      return (calculatedSubtotal * Number(formData.discount_value || 0)) / 100
    }
    if (formData.discount_type === 'fixed') {
      return Number(formData.discount_value || 0)
    }
    return 0
  }, [calculatedSubtotal, formData.discount_type, formData.discount_value])

  const calculatedTaxable = Math.max(0, calculatedSubtotal - calculatedDiscount + Number(formData.additional_charges || 0))
  const calculatedTax = (calculatedTaxable * Number(formData.tax_rate || 0)) / 100
  const calculatedGrandTotal = calculatedTaxable + calculatedTax + Number(formData.refundable_deposit || 0)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const valRes = validateRequiredRules([
      {
        key: 'customer_id',
        label: 'Customer',
        valid: Boolean(formData.customer_id?.trim()),
        message: 'Please select a customer',
        elementId: 'edit-qt-customer-combobox',
      },
      {
        key: 'rental_start_date',
        label: 'Rental Start Date',
        valid: Boolean(formData.rental_start_date?.trim()),
        elementId: 'edit-qt-start-date',
      },
      {
        key: 'rental_end_date',
        label: 'Rental End Date',
        valid:
          Boolean(formData.rental_end_date?.trim()) &&
          (!formData.rental_start_date || formData.rental_end_date >= formData.rental_start_date),
        message: !formData.rental_end_date?.trim()
          ? 'This field is required'
          : 'End date cannot be earlier than start date',
        elementId: 'edit-qt-end-date',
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
    const conflictingItem = items.find(
      (it) => it.vehicle_id && availabilityMap[it.vehicle_id] && !availabilityMap[it.vehicle_id].isAvailable
    )
    if (conflictingItem) {
      const veh = vehicles.find((v) => v.id === conflictingItem.vehicle_id)
      const reason = availabilityMap[conflictingItem.vehicle_id]?.primaryReason || 'unavailable for selected dates'
      const msg = `Selected vehicle ${veh?.registration_number || veh?.vehicle_name || ''} is not available (${reason}). Please pick an available vehicle.`
      setError(msg)
      toast.error(msg)
      return
    }
    setLoading(true)
    setError(null)

    const payload = {
      business_division: formData.business_division,
      nature_of_quotation: formData.nature_of_quotation,
      delivery_date_label: formData.delivery_date_label,
      payment_terms: formData.payment_terms,
      due_date: formData.due_date || null,
      customer_id: formData.customer_id,
      quotation_date: formData.quotation_date,
      rental_start_date: formData.rental_start_date,
      rental_end_date: formData.rental_end_date,
      pickup_location: formData.pickup_location,
      dropoff_location: formData.dropoff_location,
      destination: formData.destination,
      passenger_count: Number(formData.passenger_count),
      purpose: formData.purpose,
      currency: formData.currency,
      exchange_rate: Number(formData.exchange_rate || 1.0),
      discount_type: formData.discount_type as any,
      discount_value: Number(formData.discount_value),
      tax_rate: Number(formData.tax_rate),
      refundable_deposit: Number(formData.refundable_deposit),
      additional_charges: Number(formData.additional_charges),
      notes: formData.notes,
      // 12 Saved Snapshot Fields
      special_notes: normalizeNewlines(formData.special_notes),
      important_message: normalizeNewlines(formData.important_message),
      bank_account_name_snapshot: formData.bank_account_name_snapshot,
      bank_name_snapshot: formData.bank_name_snapshot,
      bank_branch_snapshot: formData.bank_branch_snapshot,
      bank_account_number_snapshot: formData.bank_account_number_snapshot,
      bank_swift_code_snapshot: formData.bank_swift_code_snapshot,
      payment_instructions_snapshot: normalizeNewlines(formData.payment_instructions_snapshot),
      prepared_by_name_snapshot: formData.prepared_by_name_snapshot,
      prepared_by_designation_snapshot: formData.prepared_by_designation_snapshot,
      company_name_snapshot: formData.company_name_snapshot,
      terms_and_conditions_snapshot: normalizeNewlines(formData.terms_and_conditions_snapshot),
      terms_and_conditions: normalizeNewlines(formData.terms_and_conditions_snapshot),
      items: items.map((rawItem) => {
        const it = { ...rawItem }
        delete it.rental_mode
        delete it.is_manual_qty
        return {
          ...it,
          rate_type: it.rate_type || 'daily',
          quantity: Number(it.quantity),
          number_of_days: Math.max(0.01, Number(it.number_of_days)),
          unit_rate: Number(it.unit_rate),
          driver_charge: Number(it.driver_charge),
          additional_charge: Number(it.additional_charge),
          deposit_amount: Number(it.deposit_amount),
          allowed_km: Number(it.allowed_km || 0),
          extra_km_charge: Number(it.extra_km_charge || 0),
        }
      }),
    }

    const res = await apiRequestJson('/api/quotations', 'PATCH', {
      action: 'update',
      id: quotation.id,
      ...payload,
    })
    if (!res.success) {
      const msg = res.error || 'Failed to update quotation.'
      setError(msg)
      toast.error(msg)
      setLoading(false)
      return
    }

    toast.success('Quotation updated.')
    router.push(`/dashboard/quotations/${quotation.id}`)
    router.refresh()
  }

  const handlePreviewPdf = () => {
    const selectedCustomer =
      customersList.find((c) => c.id === formData.customer_id) || quotation.customer || null
    if (!formData.customer_id) {
      const msg = 'Please select a customer before previewing the quotation PDF.'
      setError(msg)
      toast.error(msg)
      return
    }
    const hasItem = items.some((it) => Boolean(it.vehicle_id) || Number(it.unit_rate || 0) > 0)
    if (!hasItem) {
      const msg = 'Please select a vehicle or enter a rate on at least one quotation item.'
      setError(msg)
      toast.error(msg)
      return
    }
    setError(null)
    void pdfPreview.openPreview({
      title: `Quotation PDF Preview (${quotation.quotation_number})`,
      subtitle: `${selectedCustomer?.full_name || 'Customer'} • ${formData.rental_start_date} to ${formData.rental_end_date}`,
      badgeText: 'LIVE EDIT PREVIEW — UNSAVED CHANGES',
      filename: `${quotation.quotation_number || 'Quotation'}-Preview.pdf`,
      generate: async () => {
        const cs = companySettings || (await fetchClientCompanySettingsCached())
        const previewPayload = buildQuotationPreviewPayload({
          formData: {
            ...formData,
            quotation_number: quotation.quotation_number,
            status: quotation.status,
          },
          customer: selectedCustomer,
          vehicles,
          items,
          subtotal: calculatedSubtotal,
          discountAmount: calculatedDiscount,
          taxAmount: calculatedTax,
          grandTotal: calculatedGrandTotal,
        })
        return generateQuotationPDF(previewPayload, cs)
      },
    })
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/quotations/${quotation.id}`}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Edit Quotation ({quotation.quotation_number})</h1>
            <p className="text-xs text-slate-500">Edit quotation details and saved instance snapshots.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handlePreviewPdf}
          disabled={loading}
          className="px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <FileText size={15} />
          <span>Preview PDF</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Division Account
          </span>
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold border ${
              formData.business_division === 'hiring'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
            }`}
          >
            {DIVISION_META[formData.business_division].label}
          </span>
        </div>

        {/* Section 1: Customer */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Customer Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Select Customer <RequiredMark />
              </label>
              <SearchableCustomerCombobox
                id="edit-qt-customer-combobox"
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
          </div>
        </div>

        {/* Section 2: Dates */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
              2. Rental Schedule
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-bold text-amber-600 dark:text-amber-400">
                {formatDurationBreakdownBadge(rentalDuration)}
              </span>
              <span className="text-[10px] text-slate-400">24h = 1d • 30d = 1m • 365d = 1y</span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rental Start Date <RequiredMark />
              </label>
              <input
                id="edit-qt-start-date"
                type="date"
                required
                value={formData.rental_start_date}
                onChange={(e) => {
                  handleDateChange('rental_start_date', e.target.value)
                  if (fieldErrors.rental_start_date) setFieldErrors((p) => ({ ...p, rental_start_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.rental_start_date)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_start_date} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rental End Date <RequiredMark />
              </label>
              <input
                id="edit-qt-end-date"
                type="date"
                required
                value={formData.rental_end_date}
                onChange={(e) => {
                  handleDateChange('rental_end_date', e.target.value)
                  if (fieldErrors.rental_end_date) setFieldErrors((p) => ({ ...p, rental_end_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.rental_end_date)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_end_date} />
            </div>
          </div>

          {formData.business_division === 'hiring' && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                  Nature of Quotation
                </label>
                <input
                  type="text"
                  value={formData.nature_of_quotation}
                  onChange={(e) => setFormData({ ...formData, nature_of_quotation: e.target.value })}
                  placeholder="Hiring"
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                  Delivery Date Display
                </label>
                <input
                  type="text"
                  value={formData.delivery_date_label}
                  onChange={(e) => setFormData({ ...formData, delivery_date_label: e.target.value })}
                  placeholder="e.g. April 18 - 20"
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                  Payment Terms
                </label>
                <input
                  type="text"
                  value={formData.payment_terms}
                  onChange={(e) => setFormData({ ...formData, payment_terms: e.target.value })}
                  placeholder="ON DELIVERY"
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                  Due Date (Optional)
                </label>
                <input
                  type="date"
                  value={formData.due_date}
                  onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Vehicle Line Items */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">3. Vehicle Items & Rates</h3>
              <VehicleAvailabilityBar
                availableCount={availableCount}
                unavailableCount={unavailableCount}
                dateRangeLabel={dateRangeLabel}
                showUnavailable={showUnavailableVehicles}
                onToggleShowUnavailable={setShowUnavailableVehicles}
                isRefreshing={isAvailabilityRefreshing}
              />
            </div>
            <button
              type="button"
              onClick={addItemRow}
              className="px-3 py-1 bg-amber-400 text-slate-950 font-bold text-xs rounded-lg hover:bg-amber-300 flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Vehicle</span>
            </button>
          </div>

          {items.map((item, idx) => {
            const selectedVeh = vehicles.find((v) => v.id === item.vehicle_id)
            const currentMode: ServiceRateMode = item.rental_mode || 'self_drive'
            const currentRateType: RentalRateType = item.rate_type || 'daily'
            const itemAvailStatus = item.vehicle_id ? availabilityMap[item.vehicle_id] : undefined
            const itemConflictReason =
              itemAvailStatus && !itemAvailStatus.isAvailable ? itemAvailStatus.primaryReason : null
            const unitLabel = currentRateType === 'package' ? 'Package' : currentRateType === 'monthly' ? 'Months (30d)' : currentRateType === 'yearly' ? 'Years (365d)' : currentRateType === 'hourly' ? 'Hours' : 'Days (24h)'
            const itemLineTotal =
              Number(item.number_of_days || 0) * Number(item.unit_rate || 0) * Number(item.quantity || 1) +
              Number(item.driver_charge || 0) +
              Number(item.additional_charge || 0)
            return (
            <div key={idx} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-3">
              {itemConflictReason && <VehicleConflictBanner reason={itemConflictReason} />}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Select Fleet Vehicle</label>
                  <SearchableVehicleCombobox
                    vehicles={vehicles}
                    value={item.vehicle_id || ''}
                    onChange={(vid) => handleVehicleSelect(idx, vid)}
                    availabilityMap={availabilityMap}
                    showUnavailable={showUnavailableVehicles}
                    hasConflict={Boolean(itemConflictReason)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Service Mode</label>
                  <select
                    value={currentMode}
                    onChange={(e) => handleItemModeChange(idx, e.target.value as ServiceRateMode)}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
                  >
                    <option value="self_drive">Self-Drive (No Driver)</option>
                    <option value="with_driver">With Driver (Chauffeur)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Rate Basis</label>
                  <select
                    value={currentRateType}
                    onChange={(e) => handleRateTypeChange(idx, e.target.value as RentalRateType)}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
                  >
                    <option value="daily">Daily (24h/day)</option>
                    <option value="package">Package / Fixed Hire Total</option>
                    <option value="monthly">Monthly (30d/mo)</option>
                    <option value="yearly">Yearly (365d/yr)</option>
                    <option value="hourly">Hourly</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      {unitLabel} / Qty
                    </label>
                    {item.is_manual_qty && (
                      <button
                        type="button"
                        onClick={() => handleRateTypeChange(idx, currentRateType)}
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
                    value={item.number_of_days}
                    onChange={(e) => {
                      const val = Math.max(0.01, Number(e.target.value) || 0)
                      setItems((prev) => {
                        const copy = [...prev]
                        copy[idx] = { ...copy[idx], number_of_days: val, is_manual_qty: true }
                        return copy
                      })
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Unit Rate ({formData.currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.unit_rate}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      setItems((prev) => {
                        const copy = [...prev]
                        copy[idx].unit_rate = val
                        return copy
                      })
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Line Item / Itinerary Description
                  </label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => {
                      const val = e.target.value
                      setItems((prev) => {
                        const copy = [...prev]
                        copy[idx] = { ...copy[idx], description: val }
                        return copy
                      })
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Allowed KM
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={item.allowed_km ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0)
                      setItems((prev) => {
                        const copy = [...prev]
                        copy[idx] = { ...copy[idx], allowed_km: val }
                        return copy
                      })
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Extra KM Rate ({formData.currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={item.extra_km_charge ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0)
                      setItems((prev) => {
                        const copy = [...prev]
                        copy[idx] = { ...copy[idx], extra_km_charge: val }
                        return copy
                      })
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                  {selectedVeh && (
                    <>
                      <span className="font-bold uppercase tracking-wider text-slate-400">Rate Suggestions (LKR):</span>
                      <button
                        type="button"
                        onClick={() => handleItemModeChange(idx, 'self_drive')}
                        className={`px-2 py-0.5 rounded border font-mono cursor-pointer transition-colors ${
                          currentMode === 'self_drive'
                            ? 'bg-amber-400/20 border-amber-400 text-amber-700 dark:text-amber-300 font-bold'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                        }`}
                      >
                        Self-Drive: {Number(selectedVeh.daily_rate || 0).toLocaleString()}/day
                      </button>
                      {Number(selectedVeh.selling_daily_rate_with_driver || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handleItemModeChange(idx, 'with_driver')}
                          className={`px-2 py-0.5 rounded border font-mono cursor-pointer transition-colors ${
                            currentMode === 'with_driver'
                              ? 'bg-blue-500/20 border-blue-400 text-blue-700 dark:text-blue-300 font-bold'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          With Driver: {Number(selectedVeh.selling_daily_rate_with_driver).toLocaleString()}/day
                        </button>
                      )}
                    </>
                  )}
                </div>
                <div className="px-2.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 font-bold text-slate-800 dark:text-slate-100">
                  Line Total: <span className="font-mono text-amber-600 dark:text-amber-400">{formData.currency} {itemLineTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              </div>

              {items.length > 1 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeItemRow(idx)}
                    className="text-rose-500 hover:text-rose-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Remove Item</span>
                  </button>
                </div>
              )}
            </div>
            )
          })}
        </div>

        {/* Section 4: Pricing Summary & Multi-Currency */}
        <div className="bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <Calculator size={15} />
            <span>4. Pricing Summary & Financial Calculations</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Currency</label>
              <select
                value={formData.currency}
                onChange={(e) => {
                  const cur = e.target.value
                  const defaultRates = DEFAULT_EXCHANGE_RATES
                  const newRate = cur === 'LKR' ? 1.0 : (Number(defaultRates[cur]) || 1.0)
                  setFormData({ ...formData, currency: cur, exchange_rate: newRate })
                }}
                className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-bold"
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
                  className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Discount Type</label>
              <select
                value={formData.discount_type}
                onChange={(e) => setFormData({ ...formData, discount_type: e.target.value })}
                className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="none">No Discount</option>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount ({formData.currency})</option>
              </select>
            </div>

            {formData.discount_type !== 'none' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Discount Value ({formData.discount_type === 'percentage' ? '%' : formData.currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={formData.discount_value}
                  onChange={(e) => setFormData({ ...formData, discount_value: Number(e.target.value) })}
                  className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Refundable Deposit ({formData.currency})</label>
              <input
                type="number"
                min="0"
                value={formData.refundable_deposit}
                onChange={(e) => setFormData({ ...formData, refundable_deposit: Number(e.target.value) })}
                className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Subtotal</div>
                <div className="font-bold text-slate-900 dark:text-white text-sm">{formData.currency} {calculatedSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </div>
              <div>
                <div className="text-slate-500">Discount</div>
                <div className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">- {formData.currency} {calculatedDiscount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </div>
              <div>
                <div className="text-slate-500">Refundable Deposit</div>
                <div className="font-bold text-slate-900 dark:text-white text-sm">+ {formData.currency} {Number(formData.refundable_deposit || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </div>
              <div>
                <div className="text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">Grand Total</div>
                <div className="font-black text-amber-500 text-base">{formData.currency} {calculatedGrandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              </div>
            </div>
            {formData.currency !== 'LKR' && (
              <div className="pt-2 border-t border-amber-500/20 flex flex-wrap items-center justify-between text-xs text-amber-700 dark:text-amber-300 font-medium">
                <span>LKR Estimate: <strong className="font-mono font-bold">≈ LKR {(calculatedGrandTotal * (Number(formData.exchange_rate) || 1)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Rate: 1 {formData.currency} = LKR {Number(formData.exchange_rate || 1).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
              </div>
            )}
          </div>
        </div>

        {/* Section 5: Special Notes */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            5. Special Notes & Important Message
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Special Notes</label>
              <textarea
                rows={5}
                value={formData.special_notes}
                onChange={(e) => setFormData({ ...formData, special_notes: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Important Message</label>
              <textarea
                rows={5}
                value={formData.important_message}
                onChange={(e) => setFormData({ ...formData, important_message: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 5: Bank Details */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Building2 size={14} className="text-amber-500" />
            <span>Saved Bank Details Snapshot</span>
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Account Name</label>
              <input
                type="text"
                value={formData.bank_account_name_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_account_name_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Bank Name</label>
              <input
                type="text"
                value={formData.bank_name_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_name_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Bank Branch</label>
              <input
                type="text"
                value={formData.bank_branch_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_branch_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Account Number</label>
              <input
                type="text"
                value={formData.bank_account_number_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_account_number_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Swift Code</label>
              <input
                type="text"
                value={formData.bank_swift_code_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_swift_code_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Payment Instructions</label>
              <input
                type="text"
                value={formData.payment_instructions_snapshot}
                onChange={(e) => setFormData({ ...formData, payment_instructions_snapshot: e.target.value })}
                className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 6: Prepared By */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Prepared By Name</label>
            <input
              type="text"
              value={formData.prepared_by_name_snapshot}
              onChange={(e) => setFormData({ ...formData, prepared_by_name_snapshot: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Prepared By Designation</label>
            <input
              type="text"
              value={formData.prepared_by_designation_snapshot}
              onChange={(e) => setFormData({ ...formData, prepared_by_designation_snapshot: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Company Name</label>
            <input
              type="text"
              value={formData.company_name_snapshot}
              onChange={(e) => setFormData({ ...formData, company_name_snapshot: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Submit Bar */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-end gap-3">
          <Link
            href={`/dashboard/quotations/${quotation.id}`}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={handlePreviewPdf}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileText size={15} />
            <span>Preview PDF</span>
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <Save size={16} />
            <span>{loading ? 'Updating...' : 'Update Quotation'}</span>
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
      <DocumentPdfPreviewModal
        isOpen={pdfPreview.isOpen}
        onClose={pdfPreview.closePreview}
        title={pdfPreview.title}
        subtitle={pdfPreview.subtitle}
        badgeText={pdfPreview.badgeText}
        blobUrl={pdfPreview.blobUrl}
        filename={pdfPreview.filename}
        isGenerating={pdfPreview.isGenerating}
        error={pdfPreview.error}
        saveNowLabel="Save Quotation Now"
        isSaving={loading}
        onSaveNow={() => {
          pdfPreview.closePreview()
          void handleSubmit({ preventDefault: () => {} } as React.FormEvent)
        }}
      />
    </div>
  )
}
