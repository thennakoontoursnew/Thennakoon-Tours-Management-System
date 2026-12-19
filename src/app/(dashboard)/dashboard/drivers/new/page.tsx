'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Save, AlertCircle } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { InlineMultiDocumentUploader } from '@/components/documents/inline-multi-document-uploader'
import {
  reportBatchDocumentUploadToast,
  revokeQueuedDocumentPreviews,
  uploadQueuedEntityDocuments,
  type QueuedEntityDocument,
} from '@/lib/documents/inline-upload-client'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import type { BatchUploadProgressState } from '@/lib/api/upload-with-progress'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { toast } from '@/components/ui/app-toast'

export default function NewDriverPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [queuedDocs, setQueuedDocs] = useState<QueuedEntityDocument[]>([])
  const [docUploadProgress, setDocUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const [formData, setFormData] = useState({
    full_name: '',
    nic: '',
    date_of_birth: '',
    mobile: '',
    whatsapp: '',
    email: '',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    license_number: '',
    license_expiry: '',
    date_joined: new Date().toISOString().split('T')[0],
    police_clearance_expiry: '',
    medical_expiry: '',
    status: 'available',
    notes: '',
  })

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
    if (fieldErrors[name]) setFieldErrors((p) => ({ ...p, [name]: '' }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError(null)

    const valRes = validateRequiredRules([
      {
        key: 'full_name',
        label: 'Full Name',
        valid: Boolean(formData.full_name.trim().length >= 2),
        message: formData.full_name.trim() ? 'Must be at least 2 characters' : 'This field is required',
        elementId: 'drv-full-name',
      },
      {
        key: 'nic',
        label: 'NIC Number',
        valid: Boolean(formData.nic.trim().length >= 5),
        message: formData.nic.trim() ? 'Enter a valid NIC number' : 'This field is required',
        elementId: 'drv-nic',
      },
      {
        key: 'mobile',
        label: 'Mobile Phone',
        valid: Boolean(formData.mobile.trim().length >= 8),
        message: formData.mobile.trim() ? 'Enter a valid mobile number' : 'This field is required',
        elementId: 'drv-mobile',
      },
      {
        key: 'license_number',
        label: 'License Number',
        valid: Boolean(formData.license_number.trim().length >= 2),
        message: formData.license_number.trim() ? 'Enter a valid license number' : 'This field is required',
        elementId: 'drv-license-no',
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
    setLoading(true)

    try {
      const res = await apiRequestJson<{ driverId?: string }>('/api/drivers', 'POST', formData)
      if (!res.success) {
        const msg = res.error || 'Failed to create driver.'
        setError(msg)
        toast.error(msg)
        return
      }

      if (res.driverId && queuedDocs.length > 0) {
        const count = queuedDocs.length
        const controller = new AbortController()
        uploadAbortRef.current = controller
        const uploadSummary = await uploadQueuedEntityDocuments({
          entityType: 'driver',
          entityId: res.driverId,
          queuedDocs,
          signal: controller.signal,
          onBatchProgress: setDocUploadProgress,
          fallbackExpiries: {
            driving_license: formData.license_expiry,
            driving_license_front: formData.license_expiry,
            driving_license_back: formData.license_expiry,
            police_clearance: formData.police_clearance_expiry,
            medical_certificate: formData.medical_expiry,
          },
          fallbackDocNumbers: {
            driving_license: formData.license_number,
            driving_license_front: formData.license_number,
            driving_license_back: formData.license_number,
            nic_front: formData.nic,
            nic_back: formData.nic,
          },
        })
        uploadAbortRef.current = null
        revokeQueuedDocumentPreviews(queuedDocs)
        setQueuedDocs([])
        setDocUploadProgress(null)
        reportBatchDocumentUploadToast('Driver registered', count, uploadSummary)
      } else {
        toast.success('Driver profile created.')
      }

      router.push(res.driverId ? `/dashboard/drivers/${res.driverId}` : '/dashboard/drivers')
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while saving driver.'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/drivers"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Register New Driver</h1>
            <p className="text-xs text-slate-500">Create a driver profile and record driving license details.</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6">
        {/* Section 1: Personal & Identity */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Personal Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Full Name <RequiredMark />
              </label>
              <input
                id="drv-full-name"
                type="text"
                name="full_name"
                required
                value={formData.full_name}
                onChange={handleChange}
                placeholder="e.g. Sunil Shantha"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.full_name)
                )}
              />
              <FieldErrorMessage message={fieldErrors.full_name} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                NIC Number <RequiredMark />
              </label>
              <input
                id="drv-nic"
                type="text"
                name="nic"
                required
                value={formData.nic}
                onChange={handleChange}
                placeholder="e.g. 198512345678"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.nic)
                )}
              />
              <FieldErrorMessage message={fieldErrors.nic} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date Joined</label>
              <input
                type="date"
                name="date_joined"
                value={formData.date_joined}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Contact & Emergency Contact */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            2. Contact & Emergency Contact
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Mobile Phone <RequiredMark />
              </label>
              <input
                id="drv-mobile"
                type="text"
                name="mobile"
                required
                value={formData.mobile}
                onChange={handleChange}
                placeholder="+94 77 987 6543"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.mobile)
                )}
              />
              <FieldErrorMessage message={fieldErrors.mobile} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Emergency Contact Name</label>
              <input
                type="text"
                name="emergency_contact_name"
                value={formData.emergency_contact_name}
                onChange={handleChange}
                placeholder="e.g. Spouse / Relative"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Emergency Phone</label>
              <input
                type="text"
                name="emergency_contact_phone"
                value={formData.emergency_contact_phone}
                onChange={handleChange}
                placeholder="+94 71 234 5678"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Driving License & Compliance Expiry Dates */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            3. License & Legal Expiry Dates
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                License Number <RequiredMark />
              </label>
              <input
                id="drv-license-no"
                type="text"
                name="license_number"
                required
                value={formData.license_number}
                onChange={handleChange}
                placeholder="e.g. B9876543"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none uppercase font-mono font-bold',
                  Boolean(fieldErrors.license_number)
                )}
              />
              <FieldErrorMessage message={fieldErrors.license_number} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">License Expiry</label>
              <input
                type="date"
                name="license_expiry"
                value={formData.license_expiry}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Police Clearance Expiry</label>
              <input
                type="date"
                name="police_clearance_expiry"
                value={formData.police_clearance_expiry}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>

          <InlineMultiDocumentUploader
            entityType="driver"
            queuedDocs={queuedDocs}
            onChange={setQueuedDocs}
            entityFolderPreview={formData.full_name || 'Driver_Name'}
            defaultFallbackExpiries={{
              driving_license: formData.license_expiry,
              driving_license_front: formData.license_expiry,
              driving_license_back: formData.license_expiry,
              police_clearance: formData.police_clearance_expiry,
              medical_certificate: formData.medical_expiry,
            }}
            uploadProgress={docUploadProgress}
            onCancelUpload={() => uploadAbortRef.current?.abort()}
          />
        </div>

        {docUploadProgress && (
          <UploadProgressPanel
            progress={docUploadProgress}
            onCancel={() => uploadAbortRef.current?.abort()}
          />
        )}

        {/* Submit Action */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <Link
            href="/dashboard/drivers"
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
            <span>{loading ? 'Registering...' : 'Save Driver'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
