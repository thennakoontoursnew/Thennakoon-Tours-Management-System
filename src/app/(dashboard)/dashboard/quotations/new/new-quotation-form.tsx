'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { normalizeNewlines, SUPPORTED_CURRENCIES, CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES } from '@/lib/utils/formatters'
import {
  formatDeliveryDateLabel,
  resolveHiringBankDetails,
  resolveHiringTermsList,
} from '@/lib/divisions/hiring-quotation-defaults'
import {
  DIVISION_META,
  type BusinessDivision,
  type DivisionAccess,
} from '@/lib/divisions/division-config'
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
import QuickCustomerModal from './quick-customer-modal'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { toast } from '@/components/ui/app-toast'
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  AlertCircle,
  FileText,
  Building2,
  User,
  UserPlus,
  Eye,
  Calendar,
  Car,
  Calculator,
  ShieldAlert,
} from 'lucide-react'

interface QuotationCustomerOption {
  id: string
  customer_code?: string | null
  full_name?: string | null
  mobile?: string | null
  whatsapp?: string | null
  nic?: string | null
  passport_number?: string | null
  company_name?: string | null
  email?: string | null
  address_line_1?: string | null
  address?: string | null
}

interface QuotationVehicleOption {
  id: string
  vehicle_code?: string | null
  vehicle_name: string
  brand?: string | null
  model?: string | null
  fuel_type?: string | null
  transmission?: string | null
  registration_number: string
  status?: string | null
  daily_rate?: number | null
  monthly_rate?: number | null
  selling_daily_rate_with_driver?: number | null
  selling_monthly_rate_with_driver?: number | null
  driver_bata_per_day?: number | null
  refundable_deposit?: number | null
  allowed_km_per_day?: number | null
  extra_km_charge?: number | null
  manufacture_year?: number | null
}

interface QuotationTemplateOption {
  special_notes?: string | null
  important_message?: string | null
  default_payment_terms?: string | null
  payment_instructions?: string | null
  prepared_by_designation?: string | null
  company_name?: string | null
  default_terms_and_conditions?: string | null
  bank_account_name?: string | null
  bank_name?: string | null
  bank_branch?: string | null
  bank_account_number?: string | null
  bank_swift_code?: string | null
  hiring_whatsapp_number?: string | null
  default_exchange_rates?: Record<string, number> | null
}

interface QuotationLeadPrefill {
  id?: string
  customer_id?: string | null
  business_division?: string | null
  pickup_date?: string | null
  return_date?: string | null
  interested_vehicle_name?: string | null
  notes?: string | null
}

interface QuotationDraftItem {
  vehicle_id: string
  rental_mode: ServiceRateMode
  rate_type: RentalRateType
  is_manual_qty: boolean
  description: string
  quantity: number
  number_of_days: number
  unit_rate: number
  driver_charge: number
  additional_charge: number
  deposit_amount: number
  allowed_km: number
  extra_km_charge: number
}

interface Props {
  customers: QuotationCustomerOption[]
  vehicles: QuotationVehicleOption[]
  initialBlockingIntervals?: BlockingInterval[]
  companySettings?: Record<string, unknown>
  template?: QuotationTemplateOption | null
  hiringTemplate?: QuotationTemplateOption | null
  userProfile?: { full_name?: string | null } | null
  initialCustomerId?: string
  initialLead?: QuotationLeadPrefill | null
  initialDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}

export default function NewQuotationForm({
  customers: initialCustomers,
  vehicles,
  initialBlockingIntervals = [],
  companySettings,
  template,
  hiringTemplate,
  userProfile,
  initialCustomerId,
  initialLead,
  initialDivision = 'rent_a_car',
  divisionAccess = 'both',
}: Props) {
  const router = useRouter()
  const [customersList, setCustomersList] = useState<QuotationCustomerOption[]>(initialCustomers || [])
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [actionType, setActionType] = useState<'draft' | 'preview'>('draft')
  const [error, setError] = useState<string | null>(null)
  const pdfPreview = usePdfPreview()

  const matchedLeadVehicle = initialLead?.interested_vehicle_name
    ? vehicles.find(
        (v) =>
          v.vehicle_name?.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase()) ||
          v.registration_number?.toLowerCase().includes(String(initialLead.interested_vehicle_name).toLowerCase())
      )
    : null

  const resolvedDefaultDivision: BusinessDivision =
    divisionAccess === 'rent_a_car' || divisionAccess === 'hiring'
      ? divisionAccess
      : initialLead?.business_division === 'hiring' || initialLead?.business_division === 'rent_a_car'
      ? initialLead.business_division
      : initialDivision

  const hiringBank = resolveHiringBankDetails({
    ...((companySettings as Record<string, string | null | undefined> | undefined) || {}),
    ...(typeof hiringTemplate?.bank_account_name === 'string' && hiringTemplate.bank_account_name.trim()
      ? { hiring_bank_account_name: hiringTemplate.bank_account_name }
      : {}),
    ...(typeof hiringTemplate?.bank_name === 'string' && hiringTemplate.bank_name.trim()
      ? { hiring_bank_name: hiringTemplate.bank_name }
      : {}),
    ...(typeof hiringTemplate?.bank_branch === 'string' && hiringTemplate.bank_branch.trim()
      ? { hiring_bank_branch: hiringTemplate.bank_branch }
      : {}),
    ...(typeof hiringTemplate?.bank_account_number === 'string' && hiringTemplate.bank_account_number.trim()
      ? { hiring_bank_account_number: hiringTemplate.bank_account_number }
      : {}),
    ...(typeof hiringTemplate?.bank_swift_code === 'string' && hiringTemplate.bank_swift_code.trim()
      ? { hiring_bank_swift_code: hiringTemplate.bank_swift_code }
      : {}),
    ...(typeof hiringTemplate?.hiring_whatsapp_number === 'string' && hiringTemplate.hiring_whatsapp_number.trim()
      ? { hiring_whatsapp_number: hiringTemplate.hiring_whatsapp_number }
      : {}),
  })
  const defaultHiringNotesText = resolveHiringTermsList(
    typeof hiringTemplate?.special_notes === 'string' && hiringTemplate.special_notes.trim()
      ? hiringTemplate.special_notes
      : typeof companySettings?.hiring_default_quotation_terms === 'string'
      ? companySettings.hiring_default_quotation_terms
      : null,
    hiringBank.whatsappNumber
  ).join('\n')
  const defaultHiringPaymentTerms =
    (typeof hiringTemplate?.default_payment_terms === 'string' &&
      hiringTemplate.default_payment_terms.trim()) ||
    'ON DELIVERY'
  const defaultHiringImportantMessage =
    normalizeNewlines(hiringTemplate?.important_message) ||
    normalizeNewlines(template?.important_message) ||
    'Please find the account details below. Kindly ensure payment is completed on or before due date.'
  const defaultHiringPaymentInstructions =
    normalizeNewlines(hiringTemplate?.payment_instructions) ||
    `WhatsApp the payment slip to ${hiringBank.whatsappNumber} as the reference.`
  const defaultHiringDesignation =
    (typeof hiringTemplate?.prepared_by_designation === 'string' &&
      hiringTemplate.prepared_by_designation.trim()) ||
    template?.prepared_by_designation ||
    'Admin & Marketing Assistant'
  const defaultHiringCompany =
    (typeof hiringTemplate?.company_name === 'string' && hiringTemplate.company_name.trim()) ||
    template?.company_name ||
    'Thennakoon Tours (Pvt) Ltd'
  const defaultHiringTermsSnapshot =
    normalizeNewlines(hiringTemplate?.default_terms_and_conditions) || defaultHiringNotesText
  const defaultRentCarSpecialNotes =
    normalizeNewlines(template?.special_notes) ||
    '• 700km allowed.\n• This quotation is valid for 24 hours only.'
  const defaultRentCarTerms =
    normalizeNewlines(template?.default_terms_and_conditions) ||
    'Standard Thennakoon Tours quotation terms apply.'

  const [formData, setFormData] = useState(() => {
    const nowMs = Date.now()
    const todayStr = new Date(nowMs).toISOString().split('T')[0]
    const tomorrowStr = new Date(nowMs + 86400000).toISOString().split('T')[0]
    const initialStart = initialLead?.pickup_date || todayStr
    const initialEnd = initialLead?.return_date || tomorrowStr
    return {
      business_division: resolvedDefaultDivision,
      nature_of_quotation: resolvedDefaultDivision === 'hiring' ? 'Hiring' : '',
      delivery_date_label:
        resolvedDefaultDivision === 'hiring' ? formatDeliveryDateLabel(initialStart, initialEnd) : '',
      payment_terms: resolvedDefaultDivision === 'hiring' ? defaultHiringPaymentTerms : '',
      due_date: '',
      customer_id: initialCustomerId || initialLead?.customer_id || '',
      quotation_date: todayStr,
      rental_start_date: initialStart,
      rental_end_date: initialEnd,
      pickup_location: '',
      dropoff_location: '',
      destination: '',
      passenger_count: 1,
      purpose: initialLead?.interested_vehicle_name ? `Rental for ${initialLead.interested_vehicle_name}` : '',
      currency: 'LKR',
      exchange_rate: 1.0,
      discount_type: 'none',
      discount_value: 0,
      tax_rate: 0,
      refundable_deposit:
        resolvedDefaultDivision === 'hiring' ? 0 : Number(matchedLeadVehicle?.refundable_deposit || 0),
      additional_charges: 0,
      notes: initialLead?.notes || '',
      // 12 Explicit Snapshot Fields (pre-normalized)
      special_notes:
        resolvedDefaultDivision === 'hiring' ? defaultHiringNotesText : defaultRentCarSpecialNotes,
      important_message:
        resolvedDefaultDivision === 'hiring'
          ? defaultHiringImportantMessage
          : normalizeNewlines(template?.important_message) ||
            'Please find the account details below. Kindly ensure payment is completed on or before due date.',
      bank_account_name_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? hiringBank.accountName
          : template?.bank_account_name || 'Thennakoon Tours (Pvt) Ltd',
      bank_name_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? hiringBank.bankName
          : template?.bank_name || 'Nations Trust Bank',
      bank_branch_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? hiringBank.branch
          : template?.bank_branch || 'Nugegoda',
      bank_account_number_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? hiringBank.accountNumber
          : template?.bank_account_number || '100530013140',
      bank_swift_code_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? hiringBank.swiftCode
          : template?.bank_swift_code || 'NTBCLKLX',
      payment_instructions_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? defaultHiringPaymentInstructions
          : normalizeNewlines(template?.payment_instructions) ||
            'Kindly ensure payment is completed on or before due date.',
      prepared_by_name_snapshot: userProfile?.full_name || 'Authorized Officer',
      prepared_by_designation_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? defaultHiringDesignation
          : template?.prepared_by_designation || 'Admin & Marketing Assistant',
      company_name_snapshot:
        resolvedDefaultDivision === 'hiring'
          ? defaultHiringCompany
          : template?.company_name || 'Thennakoon Tours (Pvt) Ltd',
      terms_and_conditions_snapshot:
        resolvedDefaultDivision === 'hiring' ? defaultHiringTermsSnapshot : defaultRentCarTerms,
    }
  })

  const [showUnavailableVehicles, setShowUnavailableVehicles] = useState(false)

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
  })

  // Selected customer details preview
  const selectedCustomer = useMemo(() => {
    return customersList.find((c) => c.id === formData.customer_id)
  }, [customersList, formData.customer_id])

  // Rental Days calculation
  const rentalDuration = useMemo(
    () => calculateRentalDuration(formData.rental_start_date, formData.rental_end_date),
    [formData.rental_start_date, formData.rental_end_date]
  )

  const [items, setItems] = useState<QuotationDraftItem[]>(() => {
    const defaultMode: ServiceRateMode =
      resolvedDefaultDivision === 'hiring' ? 'with_driver' : 'self_drive'
    const defaultRateType: RentalRateType =
      resolvedDefaultDivision === 'hiring' ? 'package' : 'daily'
    const initialUnits = getBillableUnitsForRateType(
      calculateRentalDuration(formData.rental_start_date, formData.rental_end_date),
      defaultRateType
    )
    return [
      matchedLeadVehicle
        ? {
            vehicle_id: matchedLeadVehicle.id,
            rental_mode: defaultMode,
            rate_type: defaultRateType,
            is_manual_qty: false,
            description:
              resolvedDefaultDivision === 'hiring'
                ? `${matchedLeadVehicle.vehicle_name}`
                : `${matchedLeadVehicle.vehicle_name} [${matchedLeadVehicle.registration_number}] — Self-Drive${
                    matchedLeadVehicle.extra_km_charge
                      ? ` (Rs.${matchedLeadVehicle.extra_km_charge}/- per extra kilometer)`
                      : ''
                  }`,
            quantity: 1,
            number_of_days: initialUnits,
            unit_rate: getSuggestedVehicleRate(matchedLeadVehicle, defaultMode),
            driver_charge: 0,
            additional_charge: 0,
            deposit_amount:
              resolvedDefaultDivision === 'hiring'
                ? 0
                : Number(matchedLeadVehicle.refundable_deposit || 0),
            allowed_km: Number(matchedLeadVehicle.allowed_km_per_day || 100),
            extra_km_charge: Number(matchedLeadVehicle.extra_km_charge || 50),
          }
        : {
            vehicle_id: '',
            rental_mode: defaultMode,
            rate_type: defaultRateType,
            is_manual_qty: false,
            description:
              resolvedDefaultDivision === 'hiring'
                ? 'Hiring Vehicle Service'
                : 'Vehicle Rental Service',
            quantity: 1,
            number_of_days: initialUnits,
            unit_rate: 0,
            driver_charge: 0,
            additional_charge: 0,
            deposit_amount: 0,
            allowed_km: 100,
            extra_km_charge: 50,
          },
    ]
  })

  const handleDivisionChange = (nextDiv: BusinessDivision) => {
    if (divisionAccess !== 'both' || nextDiv === formData.business_division) return
    const isHiring = nextDiv === 'hiring'
    setFormData((prev) => ({
      ...prev,
      business_division: nextDiv,
      nature_of_quotation: isHiring ? prev.nature_of_quotation || 'Hiring' : '',
      delivery_date_label: isHiring
        ? prev.delivery_date_label ||
          formatDeliveryDateLabel(prev.rental_start_date, prev.rental_end_date)
        : '',
      payment_terms: isHiring ? prev.payment_terms || defaultHiringPaymentTerms : '',
      refundable_deposit: isHiring ? 0 : prev.refundable_deposit,
      special_notes: isHiring ? defaultHiringNotesText : defaultRentCarSpecialNotes,
      terms_and_conditions_snapshot: isHiring ? defaultHiringTermsSnapshot : defaultRentCarTerms,
      important_message: isHiring
        ? defaultHiringImportantMessage
        : normalizeNewlines(template?.important_message) ||
          'Please find the account details below. Kindly ensure payment is completed on or before due date.',
      bank_account_name_snapshot: isHiring
        ? hiringBank.accountName
        : template?.bank_account_name || 'Thennakoon Tours (Pvt) Ltd',
      bank_name_snapshot: isHiring
        ? hiringBank.bankName
        : template?.bank_name || 'Nations Trust Bank',
      bank_branch_snapshot: isHiring
        ? hiringBank.branch
        : template?.bank_branch || 'Nugegoda',
      bank_account_number_snapshot: isHiring
        ? hiringBank.accountNumber
        : template?.bank_account_number || '100530013140',
      bank_swift_code_snapshot: isHiring
        ? hiringBank.swiftCode
        : template?.bank_swift_code || 'NTBCLKLX',
      payment_instructions_snapshot: isHiring
        ? defaultHiringPaymentInstructions
        : normalizeNewlines(template?.payment_instructions) ||
          'Kindly ensure payment is completed on or before due date.',
      prepared_by_designation_snapshot: isHiring
        ? defaultHiringDesignation
        : template?.prepared_by_designation || 'Admin & Marketing Assistant',
      company_name_snapshot: isHiring
        ? defaultHiringCompany
        : template?.company_name || 'Thennakoon Tours (Pvt) Ltd',
    }))

    const targetMode: ServiceRateMode = isHiring ? 'with_driver' : 'self_drive'
    const targetRateType: RentalRateType = isHiring ? 'package' : 'daily'
    setItems((prev) =>
      prev.map((it) => {
        const selected = it.vehicle_id ? vehicles.find((v) => v.id === it.vehicle_id) : null
        const units = getBillableUnitsForRateType(rentalDuration, targetRateType)
        if (selected) {
          const baseRate = getSuggestedVehicleRate(selected, targetMode)
          return {
            ...it,
            rental_mode: targetMode,
            rate_type: targetRateType,
            number_of_days: units,
            is_manual_qty: false,
            description: isHiring
              ? `${selected.vehicle_name}`
              : `${selected.vehicle_name} [${selected.registration_number}] — Self-Drive`,
            unit_rate: deriveUnitRateForRateType(baseRate, targetRateType, Number(selected.monthly_rate || 0)),
          }
        }
        return {
          ...it,
          rental_mode: targetMode,
          rate_type: targetRateType,
          number_of_days: units,
          is_manual_qty: false,
          description: isHiring ? 'Hiring Vehicle Service' : 'Vehicle Rental Service',
        }
      })
    )
  }

  // Auto-recalculate item durations whenever rental dates change (resets manual override)
  const handleDateChange = (field: string, val: string) => {
    const nextStart = field === 'rental_start_date' ? val : formData.rental_start_date
    const nextEnd = field === 'rental_end_date' ? val : formData.rental_end_date
    const prevAutoLabel = formatDeliveryDateLabel(formData.rental_start_date, formData.rental_end_date)
    const shouldSyncDeliveryLabel =
      formData.business_division === 'hiring' &&
      (!formData.delivery_date_label || formData.delivery_date_label === prevAutoLabel)
    const nextFormData = {
      ...formData,
      [field]: val,
      delivery_date_label: shouldSyncDeliveryLabel
        ? formatDeliveryDateLabel(nextStart, nextEnd)
        : formData.delivery_date_label,
    }
    setFormData(nextFormData)
    const nextDuration = calculateRentalDuration(nextStart, nextEnd)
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
    const isHiringDiv = formData.business_division === 'hiring'
    setItems((prev) => {
      const copy = [...prev]
      const mode: ServiceRateMode = overrideMode || copy[idx].rental_mode || (isHiringDiv ? 'with_driver' : 'self_drive')
      const rType: RentalRateType = overrideRateType || copy[idx].rate_type || (isHiringDiv ? 'package' : 'daily')
      copy[idx].vehicle_id = vehicleId
      copy[idx].rental_mode = mode
      copy[idx].rate_type = rType
      if (selected) {
        const extraKmText = selected.extra_km_charge ? ` (Rs.${selected.extra_km_charge}/- per extra kilometer)` : ''
        const modeTag = mode === 'with_driver' ? ' — With Driver' : ' — Self-Drive'
        const baseDailyRate = getSuggestedVehicleRate(selected, mode)
        const explicitMonthly = mode === 'self_drive' ? Number(selected.monthly_rate || 0) : 0
        copy[idx].description = isHiringDiv
          ? `${selected.vehicle_name}`
          : `${selected.vehicle_name} [${selected.registration_number}]${modeTag}${extraKmText}`
        copy[idx].unit_rate = deriveUnitRateForRateType(baseDailyRate, rType, explicitMonthly)
        copy[idx].deposit_amount = isHiringDiv ? 0 : Number(selected.refundable_deposit || 0)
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
    const isHiring = formData.business_division === 'hiring'
    const defaultRateType: RentalRateType = isHiring ? 'package' : 'daily'
    setItems((prev) => [
      ...prev,
      {
        vehicle_id: '',
        rental_mode: (isHiring ? 'with_driver' : 'self_drive') as ServiceRateMode,
        rate_type: defaultRateType,
        is_manual_qty: false,
        description: isHiring ? 'Hiring Vehicle Service' : 'Vehicle Rental Service',
        quantity: 1,
        number_of_days: getBillableUnitsForRateType(rentalDuration, defaultRateType),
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

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const handleCustomerCreated = (newCust: QuotationCustomerOption) => {
    setCustomersList((prev) => [newCust, ...prev])
    setFormData((prev) => ({ ...prev, customer_id: newCust.id }))
    if (fieldErrors.customer_id) setFieldErrors((p) => ({ ...p, customer_id: '' }))
  }

  const validateQuotationForm = () => {
    const res = validateRequiredRules([
      {
        key: 'customer_id',
        label: 'Customer',
        valid: Boolean(formData.customer_id?.trim()),
        message: 'Please select or add a customer',
        elementId: 'qt-customer-combobox',
      },
      {
        key: 'quotation_date',
        label: 'Quotation Date',
        valid: Boolean(formData.quotation_date?.trim()),
        elementId: 'qt-quotation-date',
      },
      {
        key: 'rental_start_date',
        label: 'Rental Start Date',
        valid: Boolean(formData.rental_start_date?.trim()),
        elementId: 'qt-rental-start-date',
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
        elementId: 'qt-rental-end-date',
      },
      {
        key: 'items',
        label: 'At least one quotation line item',
        valid: items.length > 0 && items.every((it) => Boolean(it.description?.trim())),
        message: 'Each vehicle/service row requires a description',
        elementId: 'qt-vehicle-items-section',
      },
    ])
    if (!res.valid) {
      setFieldErrors(res.errors)
      setError(res.summary)
      toast.error(res.summary)
      scrollAndFocusField(res.firstElementId)
      return false
    }
    setFieldErrors({})
    return true
  }

  const handleSubmit = async (e: React.FormEvent, type: 'draft' | 'preview') => {
    e.preventDefault()
    if (loading) return
    if (!validateQuotationForm()) return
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
    const safeNum = (v: unknown, fallback = 0) => {
      const n = Number(v)
      return Number.isFinite(n) ? n : fallback
    }

    setLoading(true)
    setActionType(type)
    setError(null)

    try {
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
        passenger_count: Math.max(1, safeNum(formData.passenger_count, 1)),
        purpose: formData.purpose,
        currency: formData.currency,
        exchange_rate: safeNum(formData.exchange_rate, 1.0) || 1.0,
        discount_type: formData.discount_type as 'none' | 'percentage' | 'fixed',
        discount_value: Math.max(0, safeNum(formData.discount_value, 0)),
        tax_rate: Math.max(0, safeNum(formData.tax_rate, 0)),
        refundable_deposit: Math.max(0, safeNum(formData.refundable_deposit, 0)),
        additional_charges: Math.max(0, safeNum(formData.additional_charges, 0)),
        notes: formData.notes,
        // 12 Normalized Snapshot Fields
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
        items: items.map((rawItem) => ({
          description: rawItem.description,
          vehicle_id: rawItem.vehicle_id || null,
          rate_type: rawItem.rate_type || 'daily',
          quantity: Math.max(1, safeNum(rawItem.quantity, 1)),
          number_of_days: Math.max(0.01, safeNum(rawItem.number_of_days, 1)),
          unit_rate: Math.max(0, safeNum(rawItem.unit_rate, 0)),
          driver_charge: Math.max(0, safeNum(rawItem.driver_charge, 0)),
          additional_charge: Math.max(0, safeNum(rawItem.additional_charge, 0)),
          deposit_amount: Math.max(0, safeNum(rawItem.deposit_amount, 0)),
          allowed_km: Math.max(0, safeNum(rawItem.allowed_km, 0)),
          extra_km_charge: Math.max(0, safeNum(rawItem.extra_km_charge, 0)),
        })),
      }

      const res = await apiRequestJson<{ quotationId?: string }>('/api/quotations', 'POST', payload)
      if (!res.success || !res.quotationId) {
        const msg = res.error || 'Failed to create quotation.'
        setError(msg)
        toast.error(msg)
        return
      }

      toast.success('Quotation saved successfully.')
      router.refresh()
      if (type === 'preview') {
        router.push(`/dashboard/quotations/${res.quotationId}/preview`)
      } else {
        router.push(`/dashboard/quotations/${res.quotationId}`)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error saving quotation.'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handlePreviewPdf = () => {
    if (!formData.customer_id) {
      const msg = 'Please select or add a customer before previewing the quotation PDF.'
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
      title: 'Quotation PDF Preview',
      subtitle: `${selectedCustomer?.full_name || 'Customer'} • ${formData.rental_start_date} to ${formData.rental_end_date}`,
      badgeText: 'DRAFT PREVIEW — NOT SAVED',
      filename: 'Quotation-Draft-Preview.pdf',
      generate: async () => {
        const cs = companySettings || (await fetchClientCompanySettingsCached())
        const previewPayload = buildQuotationPreviewPayload({
          formData,
          customer: selectedCustomer ? ({ ...selectedCustomer } as Record<string, unknown>) : null,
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
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/quotations"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Create New Quotation</h1>
            <p className="text-xs text-slate-500">Single-page ERP quotation creation form with live rate calculations and snapshot isolation.</p>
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
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form noValidate className="space-y-6">
        {/* DIVISION & TEMPLATE SELECTOR */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Business Division &amp; Quotation Template
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {formData.business_division === 'hiring'
                ? 'Hiring (With Driver / Tours) uses W/D sequential numbering & the Hiring Quotation layout (WD8119).'
                : 'Rent-a-Car (Self-Drive) uses QT sequential numbering & the standard Self-Drive Quotation layout.'}
            </p>
          </div>
          {divisionAccess === 'both' ? (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-1 gap-1">
              {(['rent_a_car', 'hiring'] as const).map((div) => {
                const active = formData.business_division === div
                return (
                  <button
                    key={div}
                    type="button"
                    onClick={() => handleDivisionChange(div)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? div === 'hiring'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-amber-400 text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    {DIVISION_META[div].shortLabel}
                  </button>
                )
              })}
            </div>
          ) : (
            <span
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                formData.business_division === 'hiring'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
              }`}
            >
              {DIVISION_META[formData.business_division].label}
            </span>
          )}
        </div>

        {/* SECTION 1: Customer Information */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
              <User size={16} />
              <span>1. Customer Information</span>
            </h3>
            <button
              type="button"
              onClick={() => setIsCustomerModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all flex items-center gap-1 cursor-pointer shadow-xs"
            >
              <UserPlus size={14} />
              <span>+ Quick Add Customer</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Select Customer <RequiredMark />
              </label>
              <SearchableCustomerCombobox
                id="qt-customer-combobox"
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

            {selectedCustomer && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">{selectedCustomer.full_name}</div>
                <div className="text-slate-600 dark:text-slate-400">Mobile: {selectedCustomer.mobile}</div>
                <div className="text-slate-600 dark:text-slate-400">NIC/Passport: {selectedCustomer.nic || 'N/A'}</div>
                {selectedCustomer.company_name && <div className="text-slate-600">Company: {selectedCustomer.company_name}</div>}
              </div>
            )}
          </div>
        </div>

        {/* SECTION 2: Rental Information */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
              <Calendar size={16} />
              <span>2. Rental Information & Schedule</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-slate-800 dark:text-slate-200 font-bold text-xs">
                Duration: <span className="text-amber-600 dark:text-amber-400 font-black">{formatDurationBreakdownBadge(rentalDuration)}</span>
              </div>
              <span className="text-[10px] font-medium text-slate-400">
                24h = 1 day • 30d = 1 mo • 365d = 1 yr
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Quotation Date <RequiredMark />
              </label>
              <input
                id="qt-quotation-date"
                type="date"
                required
                value={formData.quotation_date}
                onChange={(e) => {
                  setFormData({ ...formData, quotation_date: e.target.value })
                  if (fieldErrors.quotation_date) setFieldErrors((p) => ({ ...p, quotation_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border focus:outline-none',
                  Boolean(fieldErrors.quotation_date)
                )}
              />
              <FieldErrorMessage message={fieldErrors.quotation_date} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Rental Start Date <RequiredMark />
              </label>
              <input
                id="qt-rental-start-date"
                type="date"
                required
                value={formData.rental_start_date}
                onChange={(e) => {
                  handleDateChange('rental_start_date', e.target.value)
                  if (fieldErrors.rental_start_date) setFieldErrors((p) => ({ ...p, rental_start_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border focus:outline-none',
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
                id="qt-rental-end-date"
                type="date"
                required
                value={formData.rental_end_date}
                onChange={(e) => {
                  handleDateChange('rental_end_date', e.target.value)
                  if (fieldErrors.rental_end_date) setFieldErrors((p) => ({ ...p, rental_end_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border focus:outline-none',
                  Boolean(fieldErrors.rental_end_date)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_end_date} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Destination / Route</label>
              <input
                type="text"
                value={formData.destination}
                onChange={(e) => setFormData({ ...formData, destination: e.target.value })}
                placeholder="e.g. Kandy & Nuwara Eliya"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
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
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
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
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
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
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none font-semibold"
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
                  className="w-full p-2.5 bg-emerald-50/40 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-emerald-200 dark:border-slate-700 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* SECTION 3: Vehicle and Pricing */}
        <div id="qt-vehicle-items-section" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                <Car size={16} />
                <span>3. Vehicle Items & Custom Rate Overrides</span>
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
            <button
              type="button"
              onClick={addItemRow}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all flex items-center gap-1 cursor-pointer"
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
            <div key={idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-3">
              {itemConflictReason && <VehicleConflictBanner reason={itemConflictReason} />}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Select Fleet Master Vehicle</label>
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
                    className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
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
                    className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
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
                        title="Reset to auto-calculated schedule duration"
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
                    className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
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
                    className="w-full p-2.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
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
                    placeholder="e.g. Toyota Alphard (Airport Pickup to Colombo - Bentota - Galle)"
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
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
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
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
                    className="w-full p-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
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
                <div className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 font-bold text-slate-800 dark:text-slate-100">
                  Line Total: <span className="font-mono text-amber-600 dark:text-amber-400">{formData.currency} {itemLineTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              </div>

              {items.length > 1 && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => removeItemRow(idx)}
                    className="text-rose-500 hover:text-rose-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Remove Item</span>
                  </button>
                </div>
              )}
            </div>
            )
          })}
        </div>

        {/* SECTION 4: Pricing Summary */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <Calculator size={16} />
            <span>4. Pricing Summary & Financial Calculations</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Currency</label>
              <select
                value={formData.currency}
                onChange={(e) => {
                  const cur = e.target.value
                  const defaultRates = template?.default_exchange_rates || DEFAULT_EXCHANGE_RATES
                  const newRate = cur === 'LKR' ? 1.0 : (Number(defaultRates[cur]) || 1.0)
                  setFormData({ ...formData, currency: cur, exchange_rate: newRate })
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-bold"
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
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Discount Type</label>
              <select
                value={formData.discount_type}
                onChange={(e) => setFormData({ ...formData, discount_type: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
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
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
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
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-3">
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

        {/* SECTION 5: Special Notes */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <FileText size={16} />
            <span>5. Special Notes (Visible & Editable Textarea)</span>
          </h3>
          <textarea
            rows={6}
            value={formData.special_notes}
            onChange={(e) => setFormData({ ...formData, special_notes: e.target.value })}
            className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-sans"
          />
        </div>

        {/* SECTION 6: Important Message */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <ShieldAlert size={16} />
            <span>6. Important Message Box Text</span>
          </h3>
          <textarea
            rows={4}
            value={formData.important_message}
            onChange={(e) => setFormData({ ...formData, important_message: e.target.value })}
            className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-sans"
          />
        </div>

        {/* SECTION 7: Bank Details */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <Building2 size={16} />
            <span>7. Bank Details & Payment Instructions Grid</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Account Name</label>
              <input
                type="text"
                value={formData.bank_account_name_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_account_name_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Bank Name</label>
              <input
                type="text"
                value={formData.bank_name_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_name_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Branch Name</label>
              <input
                type="text"
                value={formData.bank_branch_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_branch_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Account Number</label>
              <input
                type="text"
                value={formData.bank_account_number_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_account_number_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Swift Code</label>
              <input
                type="text"
                value={formData.bank_swift_code_snapshot}
                onChange={(e) => setFormData({ ...formData, bank_swift_code_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">Payment Instructions</label>
              <input
                type="text"
                value={formData.payment_instructions_snapshot}
                onChange={(e) => setFormData({ ...formData, payment_instructions_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* SECTION 8: Prepared By */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <User size={16} />
            <span>8. Prepared By & Signature Block Defaults</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Prepared By Name</label>
              <input
                type="text"
                value={formData.prepared_by_name_snapshot}
                onChange={(e) => setFormData({ ...formData, prepared_by_name_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Prepared By Designation</label>
              <input
                type="text"
                value={formData.prepared_by_designation_snapshot}
                onChange={(e) => setFormData({ ...formData, prepared_by_designation_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Company Name</label>
              <input
                type="text"
                value={formData.company_name_snapshot}
                onChange={(e) => setFormData({ ...formData, company_name_snapshot: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* SECTION 9: Terms and Conditions */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center gap-1.5">
            <FileText size={16} />
            <span>9. Quotation Terms and Conditions</span>
          </h3>
          <textarea
            rows={3}
            value={formData.terms_and_conditions_snapshot}
            onChange={(e) => setFormData({ ...formData, terms_and_conditions_snapshot: e.target.value })}
            className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          />
        </div>
      </form>

      {/* SECTION 10: STICKY ACTION TOOLBAR */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 py-3 px-6 shadow-2xl">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <Link
            href="/dashboard/quotations"
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100"
          >
            Cancel
          </Link>

          <div className="flex flex-wrap items-center gap-2">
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
              type="button"
              onClick={(e) => handleSubmit(e, 'draft')}
              disabled={loading}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold hover:bg-slate-50 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Save size={15} />
              <span>{loading && actionType === 'draft' ? 'Saving Draft...' : 'Save Draft'}</span>
            </button>

            <button
              type="button"
              onClick={(e) => handleSubmit(e, 'preview')}
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Eye size={15} />
              <span>{loading && actionType === 'preview' ? 'Generating Preview...' : 'Save & Preview'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      <QuickCustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onCustomerCreated={handleCustomerCreated}
      />

      {/* Pre-Save Corporate Letterhead PDF Preview Modal */}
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
          void handleSubmit({ preventDefault: () => {} } as React.FormEvent, 'preview')
        }}
      />
    </div>
  )
}
