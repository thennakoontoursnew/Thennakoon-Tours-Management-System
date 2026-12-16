'use client'

import { useState } from 'react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'
import { X, UserPlus, AlertCircle, Loader2, User, Building2 } from 'lucide-react'

export interface QuickCreatedCustomer {
  id: string
  customer_code: string
  customer_type: 'individual' | 'company'
  full_name: string
  mobile: string
  whatsapp?: string
  nic?: string
  passport_no?: string
  email?: string
  company_name?: string
  address_line_1?: string
  identifier_no?: string
  status?: string
  [key: string]: unknown
}

interface QuickCreatedCustomerApiRow {
  id: string
  customer_code: string
  customer_type?: 'individual' | 'company' | string | null
  full_name: string
  mobile: string
  whatsapp?: string | null
  nic?: string | null
  passport_no?: string | null
  email?: string | null
  company_name?: string | null
  address_line_1?: string | null
  identifier_no?: string | null
  status?: string | null
  [key: string]: unknown
}

interface Props {
  isOpen: boolean
  onClose: () => void
  onCustomerCreated: (newCustomer: QuickCreatedCustomer) => void
}

const INITIAL_FORM = {
  customer_type: 'individual' as 'individual' | 'company',
  full_name: '',
  mobile: '',
  nic: '',
  email: '',
  company_name: '',
  address: '',
}

export default function QuickCustomerModal({ isOpen, onClose, onCustomerCreated }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manualTypePicked, setManualTypePicked] = useState(false)
  const [formData, setFormData] = useState(INITIAL_FORM)

  if (!isOpen) return null

  const handleCompanyNameChange = (value: string) => {
    setFormData((prev) => {
      const nextType =
        !manualTypePicked && value.trim().length > 0
          ? 'company'
          : !manualTypePicked && value.trim().length === 0
            ? 'individual'
            : prev.customer_type
      return { ...prev, company_name: value, customer_type: nextType }
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    setError(null)

    const payload = {
      customer_type: formData.customer_type,
      full_name: formData.full_name.trim(),
      mobile: formData.mobile.trim(),
      nic: formData.nic.trim() || null,
      email: formData.email.trim() ? formData.email.trim().toLowerCase() : null,
      company_name: formData.company_name.trim() || null,
      address_line_1: formData.address.trim() || null,
      address: formData.address.trim() || null,
      source: 'walk_in',
      status: 'active',
    }

    const res = await apiRequestJson<{ customer?: QuickCreatedCustomerApiRow; data?: QuickCreatedCustomerApiRow }>(
      '/api/customers',
      'POST',
      payload
    )
    setLoading(false)

    const rawCustomer = res.customer || res.data
    if (res.success && rawCustomer) {
      const normalizedCustomer: QuickCreatedCustomer = {
        ...rawCustomer,
        customer_type: rawCustomer.customer_type === 'company' ? 'company' : 'individual',
        whatsapp: rawCustomer.whatsapp ?? undefined,
        nic: rawCustomer.nic ?? undefined,
        passport_no: rawCustomer.passport_no ?? undefined,
        email: rawCustomer.email ?? undefined,
        company_name: rawCustomer.company_name ?? undefined,
        address_line_1: rawCustomer.address_line_1 ?? undefined,
        identifier_no: rawCustomer.identifier_no ?? rawCustomer.nic ?? undefined,
        status: rawCustomer.status ?? undefined,
      }
      toast.success(`Added customer ${normalizedCustomer.full_name}.`)
      onCustomerCreated(normalizedCustomer)
      onClose()
      setManualTypePicked(false)
      setFormData(INITIAL_FORM)
    } else {
      const msg = res.error || 'Failed to create customer.'
      setError(msg)
      toast.error(msg)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-4 shadow-xl animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-amber-500" />
            <h2 className="text-base font-black text-slate-900 dark:text-white">Quick Add Customer</h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Customer Type Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Customer Type *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setManualTypePicked(true)
                  setFormData((prev) => ({ ...prev, customer_type: 'individual' }))
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  formData.customer_type === 'individual'
                    ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400/50'
                }`}
              >
                <User size={14} />
                <span>Individual</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualTypePicked(true)
                  setFormData((prev) => ({ ...prev, customer_type: 'company' }))
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  formData.customer_type === 'company'
                    ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400/50'
                }`}
              >
                <Building2 size={14} />
                <span>Company / Corporate</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                placeholder="e.g. Kasun Thennakoon"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Mobile Phone *</label>
              <input
                type="text"
                required
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                placeholder="0771234567"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">NIC / Passport</label>
              <input
                type="text"
                value={formData.nic}
                onChange={(e) => setFormData({ ...formData, nic: e.target.value })}
                placeholder="901234567V"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="kasun@example.com"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Company Name</label>
              <input
                type="text"
                value={formData.company_name}
                onChange={(e) => handleCompanyNameChange(e.target.value)}
                placeholder="Optional company"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Billing Address</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="Street address, city"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
              <span>{loading ? 'Saving...' : 'Add & Select Customer'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
