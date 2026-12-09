'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  FileText,
  X,
  CheckCircle,
  Car,
  DollarSign,
  Calendar,
  Building,
  User,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
} from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import {
  DEFAULT_OWNER_REGISTERED_OFFICE,
  type CompanySignatureMode,
} from '@/lib/agreements/schedule-utils'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'
import { toast } from '@/components/ui/app-toast'
import { DocumentPdfPreviewModal } from '@/components/shared/document-pdf-preview-modal'
import { usePdfPreview } from '@/hooks/use-pdf-preview'
import { generateAgreementPDF } from '@/lib/documents/agreement-pdf'
import {
  buildOwnerAgreementPreviewPayload,
  fetchClientCompanySettingsCached,
} from '@/lib/documents/preview-snapshot-builders'
import {
  DAYS_PER_MONTH,
  DAYS_PER_YEAR,
  calculateRentalDuration,
  formatDurationBreakdownBadge,
} from '@/lib/utils/rental-duration'

export interface OwnerModalOption {
  id: string
  owner_number?: string | null
  full_name?: string | null
  national_id?: string | null
  address?: string | null
  mobile?: string | null
  whatsapp?: string | null
  email?: string | null
  bank_name?: string | null
  bank_branch?: string | null
  bank_account_number?: string | null
  bank_account_name?: string | null
  signature_url?: string | null
  revenue_share_pct?: number | null
  monthly_km_quota?: number | null
  owner_excess_km_rate?: number | null
}

export interface VehicleModalOption {
  id: string
  vehicle_owner_id?: string | null
  brand?: string | null
  model?: string | null
  vehicle_name?: string | null
  registration_number?: string | null
  chassis_number?: string | null
  engine_number?: string | null
  current_mileage?: number | null
  owner_monthly_rate_self?: number | null
  owner_monthly_rate_with_driver?: number | null
  agreed_payout_rate?: number | null
  owner_daily_rate_self?: number | null
  owner_daily_rate_with_driver?: number | null
  owner_flat_rate_per_day?: number | null
  monthly_km_quota?: number | null
  allowed_km_per_day?: number | null
  owner_excess_km_rate?: number | null
  extra_km_charge?: number | null
  service_interval_km?: number | null
}

export interface StaffModalOption {
  id: string
  full_name?: string | null
  role?: string | null
  designation?: string | null
  nic?: string | null
  address?: string | null
  signature_url?: string | null
}

interface NewOwnerAgreementModalProps {
  owners: OwnerModalOption[]
  vehicles: VehicleModalOption[]
  isOpen: boolean
  onClose: () => void
  initialOwnerId?: string
  initialVehicleId?: string
  staffProfiles?: StaffModalOption[]
  currentUserId?: string | null
  companyAddress?: string | null
}

function getOrdinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function formatToOrdinalDate(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr + 'T00:00:00')
    const day = getOrdinal(d.getDate())
    const month = d.toLocaleString('en-US', { month: 'long' })
    const year = d.getFullYear()
    return `${day} ${month} ${year}`
  } catch {
    return dateStr
  }
}

function formatToSlashDate(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr + 'T00:00:00')
    const day = String(d.getDate()).padStart(2, '0')
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const year = d.getFullYear()
    return `${day}/${month}/${year}`
  } catch {
    return dateStr
  }
}

function calculateEndDate(startDateStr: string, duration: string): string {
  if (!startDateStr) return ''
  try {
    const clean = startDateStr.split('T')[0]
    const parts = clean.split('-').map(Number)
    if (parts.length !== 3 || parts.some(isNaN)) return ''
    const lower = duration.toLowerCase()
    let daysToAdd = DAYS_PER_MONTH
    if (lower.includes('02 years') || lower.includes('2 year')) daysToAdd = DAYS_PER_YEAR * 2
    else if (lower.includes('year')) daysToAdd = DAYS_PER_YEAR
    else if (lower.includes('06') || lower.includes('6 month')) daysToAdd = DAYS_PER_MONTH * 6
    else if (lower.includes('03') || lower.includes('3 month')) daysToAdd = DAYS_PER_MONTH * 3
    else if (lower.includes('02') || lower.includes('2 month')) daysToAdd = DAYS_PER_MONTH * 2

    const endMs = Date.UTC(parts[0], parts[1] - 1, parts[2]) + daysToAdd * 86_400_000
    return new Date(endMs).toISOString().slice(0, 10)
  } catch {
    return ''
  }
}

function formatRoleTitle(role?: string | null): string {
  return role ? role.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : 'Authorized Officer'
}

function getVehicleMonthlyRate(v?: VehicleModalOption): string | null {
  if (!v) return null
  const rate =
    Number(v.owner_monthly_rate_self || 0) ||
    Number(v.owner_monthly_rate_with_driver || 0) ||
    Number(v.agreed_payout_rate || 0)
  return rate > 0 ? String(rate) : null
}

function getVehicleDailyRate(v?: VehicleModalOption): string | null {
  if (!v) return null
  const rate =
    Number(v.owner_daily_rate_self || 0) ||
    Number(v.owner_daily_rate_with_driver || 0) ||
    Number(v.owner_flat_rate_per_day || 0)
  return rate > 0 ? String(rate) : null
}

export function NewOwnerAgreementModal(props: NewOwnerAgreementModalProps) {
  if (!props.isOpen) return null
  const formKey = `${props.initialOwnerId || 'none'}:${props.initialVehicleId || 'none'}:${props.currentUserId || 'anon'}`
  return <NewOwnerAgreementModalForm key={formKey} {...props} />
}

function NewOwnerAgreementModalForm({
  owners,
  vehicles,
  onClose,
  initialOwnerId,
  initialVehicleId,
  staffProfiles = [],
  currentUserId = null,
  companyAddress = null,
}: NewOwnerAgreementModalProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'parties' | 'term' | 'financials' | 'signatories'>('parties')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const pdfPreview = usePdfPreview()

  const defaultRegisteredOffice = companyAddress?.trim() || DEFAULT_OWNER_REGISTERED_OFFICE
  const defaultStaffRep =
    staffProfiles.find((p) => p.id === currentUserId) || staffProfiles[0] || null
  const defaultOwner = initialOwnerId
    ? owners.find((item) => item.id === initialOwnerId)
    : undefined
  const defaultVehicle = initialVehicleId
    ? vehicles.find((item) => item.id === initialVehicleId)
    : undefined

  // 1. Owner & Vehicle Selection
  const [selectedOwnerId, setSelectedOwnerId] = useState(initialOwnerId || '')
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>(
    initialVehicleId ? [initialVehicleId] : []
  )

  // Owner editable fields
  const [ownerFullName, setOwnerFullName] = useState(defaultOwner?.full_name || '')
  const [ownerNic, setOwnerNic] = useState(defaultOwner?.national_id || '')
  const [ownerAddress, setOwnerAddress] = useState(defaultOwner?.address || '')
  const [ownerPhone, setOwnerPhone] = useState(defaultOwner?.mobile || defaultOwner?.whatsapp || '')
  const [ownerEmail, setOwnerEmail] = useState(defaultOwner?.email || '')
  const [ownerSavedSignatureUrl, setOwnerSavedSignatureUrl] = useState<string | null>(
    defaultOwner?.signature_url || null
  )
  const [includeOwnerSignature, setIncludeOwnerSignature] = useState<boolean>(
    Boolean(defaultOwner?.signature_url)
  )

  // Vehicle editable fields
  const [vehicleMakeModel, setVehicleMakeModel] = useState(
    defaultVehicle
      ? [defaultVehicle.brand, defaultVehicle.model].filter(Boolean).join(' ') ||
          defaultVehicle.vehicle_name ||
          ''
      : ''
  )
  const [vehicleRegNo, setVehicleRegNo] = useState(defaultVehicle?.registration_number || '')
  const [vehicleChassis, setVehicleChassis] = useState(defaultVehicle?.chassis_number || '')
  const [vehicleEngine, setVehicleEngine] = useState(defaultVehicle?.engine_number || '')
  const [vehicleMileage, setVehicleMileage] = useState(
    defaultVehicle?.current_mileage ? String(defaultVehicle.current_mileage) : ''
  )

  // 2. Term & Dates
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10))
  const [executionDate, setExecutionDate] = useState(todayIso)
  const [vehicleSearch, setVehicleSearch] = useState('')
  const [executionDateFormatted, setExecutionDateFormatted] = useState(() =>
    formatToOrdinalDate(todayIso)
  )
  const [initialAgreementDate, setInitialAgreementDate] = useState('')
  const [termDuration, setTermDuration] = useState('01 MONTH')
  const [startDate, setStartDate] = useState(todayIso)
  const [endDate, setEndDate] = useState(() => calculateEndDate(todayIso, '01 MONTH'))
  const [handoverDate, setHandoverDate] = useState(todayIso)

  // 3. Financial & Service Terms
  const [settlementRule, setSettlementRule] = useState('fixed_monthly')
  const [monthlyRental, setMonthlyRental] = useState(
    getVehicleMonthlyRate(defaultVehicle) || '350000'
  )
  const [revenueSharePct, setRevenueSharePct] = useState(
    defaultOwner?.revenue_share_pct ? String(defaultOwner.revenue_share_pct) : '70'
  )
  const [flatRatePerDay, setFlatRatePerDay] = useState(
    getVehicleDailyRate(defaultVehicle) || ''
  )
  const [monthlyMileageQuota, setMonthlyMileageQuota] = useState(
    defaultVehicle?.monthly_km_quota !== null && defaultVehicle?.monthly_km_quota !== undefined
      ? String(defaultVehicle.monthly_km_quota)
      : defaultOwner?.monthly_km_quota
        ? String(defaultOwner.monthly_km_quota)
        : '3000'
  )
  const [allowedKmPerDay, setAllowedKmPerDay] = useState(
    defaultVehicle?.allowed_km_per_day !== null && defaultVehicle?.allowed_km_per_day !== undefined
      ? String(defaultVehicle.allowed_km_per_day)
      : '100'
  )
  const [excessMileageRate, setExcessMileageRate] = useState(
    defaultVehicle?.owner_excess_km_rate !== null &&
      defaultVehicle?.owner_excess_km_rate !== undefined
      ? String(defaultVehicle.owner_excess_km_rate)
      : defaultVehicle?.extra_km_charge !== null && defaultVehicle?.extra_km_charge !== undefined
        ? String(defaultVehicle.extra_km_charge)
        : defaultOwner?.owner_excess_km_rate
          ? String(defaultOwner.owner_excess_km_rate)
          : '117'
  )
  const [serviceIntervalMileage, setServiceIntervalMileage] = useState(
    defaultVehicle?.service_interval_km ? String(defaultVehicle.service_interval_km) : '5000'
  )
  const [paymentDayOfMonth, setPaymentDayOfMonth] = useState('30th')
  const [renewalCharge, setRenewalCharge] = useState('3000')
  const [terminationNoticeDays, setTerminationNoticeDays] = useState('30')

  // Bank Details
  const [bankName, setBankName] = useState(defaultOwner?.bank_name || '')
  const [bankBranch, setBankBranch] = useState(defaultOwner?.bank_branch || '')
  const [bankAccountNo, setBankAccountNo] = useState(defaultOwner?.bank_account_number || '')
  const [accountHolderName, setAccountHolderName] = useState(
    defaultOwner?.bank_account_name || defaultOwner?.full_name || ''
  )

  // 4. Signatories & Remarks (Auto-filled from Logged-In User)
  const [companyRepId, setCompanyRepId] = useState(defaultStaffRep?.id || '')
  const [companyRepName, setCompanyRepName] = useState(
    defaultStaffRep?.full_name || 'Authorized Officer'
  )
  const [companyRepDesignation, setCompanyRepDesignation] = useState(
    defaultStaffRep?.designation || formatRoleTitle(defaultStaffRep?.role)
  )
  const [companyRepNic, setCompanyRepNic] = useState(defaultStaffRep?.nic || '')
  const [companyRepAddress, setCompanyRepAddress] = useState(
    defaultStaffRep?.address || defaultRegisteredOffice
  )
  const [companyRepSignatureUrl, setCompanyRepSignatureUrl] = useState<string | null>(
    defaultStaffRep?.signature_url || null
  )
  const [signatureMode, setSignatureMode] = useState<CompanySignatureMode>(
    defaultStaffRep?.signature_url ? 'auto' : 'manual'
  )
  const [customCompanySignatureUrl, setCustomCompanySignatureUrl] = useState<string | null>(null)
  const [companyWitnessName, setCompanyWitnessName] = useState('')
  const [companyWitnessNic, setCompanyWitnessNic] = useState('')
  const [companyWitnessAddress, setCompanyWitnessAddress] = useState('')
  const [companyWitnessContact, setCompanyWitnessContact] = useState('')

  const [ownerWitnessName, setOwnerWitnessName] = useState('')
  const [ownerWitnessNic, setOwnerWitnessNic] = useState('')
  const [ownerWitnessAddress, setOwnerWitnessAddress] = useState('')
  const [ownerWitnessContact, setOwnerWitnessContact] = useState('')
  const [ownerWitnessCompany, setOwnerWitnessCompany] = useState('')

  const [specialRemarks, setSpecialRemarks] = useState('')

  const applyRepresentativeProfile = (rep: StaffModalOption) => {
    setCompanyRepId(rep.id || '')
    setCompanyRepName(rep.full_name || 'Authorized Officer')
    setCompanyRepDesignation(rep.designation || formatRoleTitle(rep.role))
    setCompanyRepNic(rep.nic || '')
    setCompanyRepAddress(rep.address || defaultRegisteredOffice)
    const savedUrl = rep.signature_url || null
    setCompanyRepSignatureUrl(savedUrl)
    setSignatureMode(savedUrl ? 'auto' : 'manual')
  }

  // Filter available vehicles for selected owner
  const availableVehicles = selectedOwnerId
    ? vehicles.filter((v) => v.vehicle_owner_id === selectedOwnerId)
    : []

  const applyVehicleSelection = (vids: string[]) => {
    setSelectedVehicleIds(vids)
    if (vids.length === 0) {
      setVehicleMakeModel('')
      setVehicleRegNo('')
      setVehicleChassis('')
      setVehicleEngine('')
      setVehicleMileage('')
      return
    }

    const v = vehicles.find((item) => item.id === vids[0])
    if (!v) return

    const makeModel = [v.brand, v.model].filter(Boolean).join(' ') || v.vehicle_name || ''
    setVehicleMakeModel(makeModel)
    setVehicleRegNo(v.registration_number || '')
    setVehicleChassis(v.chassis_number || '')
    setVehicleEngine(v.engine_number || '')
    setVehicleMileage(v.current_mileage ? String(v.current_mileage) : '')

    const mRate = getVehicleMonthlyRate(v)
    if (mRate) setMonthlyRental(mRate)

    const dRate = getVehicleDailyRate(v)
    if (dRate) setFlatRatePerDay(dRate)

    setMonthlyMileageQuota(
      v.monthly_km_quota !== null && v.monthly_km_quota !== undefined
        ? String(v.monthly_km_quota)
        : '3000'
    )
    setAllowedKmPerDay(
      v.allowed_km_per_day !== null && v.allowed_km_per_day !== undefined
        ? String(v.allowed_km_per_day)
        : '100'
    )
    setExcessMileageRate(
      v.owner_excess_km_rate !== null && v.owner_excess_km_rate !== undefined
        ? String(v.owner_excess_km_rate)
        : v.extra_km_charge !== null && v.extra_km_charge !== undefined
          ? String(v.extra_km_charge)
          : '117'
    )
    if (v.service_interval_km) setServiceIntervalMileage(String(v.service_interval_km))
  }

  const applyOwnerSelection = (ownerId: string) => {
    setSelectedOwnerId(ownerId)
    applyVehicleSelection([])

    if (!ownerId) {
      setOwnerFullName('')
      setOwnerNic('')
      setOwnerAddress('')
      setOwnerPhone('')
      setOwnerEmail('')
      setBankName('')
      setBankBranch('')
      setBankAccountNo('')
      setAccountHolderName('')
      setOwnerSavedSignatureUrl(null)
      setIncludeOwnerSignature(false)
      return
    }

    const o = owners.find((item) => item.id === ownerId)
    if (!o) return

    setOwnerFullName(o.full_name || '')
    setOwnerNic(o.national_id || '')
    setOwnerAddress(o.address || '')
    setOwnerPhone(o.mobile || o.whatsapp || '')
    setOwnerEmail(o.email || '')
    setBankName(o.bank_name || '')
    setBankBranch(o.bank_branch || '')
    setBankAccountNo(o.bank_account_number || '')
    setAccountHolderName(o.bank_account_name || o.full_name || '')
    setOwnerSavedSignatureUrl(o.signature_url || null)
    setIncludeOwnerSignature(Boolean(o.signature_url))
    if (o.revenue_share_pct) setRevenueSharePct(String(o.revenue_share_pct))
    if (o.monthly_km_quota) setMonthlyMileageQuota(String(o.monthly_km_quota))
    if (o.owner_excess_km_rate) setExcessMileageRate(String(o.owner_excess_km_rate))
  }

  // Auto-calculate end date when startDate or termDuration changes
  const handleStartDateChange = (val: string) => {
    setStartDate(val)
    setEndDate(calculateEndDate(val, termDuration))
  }

  const handleTermDurationChange = (val: string) => {
    setTermDuration(val)
    setEndDate(calculateEndDate(startDate, val))
  }

  const handleExecutionDateChange = (val: string) => {
    setExecutionDate(val)
    setExecutionDateFormatted(formatToOrdinalDate(val))
  }

  const toggleVehicleSelection = (vid: string) => {
    if (selectedVehicleIds.includes(vid)) {
      applyVehicleSelection(selectedVehicleIds.filter((id) => id !== vid))
    } else {
      applyVehicleSelection([vid]) // Typically 1 vehicle per standard vehicle owner agreement
    }
  }

  const buildAgreementDataPayload = () => ({
    execution_date: executionDate,
    execution_date_formatted: executionDateFormatted || formatToOrdinalDate(executionDate),
    initial_agreement_date: initialAgreementDate || null,
    initial_agreement_date_formatted: initialAgreementDate ? formatToSlashDate(initialAgreementDate) : null,
    term_duration: termDuration,
    start_date: startDate,
    start_date_formatted: formatToSlashDate(startDate),
    end_date: endDate,
    end_date_formatted: formatToSlashDate(endDate),
    handover_date: handoverDate,
    handover_date_formatted: formatToSlashDate(handoverDate),

    owner: {
      full_name: ownerFullName,
      national_id: ownerNic,
      address: ownerAddress,
      phone: ownerPhone,
      email: ownerEmail,
    },

    vehicle: {
      make_model: vehicleMakeModel,
      registration_number: vehicleRegNo,
      chassis_number: vehicleChassis,
      engine_number: vehicleEngine,
      current_mileage: vehicleMileage,
    },

    financials: {
      settlement_rule: settlementRule,
      monthly_rental: monthlyRental ? Number(monthlyRental.replace(/[^0-9.]/g, '')) : 350000,
      monthly_mileage_quota_km:
        monthlyMileageQuota !== '' ? Number(monthlyMileageQuota) : 3000,
      allowed_km_per_day: allowedKmPerDay !== '' ? Number(allowedKmPerDay) : 100,
      excess_mileage_rate_per_km:
        excessMileageRate !== '' ? Number(excessMileageRate) : 0,
      extra_km_charge: excessMileageRate !== '' ? Number(excessMileageRate) : 0,
      service_interval_km: Number(serviceIntervalMileage) || 5000,
      payment_day_of_month: paymentDayOfMonth || '30th',
      renewal_charge: Number(renewalCharge) || 3000,
      termination_notice_days: Number(terminationNoticeDays) || 30,
    },

    bank_details: {
      account_holder_name: accountHolderName || ownerFullName,
      bank_name: bankName,
      bank_branch: bankBranch,
      bank_account_number: bankAccountNo,
    },

    signatories: (() => {
      const resolvedCompanySignatureUrl =
        signatureMode === 'manual'
          ? null
          : signatureMode === 'custom'
            ? customCompanySignatureUrl || null
            : companyRepSignatureUrl || null
      const resolvedRepAddress =
        companyRepAddress.trim() || defaultRegisteredOffice
      return {
        company_rep_id: companyRepId || currentUserId || null,
        company_rep_name: companyRepName.trim(),
        company_rep_designation: companyRepDesignation.trim(),
        company_rep_nic: companyRepNic.trim(),
        company_rep_address: resolvedRepAddress,
        signature_mode: signatureMode,
        include_company_signature:
          signatureMode !== 'manual' && Boolean(resolvedCompanySignatureUrl),
        company_rep_signature_url: resolvedCompanySignatureUrl,
        saved_signature_url: companyRepSignatureUrl || null,
        custom_signature_url: customCompanySignatureUrl || null,
        signing_location: resolvedRepAddress,
        include_owner_signature: Boolean(includeOwnerSignature && ownerSavedSignatureUrl),
        owner_signature_url:
          includeOwnerSignature && ownerSavedSignatureUrl ? ownerSavedSignatureUrl : null,
        company_witness_name: companyWitnessName.trim(),
        company_witness_nic: companyWitnessNic.trim(),
        company_witness_address: companyWitnessAddress.trim(),
        company_witness_contact: companyWitnessContact.trim(),
        owner_witness_name: ownerWitnessName.trim(),
        owner_witness_nic: ownerWitnessNic.trim(),
        owner_witness_address: ownerWitnessAddress.trim(),
        owner_witness_contact: ownerWitnessContact.trim(),
        owner_witness_company: ownerWitnessCompany.trim(),
        witness_1: {
          role: 'Witness 1',
          name: companyWitnessName.trim(),
          nic: companyWitnessNic.trim(),
          address: companyWitnessAddress.trim(),
          contact: companyWitnessContact.trim(),
        },
        witness_2: {
          role: 'Witness 2',
          name: ownerWitnessName.trim(),
          nic: ownerWitnessNic.trim(),
          address: ownerWitnessAddress.trim(),
          contact: ownerWitnessContact.trim(),
          company: ownerWitnessCompany.trim(),
        },
      }
    })(),

    special_remarks: specialRemarks || null,
  })

  const handlePreviewAgreement = () => {
    setFormError(null)
    if (!selectedOwnerId) {
      const msg = 'Please select a Vehicle Owner before previewing the agreement.'
      setFormError(msg)
      toast.error(msg)
      setActiveTab('parties')
      return
    }
    if (selectedVehicleIds.length === 0) {
      const msg = 'Please select at least one Vehicle before previewing the agreement.'
      setFormError(msg)
      toast.error(msg)
      setActiveTab('parties')
      return
    }
    const agreementDataPayload = buildAgreementDataPayload()
    void pdfPreview.openPreview({
      title: 'Owner Supply Agreement Preview',
      subtitle: `${ownerFullName || 'Owner'} • ${vehicleRegNo || vehicleMakeModel || 'Vehicle'} (${termDuration})`,
      badgeText: 'DRAFT PREVIEW — NOT SAVED',
      filename: 'Owner-Agreement-Draft-Preview.pdf',
      generate: async () => {
        const cs = await fetchClientCompanySettingsCached()
        const previewPayload = buildOwnerAgreementPreviewPayload({
          vehicle_owner_id: selectedOwnerId,
          agreement_start_date: startDate,
          agreement_end_date: endDate,
          settlement_rule: settlementRule,
          monthly_km_quota: monthlyMileageQuota !== '' ? Number(monthlyMileageQuota) : 3000,
          allowed_km_per_day: allowedKmPerDay !== '' ? Number(allowedKmPerDay) : 100,
          extra_km_charge: excessMileageRate !== '' ? Number(excessMileageRate) : 0,
          agreement_data: agreementDataPayload,
        })
        return generateAgreementPDF(previewPayload, cs)
      },
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!selectedOwnerId) {
      const msg = 'Please select a Vehicle Owner'
      setFormError(msg)
      toast.error(msg)
      setActiveTab('parties')
      return
    }

    if (selectedVehicleIds.length === 0) {
      const msg = 'Please select at least one Vehicle for this Agreement'
      setFormError(msg)
      toast.error(msg)
      setActiveTab('parties')
      return
    }

    setSubmitting(true)
    try {
      const agreementDataPayload = buildAgreementDataPayload()

      const res = await apiRequestJson<{ agreement?: any }>('/api/agreements', 'POST', {
        action: 'owner_agreement',
        vehicle_owner_id: selectedOwnerId,
        vehicle_ids: selectedVehicleIds,
        agreement_start_date: startDate,
        agreement_end_date: endDate || undefined,
        settlement_rule: settlementRule,
        fixed_monthly_amount: monthlyRental ? Number(monthlyRental.replace(/[^0-9.]/g, '')) : undefined,
        revenue_share_pct: revenueSharePct ? Number(revenueSharePct) : undefined,
        flat_rate_per_day: flatRatePerDay ? Number(flatRatePerDay) : undefined,
        monthly_km_quota: monthlyMileageQuota !== '' ? Number(monthlyMileageQuota) : 3000,
        allowed_km_per_day: allowedKmPerDay !== '' ? Number(allowedKmPerDay) : 100,
        extra_km_charge: excessMileageRate !== '' ? Number(excessMileageRate) : 0,
        termination_notice_days: Number(terminationNoticeDays) || 30,
        special_conditions: specialRemarks || undefined,
        agreement_data: agreementDataPayload,
      })

      if (res.success && res.agreement) {
        const createdAgreement = res.agreement
        void import('@/lib/documents/agreement-pdf')
          .then(({ generateAgreementPDF }) =>
            generateAgreementPDF({ ...createdAgreement, isOwner: true })
          )
          .then((doc) =>
            archiveJsPdfInBackground(doc, {
              filename: buildPcloudPdfFilename(
                'Owner-Agreement',
                createdAgreement.agreement_number,
                createdAgreement.id
              ),
              category: 'Agreements/Owner',
            })
          )
          .catch(() => {})
        toast.success('Owner Agreement created successfully')
        onClose()
        router.push(`/dashboard/agreements/owner/${res.agreement.id}`)
        router.refresh()
      } else {
        const msg = res.error || 'Failed to create Owner Agreement'
        setFormError(msg)
        toast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred during submission.'
      setFormError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 md:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-3xl my-6 flex flex-col max-h-[92vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 p-5 shrink-0 bg-slate-50/50 dark:bg-slate-850/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500">
              <FileText size={20} />
            </div>
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-base">New Vehicle Owner Rental Agreement</h3>
              <p className="text-slate-400 text-xs">Official 10-clause legal rental agreement for partner fleet</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-100 dark:border-slate-800 px-5 pt-2 gap-2 text-xs font-bold overflow-x-auto shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('parties')}
            className={`pb-2.5 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'parties'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
          >
            <User size={14} /> 1. Owner & Vehicle
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('term')}
            className={`pb-2.5 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'term'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
          >
            <Calendar size={14} /> 2. Term & Validity
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('financials')}
            className={`pb-2.5 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'financials'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
          >
            <DollarSign size={14} /> 3. Financials & Bank
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('signatories')}
            className={`pb-2.5 px-3 border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'signatories'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
          >
            <ShieldCheck size={14} /> 4. Signatories & Remarks
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {formError && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          {/* TAB 1: OWNER & VEHICLE */}
          {activeTab === 'parties' && (
            <div className="space-y-4">
              {/* Select Vehicle Owner */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-300 block">
                  Select Vehicle Owner *
                </label>
                <select
                  required
                  value={selectedOwnerId}
                  onChange={(e) => applyOwnerSelection(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                >
                  <option value="">Choose Registered Vehicle Owner...</option>
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.full_name} ({o.owner_number || 'No ID'}) {o.national_id ? `— NIC: ${o.national_id}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Owner Auto-filled & Editable Fields */}
              {selectedOwnerId && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-slate-800 dark:text-slate-200">Owner Particulars (Legal Clause 2)</span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Auto-filled • Editable</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Full Legal Name</label>
                      <input
                        type="text"
                        required
                        value={ownerFullName}
                        onChange={(e) => setOwnerFullName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">NIC / Passport Number</label>
                      <input
                        type="text"
                        required
                        value={ownerNic}
                        onChange={(e) => setOwnerNic(e.target.value)}
                        placeholder="e.g. 198512345678 or 851234567V"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Registered Address (for Legal Notices)</label>
                    <input
                      type="text"
                      required
                      value={ownerAddress}
                      onChange={(e) => setOwnerAddress(e.target.value)}
                      placeholder="e.g. No. 123, Galle Road, Colombo 03"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Contact Phone</label>
                      <input
                        type="text"
                        value={ownerPhone}
                        onChange={(e) => setOwnerPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Notice Email</label>
                      <input
                        type="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Select Vehicle */}
              {selectedOwnerId && (
                <div className="space-y-2">
                  <label className="font-bold text-slate-700 dark:text-slate-300 block flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Car size={15} className="text-amber-500" /> Select Leased Vehicle *
                    </span>
                    <span className="text-[11px] font-normal text-slate-400">
                      {availableVehicles.length} vehicle(s) registered under this owner
                    </span>
                  </label>

                  {availableVehicles.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 text-xs">
                      No vehicles are currently linked to this owner. Please assign or register a vehicle under this owner first.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {availableVehicles.length > 3 && (
                        <input
                          type="text"
                          value={vehicleSearch}
                          onChange={(e) => setVehicleSearch(e.target.value)}
                          placeholder="Filter owner vehicles by Reg No or Model..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                        />
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {availableVehicles
                          .filter((v) => {
                            const q = vehicleSearch.trim().toLowerCase()
                            if (!q) return true
                            return `${v.registration_number || ''} ${v.brand || ''} ${v.model || ''} ${v.vehicle_name || ''}`
                              .toLowerCase()
                              .includes(q)
                          })
                          .map((v) => {
                            const isSelected = selectedVehicleIds.includes(v.id)
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => toggleVehicleSelection(v.id)}
                                className={`p-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-amber-500/10 border-amber-400 text-amber-700 dark:text-amber-300 font-bold shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                                }`}
                              >
                                <div>
                                  <div className="font-black text-xs">{v.registration_number || 'NO REG'}</div>
                                  <div className="text-[11px] text-slate-500 font-normal">
                                    {v.brand} {v.model || v.vehicle_name}
                                  </div>
                                </div>
                                {isSelected && <CheckCircle size={16} className="text-amber-500 shrink-0" />}
                              </button>
                            )
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Vehicle Particulars (Schedule) */}
              {selectedVehicleIds.length > 0 && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-slate-800 dark:text-slate-200">Vehicle Schedule Particulars</span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Auto-filled • Editable</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Make & Model</label>
                      <input
                        type="text"
                        required
                        value={vehicleMakeModel}
                        onChange={(e) => setVehicleMakeModel(e.target.value)}
                        placeholder="e.g. Toyota KDH 200 / Suzuki Wagon R"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Registration Number</label>
                      <input
                        type="text"
                        required
                        value={vehicleRegNo}
                        onChange={(e) => setVehicleRegNo(e.target.value)}
                        placeholder="e.g. WP CBA-1234"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Chassis Number</label>
                      <input
                        type="text"
                        value={vehicleChassis}
                        onChange={(e) => setVehicleChassis(e.target.value)}
                        placeholder="e.g. KDH201-1002345"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Engine Number</label>
                      <input
                        type="text"
                        value={vehicleEngine}
                        onChange={(e) => setVehicleEngine(e.target.value)}
                        placeholder="e.g. 1KD-1234567"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Current Mileage (Km)</label>
                      <input
                        type="text"
                        value={vehicleMileage}
                        onChange={(e) => setVehicleMileage(e.target.value)}
                        placeholder="e.g. 75400"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TERM & VALIDITY */}
          {activeTab === 'term' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Agreement Execution Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={executionDate}
                    onChange={(e) => handleExecutionDateChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  />
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 font-mono">
                    Renders as: &quot;{executionDateFormatted}&quot;
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Handover Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={handoverDate}
                    onChange={(e) => setHandoverDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  />
                  <span className="text-[11px] text-slate-400 mt-1 block">
                    Date vehicle physically handed over (Clause 1.1)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Term Duration *
                  </label>
                  <select
                    value={termDuration}
                    onChange={(e) => handleTermDurationChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="01 MONTH">01 MONTH</option>
                    <option value="02 MONTHS">02 MONTHS</option>
                    <option value="03 MONTHS">03 MONTHS</option>
                    <option value="06 MONTHS">06 MONTHS</option>
                    <option value="01 YEAR">01 YEAR</option>
                    <option value="02 YEARS">02 YEARS</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  />
                </div>
              </div>

              {(() => {
                const agrDur = calculateRentalDuration(startDate, endDate)
                const numericMonthly = Number(String(monthlyRental || '').replace(/[^0-9.]/g, '')) || 0
                const estContractVal = Math.round(numericMonthly * agrDur.monthsExact)
                return (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-amber-700 dark:text-amber-300">Agreement Duration: </span>
                      <span className="font-black text-slate-900 dark:text-white">{formatDurationBreakdownBadge(agrDur)}</span>
                    </div>
                    {estContractVal > 0 && (
                      <div className="font-bold text-slate-700 dark:text-slate-200">
                        Est. Contract Value: <span className="font-mono text-amber-600 dark:text-amber-400">LKR {estContractVal.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Initial Agreement Date (for renewal) */}
              <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 space-y-2">
                <label className="font-bold text-slate-700 dark:text-slate-300 block">
                  Initial Agreement Date (If this is a renewal/replacement)
                </label>
                <input
                  type="date"
                  value={initialAgreementDate}
                  onChange={(e) => setInitialAgreementDate(e.target.value)}
                  className="w-full sm:w-1/2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-400">
                  If filled, Clause 1.3 will state: &quot;This Agreement supersedes and replaces the initial agreement entered into on [Date]&quot;. Leave blank if this is the first agreement.
                </p>
              </div>

              {/* Termination Notice */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Termination Notice Period (Days)
                  </label>
                  <input
                    type="number"
                    value={terminationNoticeDays}
                    onChange={(e) => setTerminationNoticeDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Standard: 30 days prior written notice (Clause 6.1)</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: FINANCIALS & BANK */}
          {activeTab === 'financials' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/30 dark:bg-amber-950/10 space-y-3">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold">
                  <DollarSign size={16} /> Commercial Payment Structure (Clauses 4 & 5)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Agreed Monthly Rental (Rs.) *
                    </label>
                    <input
                      type="text"
                      required
                      value={monthlyRental}
                      onChange={(e) => setMonthlyRental(e.target.value)}
                      placeholder="e.g. 350,000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Monthly Payment Day *
                    </label>
                    <input
                      type="text"
                      value={paymentDayOfMonth}
                      onChange={(e) => setPaymentDayOfMonth(e.target.value)}
                      placeholder="e.g. 30th"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Default: 30th of each calendar month</span>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Renewal Document Fee (Rs.)
                    </label>
                    <input
                      type="number"
                      value={renewalCharge}
                      onChange={(e) => setRenewalCharge(e.target.value)}
                      placeholder="e.g. 3000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Standard: Rs. 3,000/- upon renewal</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Monthly KM Quota *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={monthlyMileageQuota}
                      onChange={(e) => setMonthlyMileageQuota(e.target.value)}
                      placeholder="e.g. 3000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Pre-filled from Vehicle • Overridable</span>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Allowed KM / Day *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={allowedKmPerDay}
                      onChange={(e) => setAllowedKmPerDay(e.target.value)}
                      placeholder="e.g. 100"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Agreement-only (Vehicle unchanged)</span>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Extra KM Charge (Rs./Km) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={excessMileageRate}
                      onChange={(e) => setExcessMileageRate(e.target.value)}
                      placeholder="e.g. 117"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Default from Owner Excess Rate</span>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Service Interval (Km) *
                    </label>
                    <input
                      type="number"
                      required
                      value={serviceIntervalMileage}
                      onChange={(e) => setServiceIntervalMileage(e.target.value)}
                      placeholder="e.g. 5000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">Routine service borne by owner</span>
                  </div>
                </div>
              </div>

              {/* Owner Bank Account Details */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3">
                <div className="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
                  <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Building size={14} className="text-amber-500" /> Owner Remittance Bank Account (Clause 5.3)
                  </span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Auto-filled • Editable</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      required
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="Name as registered with bank"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Bank Name</label>
                    <input
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. Commercial Bank of Ceylon / HNB"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Bank Account Number</label>
                    <input
                      type="text"
                      required
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="Account number"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">Bank Branch</label>
                    <input
                      type="text"
                      required
                      value={bankBranch}
                      onChange={(e) => setBankBranch(e.target.value)}
                      placeholder="Branch name (e.g. Kohuwala / Nugegoda)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SIGNATORIES & REMARKS */}
          {activeTab === 'signatories' && (
            <div className="space-y-4">
              {/* Company Representative (The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd) */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd
                  </span>
                  {defaultStaffRep && (
                    <button
                      type="button"
                      onClick={() => applyRepresentativeProfile(defaultStaffRep)}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      Reset to My Profile
                    </button>
                  )}
                </div>

                {staffProfiles.length > 0 && (
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Authorized Staff Representative
                    </label>
                    <select
                      value={companyRepId}
                      onChange={(e) => {
                        const found = staffProfiles.find((p) => p.id === e.target.value)
                        if (found) {
                          applyRepresentativeProfile(found)
                        } else {
                          setCompanyRepId(e.target.value)
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      {staffProfiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.designation ? `— ${p.designation}` : `(${p.role})`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Authorized Officer Name
                    </label>
                    <input
                      type="text"
                      required
                      value={companyRepName}
                      onChange={(e) => setCompanyRepName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      required
                      value={companyRepDesignation}
                      onChange={(e) => setCompanyRepDesignation(e.target.value)}
                      placeholder="e.g. Managing Director / Manager"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      NIC Number
                    </label>
                    <input
                      type="text"
                      value={companyRepNic}
                      onChange={(e) => setCompanyRepNic(e.target.value)}
                      placeholder="Representative NIC"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                    Registered Company Address
                  </label>
                  <input
                    type="text"
                    value={companyRepAddress}
                    onChange={(e) => setCompanyRepAddress(e.target.value)}
                    placeholder={DEFAULT_OWNER_REGISTERED_OFFICE}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                {/* Flexible Company Signature Mode */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Company Signature Mode
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Choose automatic saved E-signature, blank space for wet-ink signing, or custom draw/upload
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        value: 'auto' as CompanySignatureMode,
                        title: 'Auto (Saved Signature)',
                        desc: companyRepSignatureUrl
                          ? 'Embed saved staff E-signature & seal'
                          : 'No saved signature on profile yet',
                      },
                      {
                        value: 'manual' as CompanySignatureMode,
                        title: 'Manual (Pen Signing)',
                        desc: 'Leave blank dotted line for hand signing',
                      },
                      {
                        value: 'custom' as CompanySignatureMode,
                        title: 'Custom (Upload / Draw)',
                        desc: 'Upload image or draw signature below',
                      },
                    ].map((opt) => {
                      const active = signatureMode === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSignatureMode(opt.value)}
                          className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer ${
                            active
                              ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/30 ring-1 ring-amber-400/50'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                          }`}
                        >
                          <div className="font-bold text-slate-900 dark:text-white text-xs">
                            {opt.title}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {opt.desc}
                          </div>
                        </button>
                      )
                    })}
                  </div>

                  {signatureMode === 'auto' && (
                    <div className="flex items-center gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="w-32 h-11 rounded bg-slate-50 dark:bg-slate-800 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center p-1 overflow-hidden shrink-0">
                        {companyRepSignatureUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={companyRepSignatureUrl}
                            alt="Staff signature"
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[10px] text-slate-400">No signature saved</span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {companyRepSignatureUrl
                          ? 'Representative saved digital signature & company seal will render automatically on Print and PDF.'
                          : 'This staff profile has no saved signature. Blank signing space will be shown unless you switch to Custom or upload one in Team settings.'}
                      </span>
                    </div>
                  )}

                  {signatureMode === 'manual' && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500">
                      Digital company signature &amp; stamp omitted — a clean dotted signature line with generous vertical headroom will print for wet-ink pen signing.
                    </div>
                  )}

                  {signatureMode === 'custom' && (
                    <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <SignatureUploadField
                        compact
                        allowDraw
                        entityFolder="staff"
                        entityId={companyRepId || currentUserId || undefined}
                        label="Custom Company Representative Signature"
                        helperText="Upload a PNG/JPG or click Draw Signature to sketch directly with mouse/touch."
                        value={customCompanySignatureUrl}
                        onChange={setCustomCompanySignatureUrl}
                      />
                    </div>
                  )}
                </div>

                {/* Single Vehicle Owner / Lessor Signature Option */}
                <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-700 dark:text-slate-200 text-xs block">
                        The Vehicle Owner / Lessor (Single Party)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {ownerFullName || 'Selected Vehicle Owner'}
                        {ownerNic ? ` • NIC: ${ownerNic}` : ''}
                      </span>
                    </div>
                    {ownerSavedSignatureUrl ? (
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100">
                        <input
                          type="checkbox"
                          checked={includeOwnerSignature}
                          onChange={(e) => setIncludeOwnerSignature(e.target.checked)}
                          className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                        />
                        <span>Include saved Owner E-Signature</span>
                      </label>
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        No saved E-signature on selected Owner profile (manual dotted line)
                      </span>
                    )}
                  </div>
                  {ownerSavedSignatureUrl && includeOwnerSignature && (
                    <div className="w-32 h-11 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center p-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ownerSavedSignatureUrl}
                        alt="Owner E-Signature"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Witness 1 & Witness 2 Particulars (Matching 2-Column Layout) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Witness 1 */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3">
                  <span className="font-bold text-slate-800 dark:text-slate-200 block border-b border-slate-200 dark:border-slate-800 pb-1">
                    Witness 1 Particulars (Company / Optional)
                  </span>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Name
                    </label>
                    <input
                      type="text"
                      value={companyWitnessName}
                      onChange={(e) => setCompanyWitnessName(e.target.value)}
                      placeholder="Witness 1 Full Name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      ID No. (NIC / Passport)
                    </label>
                    <input
                      type="text"
                      value={companyWitnessNic}
                      onChange={(e) => setCompanyWitnessNic(e.target.value)}
                      placeholder="Witness 1 ID No."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      value={companyWitnessAddress}
                      onChange={(e) => setCompanyWitnessAddress(e.target.value)}
                      placeholder="Witness 1 Address"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Mobile No
                    </label>
                    <input
                      type="text"
                      value={companyWitnessContact}
                      onChange={(e) => setCompanyWitnessContact(e.target.value)}
                      placeholder="Witness 1 Mobile"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Witness 2 */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-3">
                  <span className="font-bold text-slate-800 dark:text-slate-200 block border-b border-slate-200 dark:border-slate-800 pb-1">
                    Witness 2 Particulars (Owner / Optional)
                  </span>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Name
                    </label>
                    <input
                      type="text"
                      value={ownerWitnessName}
                      onChange={(e) => setOwnerWitnessName(e.target.value)}
                      placeholder="Witness 2 Full Name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      ID No. (NIC / Passport)
                    </label>
                    <input
                      type="text"
                      value={ownerWitnessNic}
                      onChange={(e) => setOwnerWitnessNic(e.target.value)}
                      placeholder="Witness 2 ID No."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      value={ownerWitnessAddress}
                      onChange={(e) => setOwnerWitnessAddress(e.target.value)}
                      placeholder="Witness 2 Address"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                        Mobile No
                      </label>
                      <input
                        type="text"
                        value={ownerWitnessContact}
                        onChange={(e) => setOwnerWitnessContact(e.target.value)}
                        placeholder="Witness 2 Mobile"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                        Occupation (Opt.)
                      </label>
                      <input
                        type="text"
                        value={ownerWitnessCompany}
                        onChange={(e) => setOwnerWitnessCompany(e.target.value)}
                        placeholder="Occupation"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 10 - Special Remarks */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-300 block">
                  Section 10 - Special Remarks / Specific Covenants (Optional)
                </label>
                <textarea
                  rows={3}
                  value={specialRemarks}
                  onChange={(e) => setSpecialRemarks(e.target.value)}
                  placeholder="e.g. Vehicle fitted with branded roof luggage rack; GPS tracker ID: TRK-9902; Special condition on fuel allowance, etc."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Navigation & Action Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
            <div>
              {activeTab !== 'parties' && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'signatories') setActiveTab('financials')
                    else if (activeTab === 'financials') setActiveTab('term')
                    else if (activeTab === 'term') setActiveTab('parties')
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 flex items-center gap-1 transition-all"
                >
                  <ChevronLeft size={16} /> Previous
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePreviewAgreement}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <FileText size={14} />
                <span>Preview Agreement</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-all cursor-pointer"
              >
                Cancel
              </button>

              {activeTab !== 'signatories' ? (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null)
                    if (activeTab === 'parties') {
                      if (!selectedOwnerId) {
                        const msg = 'Please select a Vehicle Owner'
                        setFormError(msg)
                        toast.error(msg)
                        return
                      }
                      if (selectedVehicleIds.length === 0) {
                        const msg = 'Please select a Vehicle'
                        setFormError(msg)
                        toast.error(msg)
                        return
                      }
                      setActiveTab('term')
                    } else if (activeTab === 'term') {
                      setActiveTab('financials')
                    } else if (activeTab === 'financials') {
                      setActiveTab('signatories')
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold hover:bg-slate-800 transition-all flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-black hover:bg-amber-300 transition-all cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {submitting ? 'Creating Agreement...' : 'Generate Legal Owner Agreement'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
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
        saveNowLabel="Save Owner Agreement"
        isSaving={submitting}
        onSaveNow={() => {
          pdfPreview.closePreview()
          void handleSubmit({ preventDefault: () => {} } as React.FormEvent)
        }}
      />
    </div>
  )
}
