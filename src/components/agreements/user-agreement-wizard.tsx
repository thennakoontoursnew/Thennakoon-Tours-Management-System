'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  FileText,
  User,
  Car,
  Calendar,
  DollarSign,
  Users,
  MapPin,
  ShieldAlert,
  CheckCircle,
  Lock,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Plus,
  Trash2,
} from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { UserAgreementFormData, validateUserAgreementData } from '@/lib/agreements/user-agreement-service'
import { calculateRentalDuration, formatDurationBreakdownBadge } from '@/lib/utils/rental-duration'
import type { BlockingInterval } from '@/lib/fleet/vehicle-availability'
import { useVehicleAvailability } from '@/hooks/use-vehicle-availability'
import { VehicleAvailabilityBar, VehicleConflictBanner } from '@/components/quotations/vehicle-availability-bar'
import { SearchableCustomerCombobox, type SearchableCustomerOption } from '@/components/shared/searchable-customer-combobox'
import { SearchableVehicleCombobox, type SearchableVehicleOption } from '@/components/shared/searchable-vehicle-combobox'
import { DocumentPdfPreviewModal } from '@/components/shared/document-pdf-preview-modal'
import { usePdfPreview } from '@/hooks/use-pdf-preview'
import { generateAgreementPDF } from '@/lib/documents/agreement-pdf'
import { buildUserAgreementPreviewPayload, fetchClientCompanySettingsCached } from '@/lib/documents/preview-snapshot-builders'
import QuickCustomerModal from '@/app/(dashboard)/dashboard/quotations/new/quick-customer-modal'
import { DEFAULT_LESSOR_BRANCH_ADDRESS } from '@/lib/agreements/schedule-utils'
import { USER_AGREEMENT_VERSION } from '@/lib/agreements/templates/user-agreement-v1'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import { WitnessesEditorPanel } from '@/components/agreements/witnesses-editor-panel'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
  type RequiredFieldRule,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { toast } from '@/components/ui/app-toast'

interface AgreementVehicleOption extends SearchableVehicleOption {
  colour?: string | null
  current_mileage?: number | null
  refundable_deposit?: number | null
  monthly_km_quota?: number | null
  allowed_km_per_day?: number | null
  extra_km_charge?: number | null
}

interface UserAgreementWizardProps {
  initialData: UserAgreementFormData
  customers?: SearchableCustomerOption[]
  vehicles?: AgreementVehicleOption[]
  initialBlockingIntervals?: BlockingInterval[]
  companySettings?: Record<string, unknown>
}

export function UserAgreementWizard({
  initialData,
  customers = [],
  vehicles = [],
  initialBlockingIntervals = [],
  companySettings,
}: UserAgreementWizardProps) {
  const router = useRouter()
  const [form, setForm] = useState<UserAgreementFormData>(initialData)
  const [customersList, setCustomersList] = useState<SearchableCustomerOption[]>(customers || [])
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false)
  const [showUnavailableVehicles, setShowUnavailableVehicles] = useState(false)
  const [activeSection, setActiveSection] = useState<string>('A')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const pdfPreview = usePdfPreview()

  const SECTION_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'] as const

  const getRulesForWizardSection = (sectionId: string): RequiredFieldRule[] => {
    if (sectionId === 'A') {
      return [
        {
          key: 'agreement_date',
          label: 'Agreement Date',
          valid: Boolean(form.agreement_date?.trim()),
          elementId: 'wizard-agreement-date',
        },
      ]
    }
    if (sectionId === 'B') {
      return [
        {
          key: 'lessee_full_name',
          label: 'Lessee Full Name & Surname',
          valid: Boolean(form.lessee.full_name?.trim()),
          elementId: 'wizard-lessee-full-name',
        },
        {
          key: 'lessee_identifier',
          label: 'NIC / Passport Number',
          valid: Boolean(form.lessee.identifier_no?.trim()),
          elementId: 'wizard-lessee-identifier',
        },
        {
          key: 'lessee_mobile',
          label: 'Mobile Phone',
          valid: Boolean(form.lessee.mobile?.trim()),
          elementId: 'wizard-lessee-mobile',
        },
        {
          key: 'lessee_address',
          label: 'Registered Postal Address',
          valid: Boolean(form.lessee.address?.trim()),
          elementId: 'wizard-lessee-address',
        },
      ]
    }
    if (sectionId === 'C') {
      return [
        {
          key: 'vehicle_reg',
          label: 'Vehicle Registration Number',
          valid: Boolean(form.vehicle.registration_number?.trim()),
          elementId: 'wizard-vehicle-reg',
        },
      ]
    }
    if (sectionId === 'D' || sectionId === 'E') {
      return [
        {
          key: 'rental_start_at',
          label: 'Rental Start Date & Time',
          valid: Boolean(form.rental_start_at?.trim()),
          elementId: 'wizard-rental-start',
        },
        {
          key: 'rental_end_at',
          label: 'Rental Return Date & Time',
          valid: Boolean(form.rental_end_at?.trim()) && form.rental_end_at > form.rental_start_at,
          message: !form.rental_end_at?.trim()
            ? 'This field is required'
            : 'Return date & time must be after rental start',
          elementId: 'wizard-rental-end',
        },
        {
          key: 'daily_rental_rate',
          label: 'Daily Rental Tariff (LKR)',
          valid:
            Number.isFinite(Number(form.rental.daily_rental_rate)) &&
            Number(form.rental.daily_rental_rate) >= 0,
          message: 'Enter a valid rental tariff',
          elementId: 'wizard-daily-rate',
        },
      ]
    }
    return []
  }

  const validateSectionsUpTo = (inclusiveSectionId: string): boolean => {
    const targetIdx = SECTION_ORDER.indexOf(inclusiveSectionId as (typeof SECTION_ORDER)[number])
    for (let i = 0; i <= targetIdx; i++) {
      const secId = SECTION_ORDER[i]
      const res = validateRequiredRules(getRulesForWizardSection(secId))
      if (!res.valid) {
        setFieldErrors(res.errors)
        setError(res.summary)
        toast.error(res.summary)
        setActiveSection(secId)
        scrollAndFocusField(res.firstElementId)
        return false
      }
    }
    setFieldErrors({})
    setError('')
    return true
  }

  const handleNavigateSection = (nextSectionId: string) => {
    const currentIdx = SECTION_ORDER.indexOf(activeSection as (typeof SECTION_ORDER)[number])
    const nextIdx = SECTION_ORDER.indexOf(nextSectionId as (typeof SECTION_ORDER)[number])
    if (nextIdx > currentIdx) {
      const checkIdx = Math.max(0, nextIdx - 1)
      if (!validateSectionsUpTo(SECTION_ORDER[checkIdx])) {
        return
      }
    }
    setError('')
    setActiveSection(nextSectionId)
  }

  const rentalDuration = calculateRentalDuration(form.rental_start_at, form.rental_end_at)
  const validation = validateUserAgreementData(form)

  const {
    availabilityMap,
    availableCount,
    unavailableCount,
    isRefreshing: isAvailabilityRefreshing,
    dateRangeLabel,
  } = useVehicleAvailability({
    vehicles,
    initialBlockingIntervals,
    startDate: form.rental_start_at,
    endDate: form.rental_end_at,
    excludeBookingId: form.booking_id,
    allowedVehicleIds: initialData.vehicle_id ? [initialData.vehicle_id] : [],
  })

  const vehicleConflictReason =
    form.vehicle_id && availabilityMap[form.vehicle_id] && !availabilityMap[form.vehicle_id].isAvailable
      ? availabilityMap[form.vehicle_id].primaryReason
      : null

  const handleLesseeCustomerPick = (cid: string, custObj?: SearchableCustomerOption | null) => {
    if (!cid) {
      setForm((prev) => ({ ...prev, customer_id: '' }))
      return
    }
    const found = custObj || customersList.find((c) => c.id === cid)
    if (custObj && !customersList.some((c) => c.id === cid)) {
      setCustomersList((prev) => [custObj, ...prev])
    }
    if (!found) return
    const nic = found.nic || ''
    const passport = found.passport_number || ''
    setForm((prev) => ({
      ...prev,
      customer_id: cid,
      lessee: {
        ...prev.lessee,
        full_name: found.full_name || prev.lessee.full_name,
        company_name: found.company_name || '',
        nic,
        passport_number: passport,
        identifier_type: nic ? 'NIC' : 'Passport',
        identifier_no: nic || passport || prev.lessee.identifier_no,
        mobile: found.mobile || prev.lessee.mobile,
        email: found.email || '',
        address: found.address_line_1 || found.address || prev.lessee.address,
        driving_license_number: found.driving_license_number || prev.lessee.driving_license_number,
        saved_signature_url: found.signature_url || prev.lessee.saved_signature_url,
      },
    }))
  }

  const handleAgreementVehiclePick = (vid: string) => {
    if (!vid) {
      setForm((prev) => ({ ...prev, vehicle_id: undefined }))
      return
    }
    const v = vehicles.find((vh) => vh.id === vid)
    if (!v) return
    const makeModel = [v.brand || v.make, v.model].filter(Boolean).join(' ').trim() || v.vehicle_name || ''
    setForm((prev) => ({
      ...prev,
      vehicle_id: vid,
      vehicle: {
        ...prev.vehicle,
        id: vid,
        vehicle_name: v.vehicle_name || makeModel,
        make_model: makeModel,
        registration_number: v.registration_number || '',
        color: v.colour || prev.vehicle.color,
        fuel_type: v.fuel_type || prev.vehicle.fuel_type,
        pickup_odometer: v.current_mileage !== null && v.current_mileage !== undefined ? Number(v.current_mileage) : prev.vehicle.pickup_odometer,
      },
      rental: {
        ...prev.rental,
        daily_rental_rate: Number(v.daily_rate || prev.rental.daily_rental_rate),
        monthly_rental_rate: v.monthly_rate ? Number(v.monthly_rate) : prev.rental.monthly_rental_rate,
        security_deposit: Number(v.refundable_deposit ?? prev.rental.security_deposit),
        monthly_km_quota: Number(v.monthly_km_quota ?? prev.rental.monthly_km_quota),
        allowed_km_per_day: Number(v.allowed_km_per_day ?? prev.rental.allowed_km_per_day),
        extra_km_rate: Number(v.extra_km_charge ?? prev.rental.extra_km_rate),
      },
    }))
  }

  const handleRentalScheduleChange = (field: 'rental_start_at' | 'rental_end_at', value: string) => {
    const nextStart = field === 'rental_start_at' ? value : form.rental_start_at
    const nextEnd = field === 'rental_end_at' ? value : form.rental_end_at
    const dur = calculateRentalDuration(nextStart, nextEnd)
    setForm((prev) => ({
      ...prev,
      rental_start_at: nextStart,
      rental_end_at: nextEnd,
      rental_period_days: dur.totalDays,
      rental_period_weeks: Math.round((dur.totalDays / 7) * 10) / 10,
      rental_period_months: dur.monthsExact,
    }))
  }

  const handleSaveDraft = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const res = await apiRequestJson<{ agreement?: any }>('/api/agreements', 'POST', {
        action: 'draft',
        formData: form,
      })
      if (res.success && res.agreement) {
        toast.success('Agreement draft saved successfully.')
        router.refresh()
      } else {
        const msg = res.error || 'Failed to save draft.'
        setError(msg)
        toast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while saving draft.'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  const handleGenerate = async () => {
    if (saving) return
    if (!validateSectionsUpTo('K')) return
    setSaving(true)
    setError('')
    try {
      const res = await apiRequestJson<{ agreement?: any }>('/api/agreements', 'POST', {
        action: 'create_or_lock',
        formData: form,
      })
      if (res.success && res.agreement) {
        const agreementRec = res.agreement
        void import('@/lib/documents/agreement-pdf')
          .then(({ generateAgreementPDF }) =>
            generateAgreementPDF({ ...agreementRec, isOwner: false })
          )
          .then((doc) =>
            archiveJsPdfInBackground(doc, {
              filename: buildPcloudPdfFilename(
                'User-Agreement',
                agreementRec.agreement_number || form.agreement_number,
                agreementRec.id
              ),
              category: 'Agreements/User',
              businessDivision:
                (agreementRec as { business_division?: string | null }).business_division ||
                (form as { business_division?: string | null }).business_division ||
                'rent_a_car',
            })
          )
          .catch(() => {})
        toast.success('User agreement generated and locked.')
        router.refresh()
        router.push(`/dashboard/agreements/${res.agreement.id}/preview`)
      } else {
        const msg = res.error || 'Failed to generate agreement.'
        setError(msg)
        toast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while generating agreement.'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  const handlePreviewAgreementPdf = () => {
    setError('')
    void pdfPreview.openPreview({
      title: `User Rental Agreement Preview (${form.agreement_number || 'DRAFT'})`,
      subtitle: `${form.lessee.full_name || 'Lessee'} • ${form.vehicle.registration_number || form.vehicle.make_model || 'Vehicle'}`,
      badgeText: 'DRAFT PREVIEW — NOT SAVED',
      filename: `${form.agreement_number || 'User-Agreement'}-Preview.pdf`,
      generate: async () => {
        const cs = companySettings || (await fetchClientCompanySettingsCached())
        const previewPayload = buildUserAgreementPreviewPayload(form, cs)
        return generateAgreementPDF(previewPayload, cs)
      },
    })
  }

  const sections = [
    { id: 'A', label: 'A. Agreement Info', badge: 'AUTO-FILLED' },
    { id: 'B', label: 'B. Lessee Info', badge: 'AUTO-FILLED' },
    { id: 'C', label: 'C. Vehicle Info', badge: 'AUTO-FILLED' },
    { id: 'D', label: 'D. Rental Info', badge: 'AUTO-FILLED' },
    { id: 'E', label: 'E. Charges & Deposit', badge: 'AUTO-FILLED' },
    { id: 'F', label: 'F. Permitted Drivers', badge: 'MANUAL' },
    { id: 'G', label: 'G. Pickup & Delivery', badge: 'MANUAL' },
    { id: 'H', label: 'H. Special Notes', badge: 'MANUAL' },
    { id: 'I', label: 'I. Execution & Witnesses', badge: 'AUTO-FILLED' },
    { id: 'J', label: 'J. Witnesses', badge: 'OPTIONAL' },
    { id: 'K', label: 'K. Review & Generate', badge: 'LOCKED TERMS' },
  ]

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* Wizard Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-amber-500 text-sm">{form.agreement_number}</span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20 uppercase">
              {form.template_version}
            </span>
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1">
            User Agreement Details Form
          </h1>
          <p className="text-xs text-slate-400">
            Review auto-filled database data, complete agreement-specific fields, and generate locked snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePreviewAgreementPdf}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs hover:bg-amber-500/20 flex items-center gap-1.5 cursor-pointer"
          >
            <FileText size={14} />
            <span>Preview Agreement PDF</span>
          </button>
          <button
            onClick={handleSaveDraft}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            Save Draft
          </button>
          <button
            onClick={handleGenerate}
            disabled={saving || !validation.isValid}
            className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            {saving ? 'Generating...' : 'Generate & Lock Snapshot'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => handleNavigateSection(s.id)}
            className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSection === s.id
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <span>{s.label}</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${s.badge === 'AUTO-FILLED' ? 'bg-emerald-500/10 text-emerald-600' : s.badge === 'MANUAL' ? 'bg-blue-500/10 text-blue-600' : 'bg-slate-200 text-slate-700'}`}>
              {s.badge}
            </span>
          </button>
        ))}
      </div>

      {/* SECTION A: AGREEMENT INFORMATION */}
      {activeSection === 'A' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">A. Agreement Information</h2>
            <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded">AUTO-FILLED</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Agreement Number (Auto)</label>
              <input
                disabled
                value={form.agreement_number}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Agreement Date <RequiredMark />
              </label>
              <input
                id="wizard-agreement-date"
                type="date"
                value={form.agreement_date}
                onChange={(e) => {
                  setForm({ ...form, agreement_date: e.target.value })
                  if (fieldErrors.agreement_date) setFieldErrors((p) => ({ ...p, agreement_date: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white',
                  Boolean(fieldErrors.agreement_date)
                )}
              />
              <FieldErrorMessage message={fieldErrors.agreement_date} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Legal Template Version</label>
              <input
                disabled
                value={form.template_version}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION B: LESSEE INFORMATION */}
      {activeSection === 'B' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">B. Lessee Information (Hirer)</h2>
            <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded">AUTO-FILLED WITH MANUAL OVERRIDE</span>
          </div>

          {customersList.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-700/70 text-xs">
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Search / Switch CRM Lessee
              </label>
              <SearchableCustomerCombobox
                customers={customersList}
                value={form.customer_id}
                onChange={handleLesseeCustomerPick}
                onQuickAddClick={() => setIsCustomerModalOpen(true)}
                allowClear={false}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Full Name & Surname <RequiredMark />
              </label>
              <input
                id="wizard-lessee-full-name"
                value={form.lessee.full_name}
                onChange={(e) => {
                  setForm({ ...form, lessee: { ...form.lessee, full_name: e.target.value } })
                  if (fieldErrors.lessee_full_name) setFieldErrors((p) => ({ ...p, lessee_full_name: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold',
                  Boolean(fieldErrors.lessee_full_name)
                )}
              />
              <FieldErrorMessage message={fieldErrors.lessee_full_name} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Company Name (If corporate)</label>
              <input
                value={form.lessee.company_name || ''}
                onChange={(e) => setForm({ ...form, lessee: { ...form.lessee, company_name: e.target.value } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                NIC / Passport Number <RequiredMark />
              </label>
              <input
                id="wizard-lessee-identifier"
                value={form.lessee.identifier_no}
                onChange={(e) => {
                  setForm({ ...form, lessee: { ...form.lessee, identifier_no: e.target.value } })
                  if (fieldErrors.lessee_identifier) setFieldErrors((p) => ({ ...p, lessee_identifier: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono',
                  Boolean(fieldErrors.lessee_identifier)
                )}
              />
              <FieldErrorMessage message={fieldErrors.lessee_identifier} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Mobile Phone <RequiredMark />
              </label>
              <input
                id="wizard-lessee-mobile"
                value={form.lessee.mobile}
                onChange={(e) => {
                  setForm({ ...form, lessee: { ...form.lessee, mobile: e.target.value } })
                  if (fieldErrors.lessee_mobile) setFieldErrors((p) => ({ ...p, lessee_mobile: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white',
                  Boolean(fieldErrors.lessee_mobile)
                )}
              />
              <FieldErrorMessage message={fieldErrors.lessee_mobile} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Driving License (D/L) Number</label>
              <input
                value={form.lessee.driving_license_number || ''}
                onChange={(e) => setForm({ ...form, lessee: { ...form.lessee, driving_license_number: e.target.value } })}
                placeholder="e.g. B2481920"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Fixed Line / Relative Phone</label>
              <input
                value={form.lessee.fixed_line || ''}
                onChange={(e) => setForm({ ...form, lessee: { ...form.lessee, fixed_line: e.target.value } })}
                placeholder="e.g. +94 11 285 4321"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">E-mail Address</label>
              <input
                type="email"
                value={form.lessee.email || ''}
                onChange={(e) => setForm({ ...form, lessee: { ...form.lessee, email: e.target.value } })}
                placeholder="customer@example.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Registered Postal Address <RequiredMark />
              </label>
              <input
                id="wizard-lessee-address"
                value={form.lessee.address}
                onChange={(e) => {
                  setForm({ ...form, lessee: { ...form.lessee, address: e.target.value } })
                  if (fieldErrors.lessee_address) setFieldErrors((p) => ({ ...p, lessee_address: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white',
                  Boolean(fieldErrors.lessee_address)
                )}
              />
              <FieldErrorMessage message={fieldErrors.lessee_address} />
            </div>
            <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200 text-xs">
                  Saved Customer E-Signature
                </span>
                {form.lessee.saved_signature_url ? (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={Boolean(form.lessee.include_signature)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          lessee: { ...form.lessee, include_signature: e.target.checked },
                        })
                      }
                      className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                    />
                    <span>Include saved Customer E-Signature</span>
                  </label>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    No saved E-signature on customer profile — line will stay blank for manual signing.
                  </span>
                )}
              </div>
              {form.lessee.saved_signature_url && form.lessee.include_signature && (
                <div className="w-40 h-12 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={form.lessee.saved_signature_url}
                    alt="Customer E-Signature"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION C: VEHICLE INFORMATION */}
      {activeSection === 'C' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">C. Vehicle Information</h2>
              {vehicles.length > 0 && (
                <VehicleAvailabilityBar
                  availableCount={availableCount}
                  unavailableCount={unavailableCount}
                  dateRangeLabel={dateRangeLabel}
                  showUnavailable={showUnavailableVehicles}
                  onToggleShowUnavailable={setShowUnavailableVehicles}
                  isRefreshing={isAvailabilityRefreshing}
                />
              )}
            </div>
            <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded">AUTO-FILLED</span>
          </div>

          {vehicles.length > 0 && (
            <div className="space-y-2 text-xs">
              {vehicleConflictReason && <VehicleConflictBanner reason={vehicleConflictReason} />}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-700/70">
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Search / Assign Fleet Vehicle
                </label>
                <SearchableVehicleCombobox
                  vehicles={vehicles}
                  value={form.vehicle_id || ''}
                  onChange={handleAgreementVehiclePick}
                  availabilityMap={availabilityMap}
                  showUnavailable={showUnavailableVehicles}
                  hasConflict={Boolean(vehicleConflictReason)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Vehicle Name / Make & Model</label>
              <input
                value={form.vehicle.make_model}
                onChange={(e) => setForm({ ...form, vehicle: { ...form.vehicle, make_model: e.target.value } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Registration Number <RequiredMark />
              </label>
              <input
                id="wizard-vehicle-reg"
                value={form.vehicle.registration_number}
                onChange={(e) => {
                  setForm({ ...form, vehicle: { ...form.vehicle, registration_number: e.target.value } })
                  if (fieldErrors.vehicle_reg) setFieldErrors((p) => ({ ...p, vehicle_reg: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 font-mono font-bold text-amber-500',
                  Boolean(fieldErrors.vehicle_reg)
                )}
              />
              <FieldErrorMessage message={fieldErrors.vehicle_reg} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Pickup Odometer (KM)</label>
              <input
                type="number"
                value={form.vehicle.pickup_odometer || 0}
                onChange={(e) => setForm({ ...form, vehicle: { ...form.vehicle, pickup_odometer: Number(e.target.value) } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Color</label>
              <input
                value={form.vehicle.color || ''}
                onChange={(e) => setForm({ ...form, vehicle: { ...form.vehicle, color: e.target.value } })}
                placeholder="e.g. Pearl White"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Fuel Type</label>
              <input
                list="wizard-fuel-types"
                value={form.vehicle.fuel_type || ''}
                onChange={(e) => setForm({ ...form, vehicle: { ...form.vehicle, fuel_type: e.target.value } })}
                placeholder="Petrol / Diesel / Hybrid"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <datalist id="wizard-fuel-types">
                <option value="Petrol" />
                <option value="Diesel" />
                <option value="Hybrid" />
                <option value="Electric" />
              </datalist>
            </div>
          </div>
        </div>
      )}

      {/* SECTION D & E: RENTAL & FINANCIAL INFORMATION */}
      {(activeSection === 'D' || activeSection === 'E') && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">D & E. Rental & Financial Information</h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-2.5 py-0.5 rounded-full">
                {formatDurationBreakdownBadge(rentalDuration)}
              </span>
              <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded">AUTO-FILLED</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-700/70">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Rental Start Date & Time <RequiredMark />
              </label>
              <input
                id="wizard-rental-start"
                type="datetime-local"
                value={(form.rental_start_at || '').slice(0, 16)}
                onChange={(e) => {
                  handleRentalScheduleChange('rental_start_at', e.target.value)
                  if (fieldErrors.rental_start_at) setFieldErrors((p) => ({ ...p, rental_start_at: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold',
                  Boolean(fieldErrors.rental_start_at)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_start_at} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Rental Return Date & Time <RequiredMark />
              </label>
              <input
                id="wizard-rental-end"
                type="datetime-local"
                value={(form.rental_end_at || '').slice(0, 16)}
                onChange={(e) => {
                  handleRentalScheduleChange('rental_end_at', e.target.value)
                  if (fieldErrors.rental_end_at) setFieldErrors((p) => ({ ...p, rental_end_at: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold',
                  Boolean(fieldErrors.rental_end_at)
                )}
              />
              <FieldErrorMessage message={fieldErrors.rental_end_at} />
            </div>
            <div className="flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Contract Rental Value (Auto)</span>
              <span className="text-sm font-black text-amber-600 dark:text-amber-400 font-mono">
                LKR{' '}
                {(
                  form.rental.monthly_rental_rate && form.rental.monthly_rental_rate > 0 && rentalDuration.totalDays >= 30
                    ? Math.round(form.rental.monthly_rental_rate * rentalDuration.monthsExact)
                    : Math.round(Number(form.rental.daily_rental_rate || 0) * rentalDuration.totalDays)
                ).toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-500">
                {rentalDuration.totalDays} Days • {rentalDuration.totalHours} Hrs • {rentalDuration.monthsExact} Mo (30d/mo)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Daily Rental Tariff (LKR) <RequiredMark />
              </label>
              <input
                id="wizard-daily-rate"
                type="number"
                value={form.rental.daily_rental_rate}
                onChange={(e) => {
                  setForm({ ...form, rental: { ...form.rental, daily_rental_rate: Number(e.target.value) } })
                  if (fieldErrors.daily_rental_rate) setFieldErrors((p) => ({ ...p, daily_rental_rate: '' }))
                }}
                className={getFieldValidationClass(
                  'w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold',
                  Boolean(fieldErrors.daily_rental_rate)
                )}
              />
              <FieldErrorMessage message={fieldErrors.daily_rental_rate} />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Security Deposit (LKR) *</label>
              <input
                type="number"
                value={form.rental.security_deposit}
                onChange={(e) => setForm({ ...form, rental: { ...form.rental, security_deposit: Number(e.target.value) } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-emerald-600"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Monthly KM Quota</label>
              <input
                type="number"
                min={0}
                value={form.rental.monthly_km_quota ?? 3000}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rental: { ...form.rental, monthly_km_quota: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Pre-filled from vehicle • Agreement-only override</span>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Allowed KM / Day</label>
              <input
                type="number"
                min={0}
                value={form.rental.allowed_km_per_day ?? 100}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  setForm({
                    ...form,
                    rental: { ...form.rental, allowed_km_per_day: val },
                    variables: { ...form.variables, allowed_km_per_day: val },
                  })
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Daily allowance for this rental</span>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Extra KM Charge (LKR/KM)</label>
              <input
                type="number"
                min={0}
                value={form.rental.extra_km_rate ?? 75}
                onChange={(e) => setForm({ ...form, rental: { ...form.rental, extra_km_rate: Number(e.target.value) } })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">Does not alter master vehicle record</span>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Monthly Rental (LKR)</label>
              <input
                type="number"
                min={0}
                value={form.rental.monthly_rental_rate ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rental: {
                      ...form.rental,
                      monthly_rental_rate: e.target.value === '' ? undefined : Number(e.target.value),
                    },
                  })
                }
                placeholder="e.g. 350000"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Payment Due Date</label>
              <input
                value={form.rental.payment_due_date || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rental: { ...form.rental, payment_due_date: e.target.value },
                  })
                }
                placeholder="e.g. 25th of every month"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Advance Paid (LKR)</label>
              <input
                type="number"
                min={0}
                value={form.rental.advance_paid ?? 0}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rental: { ...form.rental, advance_paid: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION F: PERMITTED / ADDITIONAL DRIVERS */}
      {activeSection === 'F' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                F. Permitted / Additional Drivers (Special Note)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Addition to vehicle user, only following drivers will be permitted to drive the vehicle.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold bg-blue-500/10 text-blue-600 px-2.5 py-0.5 rounded">
                SPECIAL NOTE
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    nominated_drivers: [
                      ...(form.nominated_drivers || []),
                      { name: '', license_number: '' },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                Add Driver
              </button>
            </div>
          </div>

          {!form.nominated_drivers || form.nominated_drivers.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 text-xs text-slate-500 dark:text-slate-400 text-center">
              No additional drivers added (<strong className="text-slate-700 dark:text-slate-200">None (Lessee Only)</strong>). Click{' '}
              <strong className="text-amber-600">+ Add Driver</strong> above if additional drivers should be permitted.
            </div>
          ) : (
            <div className="space-y-3">
              {form.nominated_drivers.map((d, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/30 grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs items-end"
                >
                  <div className="sm:col-span-6">
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Driver Name
                    </label>
                    <input
                      value={d.name}
                      onChange={(e) => {
                        const list = [...form.nominated_drivers]
                        list[idx] = { ...list[idx], name: e.target.value }
                        setForm({ ...form, nominated_drivers: list })
                      }}
                      placeholder="e.g. Sandun Janaka Dissanayaka"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Driving license Number
                    </label>
                    <input
                      value={d.license_number}
                      onChange={(e) => {
                        const list = [...form.nominated_drivers]
                        list[idx] = { ...list[idx], license_number: e.target.value }
                        setForm({ ...form, nominated_drivers: list })
                      }}
                      placeholder="e.g. B1237740"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const list = form.nominated_drivers.filter((_, i) => i !== idx)
                        setForm({ ...form, nominated_drivers: list })
                      }}
                      title="Remove driver"
                      className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION G: PICKUP & DELIVERY DETAILS */}
      {activeSection === 'G' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">G. Pickup & Delivery Schedule</h2>
            <span className="text-[10px] font-bold bg-blue-500/10 text-blue-600 px-2.5 py-0.5 rounded">SCHEDULE</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Deliver Fee (LKR)</label>
              <input
                type="number"
                min={0}
                value={form.rental.delivery_fee ?? 0}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rental: { ...form.rental, delivery_fee: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Delivery Location (To)</label>
              <input
                value={form.pickup_delivery.delivery_fee_to || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pickup_delivery: { ...form.pickup_delivery, delivery_fee_to: e.target.value },
                  })
                }
                placeholder="e.g. No. 45, Galle Road, Colombo 03"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Pick Up Fee (LKR)</label>
              <input
                type="number"
                min={0}
                value={form.rental.pickup_fee ?? 0}
                onChange={(e) => {
                  const prevFee = Number(form.rental.pickup_fee ?? 0)
                  const nextFee = Number(e.target.value)
                  const nextChecked =
                    nextFee > 0
                      ? prevFee <= 0
                        ? true
                        : form.pickup_delivery.pickup_within_business_hours !== false
                      : false
                  setForm({
                    ...form,
                    rental: { ...form.rental, pickup_fee: nextFee },
                    pickup_delivery: {
                      ...form.pickup_delivery,
                      pickup_within_business_hours: nextChecked,
                      pickup_fee_from: `${nextChecked ? '☑' : '☐'} From (8.am to 6.P.M)`,
                    },
                  })
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Pickup Time Window</label>
              <label
                className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ${
                  Number(form.rental.pickup_fee ?? 0) > 0
                    ? 'cursor-pointer'
                    : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={Number(form.rental.pickup_fee ?? 0) <= 0}
                  checked={
                    Number(form.rental.pickup_fee ?? 0) > 0 &&
                    form.pickup_delivery.pickup_within_business_hours !== false
                  }
                  onChange={(e) => {
                    const checked =
                      Number(form.rental.pickup_fee ?? 0) > 0 && e.target.checked
                    setForm({
                      ...form,
                      pickup_delivery: {
                        ...form.pickup_delivery,
                        pickup_within_business_hours: checked,
                        pickup_fee_from: `${checked ? '☑' : '☐'} From (8.am to 6.P.M)`,
                      },
                    })
                  }}
                  className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                />
                <span className="font-bold text-slate-800 dark:text-slate-100">From (8.am to 6.P.M)</span>
              </label>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Standard Pickup Point</label>
              <input
                value={form.pickup_delivery.pickup_location || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pickup_delivery: { ...form.pickup_delivery, pickup_location: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Return / Drop-off Point</label>
              <input
                value={form.pickup_delivery.dropoff_location || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    pickup_delivery: { ...form.pickup_delivery, dropoff_location: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION H: SPECIAL NOTES & INVENTORY REMARKS */}
      {activeSection === 'H' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">H. Inventory Remarks & Special Conditions</h2>
            <span className="text-[10px] font-bold bg-blue-500/10 text-blue-600 px-2.5 py-0.5 rounded">SCHEDULE</span>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Inventory Remarks (Schedule Row)</label>
              <input
                value={form.inventory_remarks || ''}
                onChange={(e) => setForm({ ...form, inventory_remarks: e.target.value })}
                placeholder="Refer delivery and return note"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Special Conditions & Notes</label>
              <textarea
                rows={4}
                value={form.special_notes || ''}
                onChange={(e) => setForm({ ...form, special_notes: e.target.value })}
                placeholder="Additional clauses, restrictions, or customer-specific conditions..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION I: EXECUTION & SIGNATORIES */}
      {activeSection === 'I' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              I. Execution &amp; Signatures (The Lessor &amp; The Lessee 01 / 02)
            </h2>
            <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded">
              AUTO-FILLED FROM LOGGED-IN OFFICER
            </span>
          </div>

          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-800 dark:text-slate-100">
                  Signing / Execution Location (Printed on Closing Attestation Line)
                </label>
                {form.signing_location !== DEFAULT_LESSOR_BRANCH_ADDRESS && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, signing_location: DEFAULT_LESSOR_BRANCH_ADDRESS })
                    }
                    className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    Reset to Default Kohuwala Office
                  </button>
                )}
              </div>
              <input
                value={form.signing_location ?? DEFAULT_LESSOR_BRANCH_ADDRESS}
                onChange={(e) => setForm({ ...form, signing_location: e.target.value })}
                placeholder={DEFAULT_LESSOR_BRANCH_ADDRESS}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
              />
              <p className="text-[10.5px] text-slate-500">
                Auto-fills with the Kohuwala Head Office address. Edit if signed at a different branch, hotel, or airport (updates <code>{'{{signing_location}}'}</code> cleanly).
              </p>
            </div>

            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              1. The Lessor / on behalf of the Lessor
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">NIC Number</label>
                <input
                  value={form.lessor_representative.nic || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      lessor_representative: { ...form.lessor_representative, nic: e.target.value },
                    })
                  }
                  placeholder="e.g. 881843935V"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Designation</label>
                <input
                  value={form.lessor_representative.position}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      lessor_representative: { ...form.lessor_representative, position: e.target.value },
                    })
                  }
                  placeholder="e.g. Technical Officer"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Authorized Officer Name</label>
                <input
                  value={form.lessor_representative.name}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      lessor_representative: { ...form.lessor_representative, name: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Address (Defaults to Company Branch Address if blank)
                </label>
                <input
                  value={form.lessor_representative.address || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      lessor_representative: { ...form.lessor_representative, address: e.target.value },
                    })
                  }
                  placeholder={DEFAULT_LESSOR_BRANCH_ADDRESS}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3">
                <div className="w-36 h-12 rounded-lg bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-1 overflow-hidden">
                  {form.lessor_representative.signature_url && form.lessor_representative.include_signature !== false ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.lessor_representative.signature_url}
                      alt="Lessor officer signature"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 text-center leading-tight px-1">
                      {form.lessor_representative.signature_url ? 'Hidden (Wet-Ink Line)' : 'No profile signature'}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 max-w-xs">
                  Auto-loaded from the logged-in officer’s profile. Manage permanent details under <strong>My Profile</strong>.
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.lessor_representative.include_signature !== false}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      lessor_representative: {
                        ...form.lessor_representative,
                        include_signature: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                />
                <span>Include Lessor Digital Signature</span>
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                2. The Lessee — 01 &amp; The Lessee — 02 (Optional Remote Signatures)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Both slots default to blank dotted lines for physical wet-ink pen signing unless you optionally upload digital signatures.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <SignatureUploadField
                  compact
                  label="The Lessee — 01 Signature (Optional)"
                  helperText="Upload remote lessee signature or leave blank for pen signing."
                  value={
                    form.lessee.lessee_1_signature_url ||
                    (form.lessee.include_signature ? form.lessee.saved_signature_url : null) ||
                    null
                  }
                  onChange={(url) =>
                    setForm({
                      ...form,
                      lessee: {
                        ...form.lessee,
                        lessee_1_signature_url: url,
                        include_signature: Boolean(url),
                      },
                    })
                  }
                  entityFolder="customers"
                  entityId={`lessee1-${form.customer_id}`}
                />
                {form.lessee.saved_signature_url &&
                  !form.lessee.lessee_1_signature_url &&
                  !form.lessee.include_signature && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          lessee: {
                            ...form.lessee,
                            lessee_1_signature_url: form.lessee.saved_signature_url || null,
                            include_signature: true,
                          },
                        })
                      }
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      + Use Customer Profile Saved E-Signature
                    </button>
                  )}
              </div>

              <div>
                <SignatureUploadField
                  compact
                  label="The Lessee — 02 Signature (Optional)"
                  helperText="Optional joint / second lessee signature or leave blank for pen signing."
                  value={form.lessee.lessee_2_signature_url || null}
                  onChange={(url) =>
                    setForm({
                      ...form,
                      lessee: {
                        ...form.lessee,
                        lessee_2_signature_url: url,
                      },
                    })
                  }
                  entityFolder="customers"
                  entityId={`lessee2-${form.customer_id}`}
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              3. Witnesses (In the Presence of:)
            </h3>
            <WitnessesEditorPanel
              witnesses={form.witnesses}
              onChange={(nextWitnesses) => setForm({ ...form, witnesses: nextWitnesses })}
              customerId={form.customer_id}
              collapsible
              defaultOpen={false}
            />
          </div>
        </div>
      )}

      {/* SECTION J: WITNESSES */}
      {activeSection === 'J' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              J. Witnesses (In the Presence of: Witness 1 &amp; Witness 2)
            </h2>
            <span className="text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 px-2.5 py-0.5 rounded">
              OPTIONAL — BLANK PRINTS DOTTED LINES
            </span>
          </div>

          <WitnessesEditorPanel
            witnesses={form.witnesses}
            onChange={(nextWitnesses) => setForm({ ...form, witnesses: nextWitnesses })}
            customerId={form.customer_id}
            collapsible={false}
          />
        </div>
      )}

      {/* SECTION K: REVIEW & GENERATE */}
      {activeSection === 'K' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">K. Review & Final Token Validation</h2>
            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded ${validation.isValid ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
              {validation.isValid ? 'VALIDATED — READY TO LOCK' : 'UNRESOLVED REQUIRED TOKENS'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Lessor Officer Signature</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {form.lessor_representative.include_signature !== false && form.lessor_representative.signature_url
                  ? 'Digital Signature Included'
                  : 'Wet-Ink Signing Line'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">The Lessee — 01</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {form.lessee.lessee_1_signature_url || (form.lessee.include_signature && form.lessee.saved_signature_url)
                  ? 'Digital Signature Uploaded'
                  : 'Wet-Ink Signing Line'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">The Lessee — 02</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {form.lessee.lessee_2_signature_url ? 'Digital Signature Uploaded' : 'Wet-Ink Signing Line'}
              </span>
            </div>
          </div>

          {!validation.isValid && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-600 dark:text-rose-400 text-xs space-y-1">
              <span className="font-bold block">The following required tokens are missing:</span>
              <ul className="list-disc list-inside font-mono text-[11px]">
                {validation.missingTokens.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-700 dark:text-amber-300 text-xs leading-relaxed space-y-1">
            <span className="font-bold block">Legal Wording Lock Protection:</span>
            <span>Generating this agreement will lock all 18 official legal clauses, schedule snapshots, and token values into an unalterable snapshot (`{USER_AGREEMENT_VERSION}`).</span>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={handlePreviewAgreementPdf}
              disabled={saving}
              className="px-5 py-2.5 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs hover:bg-amber-500/20 flex items-center gap-2 cursor-pointer"
            >
              <FileText size={15} />
              <span>Preview Agreement PDF</span>
            </button>
            <button
              onClick={handleGenerate}
              disabled={saving || !validation.isValid}
              className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-2"
            >
              <Lock size={15} />
              <span>{saving ? 'Generating...' : 'Generate User Agreement PDF'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Wizard Step Prev / Next Bar */}
      <div className="flex items-center justify-between bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-5 py-3.5 shadow-xs">
        <button
          type="button"
          onClick={() => {
            const idx = SECTION_ORDER.indexOf(activeSection as (typeof SECTION_ORDER)[number])
            if (idx > 0) handleNavigateSection(SECTION_ORDER[idx - 1])
          }}
          disabled={activeSection === SECTION_ORDER[0]}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Previous Step</span>
        </button>

        <span className="text-[11px] font-bold text-slate-500">
          Step {SECTION_ORDER.indexOf(activeSection as (typeof SECTION_ORDER)[number]) + 1} of {SECTION_ORDER.length}
        </span>

        {activeSection !== 'K' ? (
          <button
            type="button"
            onClick={() => {
              const idx = SECTION_ORDER.indexOf(activeSection as (typeof SECTION_ORDER)[number])
              if (idx < SECTION_ORDER.length - 1) handleNavigateSection(SECTION_ORDER[idx + 1])
            }}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <span>Next Step</span>
            <ArrowRight size={14} />
          </button>
        ) : (
          <span className="text-[11px] font-bold text-emerald-600">Final Review</span>
        )}
      </div>

      <QuickCustomerModal
        isOpen={isCustomerModalOpen}
        onClose={() => setIsCustomerModalOpen(false)}
        onCustomerCreated={(newCust) => {
          setCustomersList((prev) => [newCust, ...prev])
          handleLesseeCustomerPick(newCust.id, newCust)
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
        saveNowLabel="Save & Lock Agreement"
        isSaving={saving}
        onSaveNow={
          validation.isValid
            ? () => {
                pdfPreview.closePreview()
                void handleGenerate()
              }
            : undefined
        }
      />
    </div>
  )
}
