'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Save, AlertCircle, Archive } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { InlineMultiDocumentUploader } from '@/components/documents/inline-multi-document-uploader'
import {
  reportBatchDocumentUploadToast,
  revokeQueuedDocumentPreviews,
  uploadQueuedEntityDocuments,
  type ExistingEntityDocumentSummary,
  type QueuedEntityDocument,
} from '@/lib/documents/inline-upload-client'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import type { BatchUploadProgressState } from '@/lib/api/upload-with-progress'
import { EditLockBanner, evaluateClientEditLock } from '@/components/shared/edit-lock-banner'
import { toast } from '@/components/ui/app-toast'

interface EditableDriverRecord {
  id: string
  driver_code?: string | null
  full_name?: string | null
  nic?: string | null
  date_of_birth?: string | null
  mobile?: string | null
  whatsapp?: string | null
  email?: string | null
  address?: string | null
  emergency_contact_name?: string | null
  emergency_contact_phone?: string | null
  license_number?: string | null
  license_expiry?: string | null
  date_joined?: string | null
  police_clearance_expiry?: string | null
  medical_expiry?: string | null
  status?: string | null
  staff_edit_count?: number | null
  notes?: string | null
}

interface Props {
  driver: EditableDriverRecord
  existingDocuments?: ExistingEntityDocumentSummary[]
  userRole?: string
}

export default function EditDriverForm({ driver, existingDocuments = [], userRole = 'viewer' }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [changeReason, setChangeReason] = useState('')
  const [queuedDocs, setQueuedDocs] = useState<QueuedEntityDocument[]>([])
  const [docUploadProgress, setDocUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const [formData, setFormData] = useState({
    full_name: driver.full_name || '',
    nic: driver.nic || '',
    date_of_birth: driver.date_of_birth || '',
    mobile: driver.mobile || '',
    whatsapp: driver.whatsapp || '',
    email: driver.email || '',
    address: driver.address || '',
    emergency_contact_name: driver.emergency_contact_name || '',
    emergency_contact_phone: driver.emergency_contact_phone || '',
    license_number: driver.license_number || '',
    license_expiry: driver.license_expiry || '',
    date_joined: driver.date_joined || '',
    police_clearance_expiry: driver.police_clearance_expiry || '',
    medical_expiry: driver.medical_expiry || '',
    status: driver.status || 'available',
    notes: driver.notes || '',
  })

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError(null)

    const lockCheck = evaluateClientEditLock({
      entityType: 'driver',
      userRole,
      staffEditCount: driver.staff_edit_count,
      existingRow: driver as unknown as Record<string, unknown>,
      nextValues: formData,
    })

    if (lockCheck.requiresReason && changeReason.trim().length < 5) {
      const msg =
        'This driver record is protected. Please enter a Reason for Editing (minimum 5 characters) before submitting changes to existing fields.'
      setError(msg)
      toast.error(msg)
      return
    }

    setLoading(true)

    try {
      const res = await apiRequestJson('/api/drivers', 'PATCH', {
        action: 'update',
        id: driver.id,
        ...formData,
        changeReason: changeReason.trim() || undefined,
      })
      if (!res.success) {
        const msg = res.error || 'Failed to update driver.'
        setError(msg)
        toast.error(msg)
        return
      }

      const isPendingApproval = Boolean((res as { pendingApproval?: boolean }).pendingApproval)
      const baseTitle = isPendingApproval ? 'Edit submitted for Owner approval' : 'Driver updated'

      if (queuedDocs.length > 0) {
        const count = queuedDocs.length
        const controller = new AbortController()
        uploadAbortRef.current = controller
        const uploadSummary = await uploadQueuedEntityDocuments({
          entityType: 'driver',
          entityId: driver.id,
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
        reportBatchDocumentUploadToast(baseTitle, count, uploadSummary)
        if (isPendingApproval) {
          toast.info(
            String(res.message || 'Existing field changes submitted with your reason note for Owner approval.')
          )
        }
      } else {
        if (isPendingApproval) {
          toast.info(
            String(res.message || 'Existing field changes submitted with your reason note for Owner approval.')
          )
        } else {
          toast.success(String(res.message || 'Driver details updated.'))
        }
      }

      router.push(`/dashboard/drivers/${driver.id}`)
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while updating driver.'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleArchive = async () => {
    if (!confirm('Are you sure you want to archive this driver?')) return
    const res = await apiRequestJson('/api/drivers', 'PATCH', {
      action: 'archive',
      id: driver.id,
    })
    if (res.success) {
      toast.success('Driver archived.')
      router.push('/dashboard/drivers')
      router.refresh()
    } else {
      toast.error(res.error || 'Failed to archive driver.')
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/drivers/${driver.id}`}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Edit Driver ({driver.driver_code})</h1>
            <p className="text-xs text-slate-500">Update personal, contact, or license information.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleArchive}
          className="px-3 py-2 rounded-xl border border-rose-500/20 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 transition-colors flex items-center gap-1.5"
        >
          <Archive size={15} />
          <span>Archive Driver</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6">
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Driver Identity & Status
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                name="full_name"
                required
                value={formData.full_name}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">NIC Number *</label>
              <input
                type="text"
                name="nic"
                required
                value={formData.nic}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Driver Status *</label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="available">Available</option>
                <option value="assigned">Assigned</option>
                <option value="on_trip">On Trip</option>
                <option value="on_leave">On Leave</option>
                <option value="unavailable">Unavailable</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            2. Contact & Emergency Contact
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mobile Phone *</label>
              <input
                type="text"
                name="mobile"
                required
                value={formData.mobile}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Emergency Contact Name</label>
              <input
                type="text"
                name="emergency_contact_name"
                value={formData.emergency_contact_name}
                onChange={handleChange}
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
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            3. License & Compliance Expiries
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">License Number *</label>
              <input
                type="text"
                name="license_number"
                required
                value={formData.license_number}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono font-bold"
              />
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
            entityId={driver.id}
            queuedDocs={queuedDocs}
            onChange={setQueuedDocs}
            existingDocuments={existingDocuments}
            entityFolderPreview={driver.driver_code || formData.full_name}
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

        <EditLockBanner
          entityType="driver"
          userRole={userRole}
          staffEditCount={driver.staff_edit_count}
          existingRow={driver as unknown as Record<string, unknown>}
          nextValues={formData}
          changeReason={changeReason}
          onChangeReason={setChangeReason}
        />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <Link
            href={`/dashboard/drivers/${driver.id}`}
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
            <span>{loading ? 'Saving...' : 'Update Driver'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
