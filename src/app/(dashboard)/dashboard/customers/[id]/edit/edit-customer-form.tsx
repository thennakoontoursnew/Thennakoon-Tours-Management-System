'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Save, AlertCircle, Archive } from 'lucide-react'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import { BankDetailsFields } from '@/components/crm/bank-details-fields'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'
import { EditLockBanner, evaluateClientEditLock } from '@/components/shared/edit-lock-banner'

interface EditableCustomerRecord {
  id: string
  customer_code?: string | null
  customer_type?: string | null
  full_name?: string | null
  company_name?: string | null
  nic?: string | null
  passport_number?: string | null
  nationality?: string | null
  date_of_birth?: string | null
  gender?: string | null
  mobile?: string | null
  whatsapp?: string | null
  email?: string | null
  address_line_1?: string | null
  address_line_2?: string | null
  city?: string | null
  country?: string | null
  driving_license_number?: string | null
  driving_license_expiry?: string | null
  source?: string | null
  signature_url?: string | null
  bank_name?: string | null
  bank_branch?: string | null
  account_holder_name?: string | null
  account_number?: string | null
  bank_swift_or_notes?: string | null
  status?: string | null
  staff_edit_count?: number | null
  [key: string]: unknown
}

interface Props {
  customer: EditableCustomerRecord
  userRole?: string
}

export default function EditCustomerForm({ customer, userRole = 'viewer' }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [changeReason, setChangeReason] = useState('')

  const [formData, setFormData] = useState({
    customer_type: customer.customer_type || 'individual',
    full_name: customer.full_name || '',
    company_name: customer.company_name || '',
    nic: customer.nic || '',
    passport_number: customer.passport_number || '',
    nationality: customer.nationality || '',
    date_of_birth: customer.date_of_birth || '',
    gender: customer.gender || '',
    mobile: customer.mobile || '',
    whatsapp: customer.whatsapp || '',
    email: customer.email || '',
    address_line_1: customer.address_line_1 || '',
    address_line_2: customer.address_line_2 || '',
    city: customer.city || '',
    country: customer.country || 'Sri Lanka',
    driving_license_number: customer.driving_license_number || '',
    driving_license_expiry: customer.driving_license_expiry || '',
    source: customer.source || 'walk_in',
    signature_url: customer.signature_url || '',
    bank_name: customer.bank_name || '',
    bank_branch: customer.bank_branch || '',
    account_holder_name: customer.account_holder_name || '',
    account_number: customer.account_number || '',
    bank_swift_or_notes: customer.bank_swift_or_notes || '',
    status: customer.status || 'active',
  })

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const normalizedNextValues = {
    ...formData,
    whatsapp: formData.whatsapp || formData.mobile || '',
    country: formData.country || 'Sri Lanka',
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const lockCheck = evaluateClientEditLock({
      entityType: 'customer',
      userRole,
      staffEditCount: customer.staff_edit_count,
      existingRow: customer as Record<string, unknown>,
      nextValues: normalizedNextValues,
    })

    if (lockCheck.requiresReason && changeReason.trim().length < 5) {
      const msg =
        'This customer record is protected. Please enter a Reason for Editing (minimum 5 characters) before submitting changes to existing fields.'
      setError(msg)
      toast.error(msg)
      return
    }

    setLoading(true)

    const res = await apiRequestJson(`/api/customers`, 'PATCH', {
      action: 'update',
      id: customer.id,
      ...formData,
      changeReason: changeReason.trim() || undefined,
    })
    if (!res.success) {
      const msg = res.error || 'Failed to update customer.'
      setError(msg)
      toast.error(msg)
      setLoading(false)
      return
    }

    const isPendingApproval = Boolean((res as { pendingApproval?: boolean }).pendingApproval)
    if (isPendingApproval) {
      toast.info(
        String(res.message || 'Existing field changes submitted with your reason note for Owner approval.')
      )
    } else {
      toast.success(String(res.message || 'Customer updated successfully.'))
    }
    router.push(`/dashboard/customers/${customer.id}`)
    router.refresh()
  }

  const handleArchive = async () => {
    if (!confirm('Are you sure you want to archive this customer record?')) return
    const res = await apiRequestJson(`/api/customers`, 'PATCH', {
      action: 'archive',
      id: customer.id,
    })
    if (res.success) {
      toast.success('Customer archived.')
      router.push('/dashboard/customers')
      router.refresh()
    } else {
      toast.error(res.error || 'Failed to archive customer.')
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/customers/${customer.id}`}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Edit Customer ({customer.customer_code})</h1>
            <p className="text-xs text-slate-500">Update contact, identity, or status information.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleArchive}
          className="px-3 py-2 rounded-xl border border-rose-500/20 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 transition-colors flex items-center gap-1.5"
        >
          <Archive size={15} />
          <span>Archive Customer</span>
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
            1. Classification & Status
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Customer Type *</label>
              <select
                name="customer_type"
                value={formData.customer_type}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="individual">Individual</option>
                <option value="company">Corporate Company</option>
              </select>
            </div>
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Account Status *</label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="blacklisted">Blacklisted</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            2. Contact & Identity Information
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">WhatsApp</label>
              <input
                type="text"
                name="whatsapp"
                value={formData.whatsapp}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">NIC Number</label>
              <input
                type="text"
                name="nic"
                value={formData.nic}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Passport Number</label>
              <input
                type="text"
                name="passport_number"
                value={formData.passport_number}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Driving License Number</label>
              <input
                type="text"
                name="driving_license_number"
                value={formData.driving_license_number}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <SignatureUploadField
          value={formData.signature_url}
          onChange={(url) => setFormData((prev) => ({ ...prev, signature_url: url || '' }))}
          entityFolder="customers"
          entityId={customer.id}
          label="Customer Saved E-Signature (Optional)"
        />

        <BankDetailsFields
          title="4. Customer Bank Account Details"
          subtitle="Optional account info for automated Security Deposit refund transfers."
          values={{
            bank_name: formData.bank_name,
            bank_branch: formData.bank_branch,
            account_holder_name: formData.account_holder_name,
            account_number: formData.account_number,
            bank_swift_or_notes: formData.bank_swift_or_notes,
          }}
          onChange={(field, val) => setFormData((prev) => ({ ...prev, [field]: val }))}
        />

        <EditLockBanner
          entityType="customer"
          userRole={userRole}
          staffEditCount={customer.staff_edit_count}
          existingRow={customer as Record<string, unknown>}
          nextValues={normalizedNextValues}
          changeReason={changeReason}
          onChangeReason={setChangeReason}
        />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <Link
            href={`/dashboard/customers/${customer.id}`}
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
            <span>{loading ? 'Saving...' : 'Update Customer'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
