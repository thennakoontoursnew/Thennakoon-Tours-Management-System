'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast as appToast } from '@/components/ui/app-toast'
import {
  Save,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  Building2,
  User,
  FileText,
  Info,
  Loader2,
} from 'lucide-react'
import SectionCardBuilder from './section-card-builder'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import type { CompanySettingsPreview } from '@/lib/agreements/template-sample-data'

interface PreviewBranding {
  officerName?: string
  officerDesignation?: string
  officerSignatureUrl?: string | null
  companySealUrl?: string | null
  letterheadUrl?: string | null
  companyName?: string | null
}

interface DocumentTemplateRecord {
  id?: string
  document_type: string
  template_type?: string | null
  display_name?: string | null
  title?: string | null
  quotation_prefix?: string | null
  default_payment_terms?: string | null
  hiring_whatsapp_number?: string | null
  body_content?: string | null
  sections_json?: AgreementSection[] | null
  special_notes?: string | null
  important_message?: string | null
  bank_account_name?: string | null
  bank_name?: string | null
  bank_branch?: string | null
  bank_account_number?: string | null
  bank_swift_code?: string | null
  payment_instructions?: string | null
  prepared_by_designation?: string | null
  company_name?: string | null
  default_terms_and_conditions?: string | null
  is_active?: boolean
}

interface Props {
  template: DocumentTemplateRecord
  previewBranding?: PreviewBranding
  companySettings?: CompanySettingsPreview | null
}

const AGREEMENT_AND_EXTENSION_TYPES = new Set([
  'owner_agreement',
  'user_agreement',
  'rental_agreement',
  'user_extension_letter',
  'owner_extension_letter',
])

export default function TemplateForm({ template, previewBranding, companySettings }: Props) {
  if (AGREEMENT_AND_EXTENSION_TYPES.has(template.document_type)) {
    return (
      <SectionCardBuilder
        template={template}
        previewBranding={previewBranding}
        companySettings={companySettings}
      />
    )
  }

  return <StandardDocumentTemplateForm template={template} />
}

function StandardDocumentTemplateForm({ template }: { template: DocumentTemplateRecord }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const isHiringQuotation = template.document_type === 'hiring_quotation'
  const [formData, setFormData] = useState({
    display_name: template.display_name || '',
    quotation_prefix: template.quotation_prefix || 'W/D',
    default_payment_terms: template.default_payment_terms || 'ON DELIVERY',
    hiring_whatsapp_number: template.hiring_whatsapp_number || '+94 777273820',
    special_notes: template.special_notes || '',
    important_message: template.important_message || '',
    bank_account_name: template.bank_account_name || '',
    bank_name: template.bank_name || '',
    bank_branch: template.bank_branch || '',
    bank_account_number: template.bank_account_number || '',
    bank_swift_code: template.bank_swift_code || '',
    payment_instructions: template.payment_instructions || '',
    prepared_by_designation: template.prepared_by_designation || '',
    company_name: template.company_name || '',
    default_terms_and_conditions: template.default_terms_and_conditions || '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || resetting) return
    setLoading(true)
    setToast(null)

    try {
      const res = await apiRequestJson('/api/settings/templates', 'POST', {
        action: 'update',
        documentType: template.document_type,
        values: { ...formData },
      })
      if (res.success) {
        const msg = `${template.display_name || 'Template'} saved successfully!`
        setToast({ type: 'success', text: msg })
        appToast.success(msg)
        router.refresh()
      } else {
        const msg = res.error || 'Failed to save document template.'
        setToast({ type: 'error', text: msg })
        appToast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while saving template.'
      setToast({ type: 'error', text: msg })
      appToast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleReset = async () => {
    if (loading || resetting) return
    if (!confirm('Are you sure you want to reset this template to default system values?')) return
    setResetting(true)
    setToast(null)

    try {
      const res = await apiRequestJson<{
        template?: {
          display_name?: string
          quotation_prefix?: string
          default_payment_terms?: string
          hiring_whatsapp_number?: string
          special_notes?: string
          important_message?: string
          bank_account_name?: string
          bank_name?: string
          bank_branch?: string
          bank_account_number?: string
          bank_swift_code?: string
          payment_instructions?: string
          prepared_by_designation?: string
          company_name?: string
          default_terms_and_conditions?: string
        }
      }>('/api/settings/templates', 'POST', {
        action: 'reset',
        documentType: template.document_type,
      })
      if (res.success && res.template) {
        setFormData({
          display_name: res.template.display_name || '',
          quotation_prefix: res.template.quotation_prefix || 'W/D',
          default_payment_terms: res.template.default_payment_terms || 'ON DELIVERY',
          hiring_whatsapp_number: res.template.hiring_whatsapp_number || '+94 777273820',
          special_notes: res.template.special_notes || '',
          important_message: res.template.important_message || '',
          bank_account_name: res.template.bank_account_name || '',
          bank_name: res.template.bank_name || '',
          bank_branch: res.template.bank_branch || '',
          bank_account_number: res.template.bank_account_number || '',
          bank_swift_code: res.template.bank_swift_code || '',
          payment_instructions: res.template.payment_instructions || '',
          prepared_by_designation: res.template.prepared_by_designation || '',
          company_name: res.template.company_name || '',
          default_terms_and_conditions: res.template.default_terms_and_conditions || '',
        })
        const msg = 'Template restored to official system default wording!'
        setToast({ type: 'success', text: msg })
        appToast.success(msg)
        router.refresh()
      } else {
        const msg = res.error || 'Failed to reset template.'
        setToast({ type: 'error', text: msg })
        appToast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while resetting template.'
      setToast({ type: 'error', text: msg })
      appToast.error(msg)
    } finally {
      setResetting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6 shadow-sm"
    >
      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center justify-between transition-all ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
            <span className="font-semibold">{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="text-xs font-bold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* STANDARD DOCUMENT TEMPLATE EDITOR (Quotation, Hiring Quotation, Invoice, Receipt) */}
      <div className="space-y-6">
        {isHiringQuotation && (
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
              <FileText size={15} />
              <span>0. Hiring (With Driver) Quotation Defaults</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Quotation Prefix
                </label>
                <input
                  type="text"
                  value={formData.quotation_prefix}
                  onChange={(e) => setFormData({ ...formData, quotation_prefix: e.target.value })}
                  placeholder="W/D"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Default Payment Terms
                </label>
                <input
                  type="text"
                  value={formData.default_payment_terms}
                  onChange={(e) => setFormData({ ...formData, default_payment_terms: e.target.value })}
                  placeholder="ON DELIVERY"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Slip WhatsApp Number
                </label>
                <input
                  type="text"
                  value={formData.hiring_whatsapp_number}
                  onChange={(e) => setFormData({ ...formData, hiring_whatsapp_number: e.target.value })}
                  placeholder="+94 777273820"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {/* 1. Special Notes & Important Message */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <FileText size={15} />
            <span>1. Default Notes & Messages</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isHiringQuotation
                  ? 'Default Hiring Special Notes / Terms (One clause per line)'
                  : 'Special Notes (Multiline Textarea)'}
              </label>
              <textarea
                rows={isHiringQuotation ? 11 : 6}
                value={formData.special_notes}
                onChange={(e) => setFormData({ ...formData, special_notes: e.target.value })}
                placeholder="Enter special notes..."
                className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Important Message (Multiline Textarea)
              </label>
              <textarea
                rows={isHiringQuotation ? 11 : 6}
                value={formData.important_message}
                onChange={(e) => setFormData({ ...formData, important_message: e.target.value })}
                placeholder="Enter important message box text..."
                className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 2. Bank Details */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <Building2 size={15} />
            <span>2. Bank Details & Payment Instructions</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Account Name</label>
              <input
                type="text"
                value={formData.bank_account_name}
                onChange={(e) => setFormData({ ...formData, bank_account_name: e.target.value })}
                placeholder="Thennakoon Tours (Pvt) Ltd"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Bank Name</label>
              <input
                type="text"
                value={formData.bank_name}
                onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                placeholder="Nations Trust Bank"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Branch Name</label>
              <input
                type="text"
                value={formData.bank_branch}
                onChange={(e) => setFormData({ ...formData, bank_branch: e.target.value })}
                placeholder="Nugegoda"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Account Number</label>
              <input
                type="text"
                value={formData.bank_account_number}
                onChange={(e) => setFormData({ ...formData, bank_account_number: e.target.value })}
                placeholder="100530013140"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Swift Code</label>
              <input
                type="text"
                value={formData.bank_swift_code}
                onChange={(e) => setFormData({ ...formData, bank_swift_code: e.target.value })}
                placeholder="NTBCLKLX"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-mono"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Instructions</label>
              <textarea
                rows={2}
                value={formData.payment_instructions}
                onChange={(e) => setFormData({ ...formData, payment_instructions: e.target.value })}
                placeholder="Instructions for customer payment transfers..."
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 3. Prepared By & Company Name */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <User size={15} />
            <span>3. Prepared By & Company Name</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Default Prepared By Designation</label>
              <input
                type="text"
                value={formData.prepared_by_designation}
                onChange={(e) => setFormData({ ...formData, prepared_by_designation: e.target.value })}
                placeholder="Admin & Marketing Assistant"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Company Name</label>
              <input
                type="text"
                value={formData.company_name}
                onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                placeholder="Thennakoon Tours (Pvt) Ltd"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 4. Default Terms and Conditions */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center gap-1.5">
            <Info size={15} />
            <span>4. Default Terms and Conditions</span>
          </h3>
          <div>
            <textarea
              rows={3}
              value={formData.default_terms_and_conditions}
              onChange={(e) => setFormData({ ...formData, default_terms_and_conditions: e.target.value })}
              placeholder="Standard terms and conditions..."
              className="w-full p-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Action Buttons: Save & Reset */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting || loading}
          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {resetting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
          <span>{resetting ? 'Restoring...' : 'Reset to Default'}</span>
        </button>

        <button
          type="submit"
          disabled={loading || resetting}
          className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          <span>{loading ? 'Saving...' : 'Save Template'}</span>
        </button>
      </div>
    </form>
  )
}
