'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { ClipboardCheck, X, PlusCircle, Info, Camera, Trash2, AlertTriangle } from 'lucide-react'
import {
  ChecklistStatus,
  INSPECTION_CHECKLIST_ITEMS,
  InspectionPhotoItem,
  createDefaultChecklist,
} from './inspection-checklist'
import type {
  OnboardingInspectionInput,
  VehicleInspectionPayload,
} from '@/app/(dashboard)/dashboard/maintenance/maintenance-actions'
import {
  createInitialBatchProgress,
  updateBatchItemProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import { UserDeductionItemsEditor } from '@/components/bookings/user-deduction-items-editor'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'
import {
  SearchableBookingCombobox,
  type SearchableBookingOption,
} from '@/components/shared/searchable-booking-combobox'
import {
  SearchableAgreementCombobox,
  type SearchableAgreementOption,
} from '@/components/shared/searchable-agreement-combobox'
import type { UserDamageDeductionItem } from '@/lib/bookings/return-settlement-utils'

export interface ModalVehicleOption {
  id: string
  vehicle_name: string
  registration_number: string
  vehicle_code?: string | null
  brand?: string | null
  make?: string | null
  model?: string | null
  fuel_type?: string | null
  transmission?: string | null
  status?: string | null
}

export interface ModalCategoryOption {
  id: string
  name: string
}

export type ModalBookingOption = SearchableBookingOption

export type ModalAgreementOption = SearchableAgreementOption

export interface ModalInitialInspection {
  id: string
  inspection_number?: string
  vehicle_id?: string
  booking_id?: string | null
  agreement_id?: string | null
  inspection_type?: string
  odometer_reading?: number | null
  fuel_level_percent?: number | null
  overall_condition?: string
  checklist_data?: Record<string, string> | null
  damage_notes?: string | null
  user_deductions_json?: UserDamageDeductionItem[] | null
  photo_urls?: InspectionPhotoItem[] | null
  general_notes?: string | null
}

export type InspectionModalSubmitPayload =
  | ({ mode: 'existing' } & VehicleInspectionPayload)
  | ({ mode: 'edit'; id: string } & VehicleInspectionPayload)
  | ({ mode: 'onboarding' } & OnboardingInspectionInput)

interface NewInspectionModalProps {
  isOpen: boolean
  vehicles: ModalVehicleOption[]
  categories?: ModalCategoryOption[]
  bookings?: ModalBookingOption[]
  agreements?: ModalAgreementOption[]
  initialVehicleId?: string
  initialInspection?: ModalInitialInspection | null
  onClose: () => void
  onSubmit: (inspectionData: InspectionModalSubmitPayload) => Promise<void>
}

function NewInspectionModalInner({
  vehicles,
  categories = [],
  bookings = [],
  agreements = [],
  initialVehicleId,
  initialInspection,
  onClose,
  onSubmit,
}: NewInspectionModalProps) {
  const isEditing = Boolean(initialInspection?.id)
  const [mode, setMode] = useState<'existing' | 'onboarding'>(
    vehicles.length === 0 && !initialInspection ? 'onboarding' : 'existing'
  )
  const [loading, setLoading] = useState(false)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [photoUploadProgress, setPhotoUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const photoAbortRef = useRef<AbortController | null>(null)

  // Existing / edit mode state
  const [vehicleId, setVehicleId] = useState(
    initialInspection?.vehicle_id || initialVehicleId || vehicles[0]?.id || ''
  )
  const [bookingId, setBookingId] = useState(initialInspection?.booking_id || '')
  const [agreementId, setAgreementId] = useState(initialInspection?.agreement_id || '')

  // Onboarding mode state
  const [regNumber, setRegNumber] = useState('')
  const [vehicleName, setVehicleName] = useState('')
  const [manufactureYear, setManufactureYear] = useState(new Date().getFullYear().toString())
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '')
  const [transmission, setTransmission] = useState<'automatic' | 'manual'>('automatic')
  const [fuelType, setFuelType] = useState<'petrol' | 'diesel' | 'hybrid' | 'electric' | 'plug_in_hybrid'>('petrol')
  const [ownerContactName, setOwnerContactName] = useState('')
  const [ownerContactPhone, setOwnerContactPhone] = useState('')
  const [agreedPayoutRate, setAgreedPayoutRate] = useState('')
  const [insuranceExpiry, setInsuranceExpiry] = useState('')
  const [revenueLicenseExpiry, setRevenueLicenseExpiry] = useState('')

  // Shared inspection state
  const [inspectionType, setInspectionType] = useState(initialInspection?.inspection_type || 'general')
  const [odometerReading, setOdometerReading] = useState(
    initialInspection?.odometer_reading !== null && initialInspection?.odometer_reading !== undefined
      ? String(initialInspection.odometer_reading)
      : ''
  )
  const [fuelLevelPercent, setFuelLevelPercent] = useState(
    initialInspection?.fuel_level_percent !== null && initialInspection?.fuel_level_percent !== undefined
      ? String(initialInspection.fuel_level_percent)
      : '100'
  )
  const [overallCondition, setOverallCondition] = useState(initialInspection?.overall_condition || 'pass')
  const [checklistData, setChecklistData] = useState<Record<string, ChecklistStatus>>(() => ({
    ...createDefaultChecklist(),
    ...(initialInspection?.checklist_data && typeof initialInspection.checklist_data === 'object'
      ? (initialInspection.checklist_data as Record<string, ChecklistStatus>)
      : {}),
  }))
  const [damageNotes, setDamageNotes] = useState(initialInspection?.damage_notes || '')
  const [userDeductions, setUserDeductions] = useState<UserDamageDeductionItem[]>(
    Array.isArray(initialInspection?.user_deductions_json)
      ? initialInspection.user_deductions_json
      : []
  )
  const [generalNotes, setGeneralNotes] = useState(initialInspection?.general_notes || '')
  const [photos, setPhotos] = useState<InspectionPhotoItem[]>(
    Array.isArray(initialInspection?.photo_urls) ? initialInspection.photo_urls : []
  )

  const handleAgreementSelect = (newAgreementId: string) => {
    setAgreementId(newAgreementId)
    if (newAgreementId) {
      const matched = agreements.find((a) => a.id === newAgreementId)
      if (matched?.booking_id) {
        setBookingId(matched.booking_id)
      }
    }
  }

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const fileList = Array.from(files)
    const targetId = mode === 'onboarding' ? 'onboarding' : vehicleId || 'general'
    const batchItems = fileList.map((file, idx) => ({ id: `insp-${idx}-${file.name}`, file }))
    let batchState = createInitialBatchProgress(batchItems, 'Inspections pCloud')
    const controller = new AbortController()
    photoAbortRef.current = controller

    setUploadingPhotos(true)
    setPhotoUploadProgress(batchState)

    try {
      const uploaded: InspectionPhotoItem[] = []
      for (let i = 0; i < fileList.length; i += 1) {
        if (controller.signal.aborted) break
        const file = fileList[i]
        const itemId = batchItems[i].id

        batchState = updateBatchItemProgress(
          batchState,
          itemId,
          { phase: 'uploading', percent: 0, loadedBytes: 0 },
          { currentFileIndex: i + 1 }
        )
        setPhotoUploadProgress(batchState)

        const fd = new FormData()
        fd.append('file', file)
        fd.append('vehicleId', targetId)

        const res = await uploadFormDataWithProgress<{ url?: string; name?: string }>(
          '/api/inspections/upload',
          fd,
          {
            method: 'POST',
            signal: controller.signal,
            hasCloudSync: true,
            onProgress: (evt) => {
              batchState = updateBatchItemProgress(
                batchState,
                itemId,
                {
                  loadedBytes: evt.loadedBytes,
                  totalBytes: evt.totalBytes,
                  percent: evt.percent,
                  phase: evt.phase,
                },
                { currentFileIndex: i + 1 }
              )
              setPhotoUploadProgress(batchState)
            },
          }
        )

        if (!res.ok || !res.data?.url) {
          const errMsg = res.error || `Failed to upload ${file.name}`
          batchState = updateBatchItemProgress(
            batchState,
            itemId,
            { phase: 'error', error: errMsg },
            { currentFileIndex: i + 1 }
          )
          setPhotoUploadProgress(batchState)
          throw new Error(errMsg)
        }

        batchState = updateBatchItemProgress(
          batchState,
          itemId,
          { phase: 'done', percent: 100, loadedBytes: Math.max(file.size, 1) },
          { currentFileIndex: i + 1 }
        )
        setPhotoUploadProgress(batchState)
        uploaded.push({ url: res.data.url, name: res.data.name || file.name })
      }

      if (uploaded.length > 0) {
        setPhotos((prev) => [...prev, ...uploaded])
      }
      setPhotoUploadProgress(null)
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        alert(err instanceof Error ? err.message : 'Photo upload failed.')
      }
    } finally {
      photoAbortRef.current = null
      setUploadingPhotos(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (isEditing && initialInspection?.id) {
        await onSubmit({
          mode: 'edit',
          id: initialInspection.id,
          vehicle_id: vehicleId || initialInspection.vehicle_id || '',
          booking_id: bookingId || null,
          agreement_id: agreementId || null,
          inspection_type: inspectionType,
          odometer_reading: odometerReading ? Number(odometerReading) : null,
          fuel_level_percent: Number(fuelLevelPercent),
          overall_condition: overallCondition,
          checklist_data: checklistData,
          damage_notes: damageNotes.trim() || null,
          user_deductions_json: userDeductions,
          photo_urls: photos,
          general_notes: generalNotes.trim() || null,
        })
      } else if (mode === 'onboarding') {
        if (!regNumber || !vehicleName) {
          alert('Please enter Registration Number and Vehicle Name for onboarding.')
          setLoading(false)
          return
        }
        await onSubmit({
          mode: 'onboarding',
          registration_number: regNumber,
          vehicle_name: vehicleName,
          brand: vehicleName.split(' ')[0],
          model: vehicleName.split(' ').slice(1).join(' '),
          manufacture_year: Number(manufactureYear) || new Date().getFullYear(),
          category_id: categoryId || categories[0]?.id || '',
          transmission,
          fuel_type: fuelType,
          owner_contact_name: ownerContactName || undefined,
          owner_contact_phone: ownerContactPhone || undefined,
          agreed_payout_rate: agreedPayoutRate ? Number(agreedPayoutRate) : undefined,
          insurance_expiry: insuranceExpiry || undefined,
          revenue_license_expiry: revenueLicenseExpiry || undefined,
          inspection_type: inspectionType || 'pre_onboarding',
          odometer_reading: odometerReading ? Number(odometerReading) : 0,
          fuel_level_percent: Number(fuelLevelPercent),
          overall_condition: overallCondition as OnboardingInspectionInput['overall_condition'],
          checklist_data: checklistData,
          damage_notes: damageNotes.trim() || undefined,
          photo_urls: photos,
          general_notes: generalNotes.trim() || undefined,
        })
      } else {
        const selectedId = vehicleId || initialVehicleId || vehicles[0]?.id
        if (!selectedId) {
          alert('Please select a vehicle.')
          setLoading(false)
          return
        }
        await onSubmit({
          mode: 'existing',
          vehicle_id: selectedId,
          booking_id: bookingId || null,
          agreement_id: agreementId || null,
          inspection_type: inspectionType,
          odometer_reading: odometerReading ? Number(odometerReading) : undefined,
          fuel_level_percent: Number(fuelLevelPercent),
          overall_condition: overallCondition,
          checklist_data: checklistData,
          damage_notes: damageNotes.trim() || undefined,
          user_deductions_json: userDeductions,
          photo_urls: photos,
          general_notes: generalNotes.trim() || undefined,
        })
      }
      onClose()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to save inspection')
    } finally {
      setLoading(false)
    }
  }

  const issueCount = Object.values(checklistData).filter((v) => v === 'issue').length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl space-y-0 my-8 max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <ClipboardCheck size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {isEditing ? `Edit Inspection (${initialInspection?.inspection_number})` : 'Vehicle Inspection & Onboarding'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Record multi-point health checks, odometer, damage notes &amp; photos
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Mode Toggle Tabs */}
        {!isEditing && (
          <div className="px-6 pt-3 flex gap-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('existing')
                setInspectionType('general')
              }}
              className={`pb-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                mode === 'existing'
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                  : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              Existing Fleet Vehicle
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('onboarding')
                setInspectionType('pre_onboarding')
              }}
              className={`pb-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                mode === 'onboarding'
                  ? 'border-purple-500 text-purple-600 dark:text-purple-400'
                  : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              <PlusCircle size={14} className={mode === 'onboarding' ? 'text-purple-500' : 'text-slate-400'} />
              <span>New Vehicle Onboarding</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto">
          {mode === 'onboarding' && !isEditing ? (
            <div className="space-y-3 p-3.5 bg-purple-500/5 dark:bg-purple-500/10 border border-purple-500/20 rounded-xl">
              <div className="text-[11px] font-bold text-purple-700 dark:text-purple-300 uppercase tracking-wider mb-1">
                New Vehicle Details (Pre-Fleet Intake)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Plate / Reg Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                    placeholder="e.g. WP CAB-1234"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white uppercase font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Vehicle Name / Model <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={vehicleName}
                    onChange={(e) => setVehicleName(e.target.value)}
                    placeholder="e.g. Toyota Prius 1.8"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Category <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                    required
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Manufacture Year</label>
                  <input
                    type="number"
                    value={manufactureYear}
                    onChange={(e) => setManufactureYear(e.target.value)}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Transmission</label>
                  <select
                    value={transmission}
                    onChange={(e) => setTransmission(e.target.value as 'automatic' | 'manual')}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  >
                    <option value="automatic">Automatic</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Fuel Type</label>
                  <select
                    value={fuelType}
                    onChange={(e) =>
                      setFuelType(e.target.value as 'petrol' | 'diesel' | 'hybrid' | 'electric' | 'plug_in_hybrid')
                    }
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                  >
                    <option value="petrol">Petrol</option>
                    <option value="diesel">Diesel</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="electric">Electric</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-purple-200/40 dark:border-purple-800/40 space-y-2">
                <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
                  Owner / Supplier Contact &amp; Rate Negotiation
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Owner Contact Name</label>
                    <input
                      type="text"
                      value={ownerContactName}
                      onChange={(e) => setOwnerContactName(e.target.value)}
                      placeholder="e.g. Bandara (Owner)"
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Owner Phone / WhatsApp</label>
                    <input
                      type="tel"
                      value={ownerContactPhone}
                      onChange={(e) => setOwnerContactPhone(e.target.value)}
                      placeholder="e.g. +94 77 123 4567"
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Proposed Rate (LKR/Day)</label>
                    <input
                      type="number"
                      value={agreedPayoutRate}
                      onChange={(e) => setAgreedPayoutRate(e.target.value)}
                      placeholder="e.g. 12000"
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-purple-200/40 dark:border-purple-800/40 space-y-2">
                <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
                  Legal Compliance Expiry Dates (Optional / Initial Intake)
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Insurance Expiry Date</label>
                    <input
                      type="date"
                      value={insuranceExpiry}
                      onChange={(e) => setInsuranceExpiry(e.target.value)}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Revenue License Expiry Date</label>
                    <input
                      type="date"
                      value={revenueLicenseExpiry}
                      onChange={(e) => setRevenueLicenseExpiry(e.target.value)}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {vehicles.length === 0 ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between gap-3">
                  <span>No fleet vehicles found yet. Use New Vehicle Onboarding or add a vehicle first.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('onboarding')
                      setInspectionType('pre_onboarding')
                    }}
                    className="px-2.5 py-1 bg-purple-500 text-white rounded-lg font-bold shrink-0 cursor-pointer"
                  >
                    Switch to Onboarding
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Select Fleet Vehicle <span className="text-rose-500">*</span>
                  </label>
                  <SearchableVehicleCombobox
                    vehicles={vehicles}
                    value={vehicleId}
                    onChange={setVehicleId}
                    availableOnly={false}
                    required
                    placeholder="Search vehicle by Reg No, Model, or Code..."
                    triggerPlaceholder="-- Select Fleet Vehicle --"
                    emptyOptionLabel="-- Clear Vehicle Selection --"
                  />
                </div>
              )}

              {(bookings.length > 0 || agreements.length > 0) && (() => {
                const selectedVehObj = vehicles.find((v) => v.id === vehicleId) || null
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Link User Agreement (Optional)
                      </label>
                      <SearchableAgreementCombobox
                        agreements={agreements}
                        value={agreementId}
                        onChange={handleAgreementSelect}
                        vehicleId={vehicleId || undefined}
                        vehicleRegNo={selectedVehObj?.registration_number || undefined}
                        placeholder="Search AGR #, customer, plate, or date..."
                        triggerPlaceholder="-- Not Linked to Agreement --"
                        emptyOptionLabel="-- Not Linked to Agreement --"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Link Booking Reference (Optional)
                      </label>
                      <SearchableBookingCombobox
                        bookings={bookings}
                        value={bookingId}
                        onChange={setBookingId}
                        vehicleId={vehicleId || undefined}
                        vehicleRegNo={selectedVehObj?.registration_number || undefined}
                        placeholder="Search BK #, customer, phone, or plate..."
                        triggerPlaceholder="-- Not Linked to Booking --"
                        emptyOptionLabel="-- Not Linked to Booking --"
                      />
                    </div>
                  </div>
                )
              })()}
            </div>
          )}

          {/* Core Inspection Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Inspection Type <span className="text-rose-500">*</span>
              </label>
              <select
                value={inspectionType}
                onChange={(e) => setInspectionType(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="pre_onboarding">Pre-Fleet Onboarding Audit</option>
                <option value="general">General Inspection</option>
                <option value="pre_handover">Pre-Handover Check</option>
                <option value="return">Return Inspection</option>
                <option value="maintenance">Maintenance Inspection</option>
                <option value="damage">Damage Assessment</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Odometer (KM)</label>
              <input
                type="number"
                value={odometerReading}
                onChange={(e) => setOdometerReading(e.target.value)}
                placeholder="e.g. 68500"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Fuel Level %</label>
              <select
                value={fuelLevelPercent}
                onChange={(e) => setFuelLevelPercent(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="100">100% Full Tank</option>
                <option value="75">75% (3/4 Tank)</option>
                <option value="50">50% (Half Tank)</option>
                <option value="25">25% (1/4 Tank)</option>
                <option value="10">10% Low Fuel</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Overall Result <span className="text-rose-500">*</span>
              </label>
              <select
                value={overallCondition}
                onChange={(e) => setOverallCondition(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-bold"
              >
                <option value="pass">PASS — Ready</option>
                <option value="attention_required">Attention Required</option>
                <option value="damage_found">Damage Found (FAIL)</option>
                <option value="maintenance_required">Maintenance Required</option>
              </select>
            </div>
          </div>

          {(() => {
            const curVeh = vehicles.find((v) => v.id === (vehicleId || initialVehicleId))
            if (curVeh?.status === 'pending_inspection' || curVeh?.status === 'inspection_failed') {
              return (
                <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-[11px] text-purple-700 dark:text-purple-300 flex items-start gap-2 font-medium">
                  <Info size={15} className="shrink-0 mt-0.5 text-purple-500" />
                  <span>
                    This vehicle (<strong>{curVeh.registration_number || curVeh.vehicle_name}</strong>) is pending onboarding approval. A{' '}
                    <strong>PASS</strong> result will advance its status to <strong>Management Review</strong>.
                  </span>
                </div>
              )
            }
            return null
          })()}

          {/* Multi-Point Inspection Checklist */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Multi-Point Inspection Checklist
              </span>
              {issueCount > 0 ? (
                <span className="text-[10px] font-bold text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded-full">
                  {issueCount} Flagged Issue{issueCount > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  All Checked OK
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {INSPECTION_CHECKLIST_ITEMS.map((item) => {
                const status = checklistData[item.key] || 'ok'
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                  >
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {(['ok', 'issue', 'na'] as ChecklistStatus[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setChecklistData((prev) => ({ ...prev, [item.key]: opt }))}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                            status === opt
                              ? opt === 'ok'
                                ? 'bg-emerald-500 text-white'
                                : opt === 'issue'
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-500 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {opt === 'ok' ? 'OK' : opt === 'issue' ? 'Issue' : 'N/A'}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Damage Notes */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <AlertTriangle size={12} className="text-amber-500" />
              <span>Damage / Defect Notes (Optional)</span>
            </label>
            <input
              type="text"
              value={damageNotes}
              onChange={(e) => setDamageNotes(e.target.value)}
              placeholder="e.g. Minor scratch on rear bumper left corner, cracked fog lamp lens..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
            />
          </div>

          {mode === 'existing' && (inspectionType === 'return' || inspectionType === 'damage' || Boolean(bookingId)) && (
            <UserDeductionItemsEditor
              items={userDeductions}
              onChange={setUserDeductions}
              title="Customer Return Deductions / Damage Charges (Optional)"
            />
          )}

          {/* Photos Upload Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Camera size={13} className="text-amber-500" />
                <span>Condition Photos ({photos.length})</span>
              </label>
              <label className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer transition-colors">
                {uploadingPhotos ? 'Uploading...' : '+ Upload Photos'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPhotos}
                  onChange={(e) => {
                    handlePhotoUpload(e.target.files)
                    e.target.value = ''
                  }}
                  className="hidden"
                />
              </label>
            </div>
            {photoUploadProgress && (
              <UploadProgressPanel
                progress={photoUploadProgress}
                onCancel={() => photoAbortRef.current?.abort()}
                compact
              />
            )}

            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {photos.map((photo, idx) => (
                  <div
                    key={`${photo.url}-${idx}`}
                    className="relative group rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 aspect-video"
                  >
                    <Image
                      src={photo.url}
                      alt={photo.name || `Inspection photo ${idx + 1}`}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, pIdx) => pIdx !== idx))}
                      title="Remove photo"
                      className="absolute top-1 right-1 z-10 p-1 rounded-full bg-slate-950/75 text-white opacity-90 hover:bg-rose-600 cursor-pointer"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Inspector Notes / Observations</label>
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Record overall cleanliness, handover remarks, or technician notes..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
            />
          </div>

          {mode === 'onboarding' && !isEditing && (
            <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-[11px] text-purple-700 dark:text-purple-300 flex items-start gap-2 font-medium">
              <Info size={15} className="shrink-0 mt-0.5 text-purple-500" />
              <span>
                Vehicles will only become available in the active fleet once the inspection is marked as <strong>PASS</strong>.
              </span>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || uploadingPhotos}
              className={`px-5 py-2 text-slate-950 font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50 ${
                mode === 'onboarding' && !isEditing ? 'bg-purple-400 hover:bg-purple-300' : 'bg-amber-400 hover:bg-amber-300'
              }`}
            >
              {loading
                ? 'Saving...'
                : isEditing
                ? 'Save Inspection Changes'
                : mode === 'onboarding'
                ? 'Onboard & Record Audit'
                : 'Complete Inspection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function NewInspectionModal(props: NewInspectionModalProps) {
  if (!props.isOpen) return null
  const modalKey = `${props.initialInspection?.id || 'new'}-${props.initialVehicleId || 'none'}`
  return <NewInspectionModalInner key={modalKey} {...props} />
}
