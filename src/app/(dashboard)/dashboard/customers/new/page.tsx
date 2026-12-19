'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Save, AlertCircle } from 'lucide-react'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import { BankDetailsFields } from '@/components/crm/bank-details-fields'
import { apiRequestJson } from '@/lib/api/client-fetch'
import {
  getFieldValidationClass,
  scrollAndFocusField,
  validateRequiredRules,
} from '@/lib/validations/form-field-validation'
import { FieldErrorMessage, RequiredMark } from '@/components/shared/required-mark'
import { toast } from '@/components/ui/app-toast'

export default function NewCustomerPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [formData, setFormData] = useState({
    customer_type: 'individual',
    full_name: '',
    company_name: '',
    nic: '',
    passport_number: '',
    nationality: '',
    date_of_birth: '',
    gender: '',
    mobile: '',
    whatsapp: '',
    email: '',
    address_line_1: '',
    address_line_2: '',
    city: '',
    country: 'Sri Lanka',
    driving_license_number: '',
    driving_license_expiry: '',
    source: 'walk_in',
    source_detail: '',
    signature_url: '',
    bank_name: '',
    bank_branch: '',
    account_holder_name: '',
    account_number: '',
    bank_swift_or_notes: '',
    notes: '',
    status: 'active',
  })

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'source' && value !== 'other' ? { source_detail: '' } : {}),
    }))
    if (fieldErrors[name]) setFieldErrors((p) => ({ ...p, [name]: '' }))
    if (name === 'source' && value !== 'other' && fieldErrors.source_detail) {
      setFieldErrors((p) => ({ ...p, source_detail: '' }))
    }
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
        elementId: 'cust-full-name',
      },
      {
        key: 'mobile',
        label: 'Mobile Phone',
        valid: Boolean(formData.mobile.trim().length >= 8),
        message: formData.mobile.trim() ? 'Enter a valid phone number' : 'This field is required',
        elementId: 'cust-mobile',
      },
      {
        key: 'source_detail',
        label: 'Custom Lead Source',
        valid: formData.source !== 'other' || Boolean(formData.source_detail.trim()),
        message: 'Please specify custom lead source',
        elementId: 'cust-source-detail',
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

    const res = await apiRequestJson<{ customerId?: string; data?: { id?: string } }>('/api/customers', 'POST', {
      ...formData,
      source_detail: formData.source === 'other' ? formData.source_detail.trim() || null : null,
    })
    if (!res.success) {
      const msg = res.error || 'Failed to create customer.'
      setError(msg)
      toast.error(msg)
      setLoading(false)
      return
    }

    const createdId = res.customerId || res.data?.id
    toast.success('Customer record created.')
    router.push(createdId ? `/dashboard/customers/${createdId}` : '/dashboard/customers')
    router.refresh()
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/customers"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Create New Customer</h1>
            <p className="text-xs text-slate-500">Register an individual client or corporate organization.</p>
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
        {/* Section 1: Customer Type & General Info */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            1. Customer Classification
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Customer Type <RequiredMark />
              </label>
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Full Name <RequiredMark />
              </label>
              <input
                id="cust-full-name"
                type="text"
                name="full_name"
                required
                value={formData.full_name}
                onChange={handleChange}
                placeholder="e.g. Rashanthi Perera"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.full_name)
                )}
              />
              <FieldErrorMessage message={fieldErrors.full_name} />
            </div>
          </div>

          {formData.customer_type === 'company' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Company Name</label>
              <input
                type="text"
                name="company_name"
                value={formData.company_name}
                onChange={handleChange}
                placeholder="e.g. Lanka Travel Holdings (Pvt) Ltd"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Section 2: Contact & Identity */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            2. Contact & Identity Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Mobile Phone <RequiredMark />
              </label>
              <input
                id="cust-mobile"
                type="text"
                name="mobile"
                required
                value={formData.mobile}
                onChange={handleChange}
                placeholder="+94 77 123 4567"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.mobile)
                )}
              />
              <FieldErrorMessage message={fieldErrors.mobile} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">WhatsApp</label>
              <input
                type="text"
                name="whatsapp"
                value={formData.whatsapp}
                onChange={handleChange}
                placeholder="+94 77 123 4567"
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
                placeholder="client@example.com"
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
                placeholder="e.g. 199012345678 or 901234567V"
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
                placeholder="e.g. N1234567"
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
                placeholder="e.g. B1234567"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Address & Source */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2">
            3. Address & Lead Source
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Address Line 1</label>
              <input
                type="text"
                name="address_line_1"
                value={formData.address_line_1}
                onChange={handleChange}
                placeholder="Street address"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">City</label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g. Colombo"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Lead Source</label>
              <select
                name="source"
                value={formData.source}
                onChange={handleChange}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              >
                <option value="walk_in">Walk In</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="facebook">Facebook</option>
                <option value="instagram">Instagram</option>
                <option value="google">Google Search</option>
                <option value="ikman_lk">ikman.lk</option>
                <option value="referral">Referral</option>
                <option value="travel_agent">Travel Agent</option>
                <option value="hotel">Hotel Desk</option>
                <option value="corporate">Corporate</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          {formData.source === 'other' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Custom Lead Source <RequiredMark />
              </label>
              <input
                id="cust-source-detail"
                type="text"
                name="source_detail"
                value={formData.source_detail}
                onChange={handleChange}
                placeholder="Specify Lead Source (e.g., Partner Hotel, Brochure, LinkedIn)"
                className={getFieldValidationClass(
                  'w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border focus:outline-none',
                  Boolean(fieldErrors.source_detail)
                )}
              />
              <FieldErrorMessage message={fieldErrors.source_detail} />
            </div>
          )}
        </div>

        {/* Section 4: Saved E-Signature */}
        <SignatureUploadField
          value={formData.signature_url}
          onChange={(url) => setFormData((prev) => ({ ...prev, signature_url: url || '' }))}
          entityFolder="customers"
          entityId="new-customer"
          label="Customer Saved E-Signature (Optional)"
        />

        {/* Section 5: Bank Account Details */}
        <BankDetailsFields
          title="5. Customer Bank Account Details"
          subtitle="Optional bank info used for Security Deposit refunds and transfers."
          values={{
            bank_name: formData.bank_name,
            bank_branch: formData.bank_branch,
            account_holder_name: formData.account_holder_name,
            account_number: formData.account_number,
            bank_swift_or_notes: formData.bank_swift_or_notes,
          }}
          onChange={(field, val) => setFormData((prev) => ({ ...prev, [field]: val }))}
        />

        {/* Form Action */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <Link
            href="/dashboard/customers"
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
            <span>{loading ? 'Creating...' : 'Save Customer'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
