'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiRequestJson } from '@/lib/api/client-fetch'
import {
  buildSingleFileBatchProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import { Loader2, Save, CheckCircle, Hash, Upload, AlertCircle, Stamp } from 'lucide-react'
import { COMPANY_CONFIG } from '@/lib/company-config'
import {
  buildFallbackNumberPreviews,
  getColomboYear,
  normalizeNumberPrefix,
  type DocumentNumberPreviews,
} from '@/lib/utils/document-numbering'

interface CompanySettings {
  company_name: string
  address: string | null
  phone_primary: string | null
  phone_secondary: string | null
  whatsapp_number: string | null
  fleet_manager_whatsapp?: string | null
  email: string | null
  website: string | null
  currency: string | null
  timezone: string | null
  quotation_prefix: string | null
  booking_prefix?: string | null
  invoice_prefix: string | null
  receipt_prefix: string | null
  agreement_prefix?: string | null
  hiring_quotation_prefix?: string | null
  hiring_quotation_start_number?: number | null
  hiring_booking_prefix?: string | null
  hiring_invoice_prefix?: string | null
  hiring_receipt_prefix?: string | null
  hiring_agreement_prefix?: string | null
  hiring_expense_prefix?: string | null
  hiring_bank_account_name?: string | null
  hiring_bank_name?: string | null
  hiring_bank_branch?: string | null
  hiring_bank_account_number?: string | null
  hiring_bank_swift_code?: string | null
  hiring_whatsapp_number?: string | null
  hiring_default_quotation_terms?: string | null
  default_invoice_terms: string | null
  default_special_notes: string | null
  signature_url: string | null
  company_seal_url?: string | null
  supported_currencies?: string[] | null
  default_exchange_rates?: Record<string, number> | null
  sms_gateway_enabled?: boolean | null
  sms_gateway_provider?: string | null
  sms_sender_id?: string | null
  sms_api_url?: string | null
  sms_api_key?: string | null
}

interface NumberCounter {
  document_type: string
  prefix: string
  last_value: number
  padding: number
  allow_manual_edit: boolean
}

interface CompanySettingsFormProps {
  initialValues: CompanySettings | null
  invoiceCounter?: NumberCounter | null
  numberPreviews?: DocumentNumberPreviews | null
}

function FormField({
  label,
  name,
  defaultValue,
  placeholder,
  type = 'text',
  readOnly = false,
}: {
  label: string
  name: string
  defaultValue?: string | null
  placeholder?: string
  type?: string
  readOnly?: boolean
}) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
        {label}
      </label>
      <input
        type={type}
        name={name}
        defaultValue={defaultValue ?? ''}
        placeholder={placeholder}
        readOnly={readOnly}
        className={`w-full border text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors ${
          readOnly
            ? 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 font-mono font-bold'
            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
        }`}
      />
    </div>
  )
}

export function CompanySettingsForm({
  initialValues,
  invoiceCounter,
  numberPreviews,
}: CompanySettingsFormProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [signatureUrl, setSignatureUrl] = useState<string | null>(initialValues?.signature_url || null)
  const [companySealUrl, setCompanySealUrl] = useState<string | null>(initialValues?.company_seal_url || null)
  const [sealFile, setSealFile] = useState<File | null>(null)
  const [sealPreview, setSealPreview] = useState<string | null>(null)
  const [sealUploading, setSealUploading] = useState(false)
  const [sealUploadProgress, setSealUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const sealAbortRef = useRef<AbortController | null>(null)
  const [sealStatus, setSealStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => {
        setSignatureUrl(reader.result as string)
      }
      reader.readAsDataURL(file)
    }
  }

  const handleSealFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setSealStatus(null)
    if (!file) return
    setSealFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setSealPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  const handleSealUpload = async () => {
    if (!sealFile) return
    setSealUploading(true)
    setSealStatus(null)
    const controller = new AbortController()
    sealAbortRef.current = controller
    setSealUploadProgress(
      buildSingleFileBatchProgress(
        sealFile,
        { loadedBytes: 0, totalBytes: sealFile.size, percent: 0, phase: 'uploading' },
        'Company Seal'
      )
    )
    try {
      const fd = new FormData()
      fd.append('kind', 'seal')
      fd.append('file', sealFile)
      const res = await uploadFormDataWithProgress<{ url?: string }>('/api/settings/letterhead', fd, {
        method: 'POST',
        signal: controller.signal,
        hasCloudSync: true,
        onProgress: (evt) => {
          setSealUploadProgress(buildSingleFileBatchProgress(sealFile, evt, 'Company Seal'))
        },
      })
      if (!res.ok) {
        const errMsg = res.error || 'Failed to upload company seal.'
        setSealUploadProgress(
          buildSingleFileBatchProgress(
            sealFile,
            { loadedBytes: 0, totalBytes: sealFile.size, percent: 0, phase: 'error', error: errMsg },
            'Company Seal'
          )
        )
        setSealStatus({ type: 'error', text: errMsg })
      } else if (res.data?.url) {
        setCompanySealUrl(res.data.url)
        setSealFile(null)
        setSealPreview(null)
        setSealUploadProgress(null)
        setSealStatus({ type: 'success', text: 'Company seal uploaded & saved!' })
      }
      sealAbortRef.current = null
    } catch (err: unknown) {
      setSealStatus({ type: 'error', text: err instanceof Error ? err.message : 'Failed to upload company seal.' })
    } finally {
      setSealUploading(false)
    }
  }

  const handleSealRemove = async () => {
    setSealUploading(true)
    setSealStatus(null)
    try {
      const res = await apiRequestJson('/api/settings/letterhead', 'POST', {
        action: 'remove',
        kind: 'seal',
      })
      if (!res.success) {
        setSealStatus({ type: 'error', text: res.error || 'Failed to remove company seal.' })
      } else {
        setCompanySealUrl(null)
        setSealFile(null)
        setSealPreview(null)
        setSealStatus({ type: 'success', text: 'Company seal removed.' })
      }
    } finally {
      setSealUploading(false)
    }
  }

  const colomboYear = numberPreviews?.colomboYear || getColomboYear()
  const fallbackPreviews = buildFallbackNumberPreviews(colomboYear, {
    quotation: initialValues?.quotation_prefix,
    booking: initialValues?.booking_prefix,
    invoice: initialValues?.invoice_prefix || invoiceCounter?.prefix,
    receipt: initialValues?.receipt_prefix,
    agreement: initialValues?.agreement_prefix,
    hiringQuotation: initialValues?.hiring_quotation_prefix,
    hiringQuotationStartNumber: initialValues?.hiring_quotation_start_number,
    hiringBooking: initialValues?.hiring_booking_prefix,
    hiringInvoice: initialValues?.hiring_invoice_prefix,
    hiringReceipt: initialValues?.hiring_receipt_prefix,
    hiringAgreement: initialValues?.hiring_agreement_prefix,
    hiringExpense: initialValues?.hiring_expense_prefix,
  })
  const effectivePreviews: DocumentNumberPreviews = numberPreviews || fallbackPreviews
  const invPrefix = normalizeNumberPrefix(
    initialValues?.invoice_prefix || invoiceCounter?.prefix,
    'INV'
  )
  const hInvPrefix = normalizeNumberPrefix(initialValues?.hiring_invoice_prefix, 'HINV')
  const invNextNo = effectivePreviews.invoiceNumber

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSaved(false)

    const formData = new FormData(e.currentTarget)
    const getString = (key: string) => {
      const value = formData.get(key)
      return typeof value === 'string' ? value : ''
    }

    const payload = {
      company_name: getString('company_name'),
      address: getString('address'),
      phone_primary: getString('phone_primary'),
      phone_secondary: getString('phone_secondary'),
      whatsapp_number: getString('whatsapp_number'),
      fleet_manager_whatsapp: getString('fleet_manager_whatsapp'),
      email: getString('email'),
      website: getString('website'),
      currency: getString('currency'),
      timezone: getString('timezone'),
      quotation_prefix: getString('quotation_prefix'),
      booking_prefix: getString('booking_prefix'),
      invoice_prefix: getString('invoice_prefix'),
      receipt_prefix: getString('receipt_prefix'),
      agreement_prefix: getString('agreement_prefix'),
      hiring_quotation_prefix: getString('hiring_quotation_prefix'),
      hiring_quotation_start_number: getString('hiring_quotation_start_number'),
      hiring_booking_prefix: getString('hiring_booking_prefix'),
      hiring_invoice_prefix: getString('hiring_invoice_prefix'),
      hiring_receipt_prefix: getString('hiring_receipt_prefix'),
      hiring_agreement_prefix: getString('hiring_agreement_prefix'),
      hiring_expense_prefix: getString('hiring_expense_prefix'),
      hiring_bank_account_name: getString('hiring_bank_account_name'),
      hiring_bank_name: getString('hiring_bank_name'),
      hiring_bank_branch: getString('hiring_bank_branch'),
      hiring_bank_account_number: getString('hiring_bank_account_number'),
      hiring_bank_swift_code: getString('hiring_bank_swift_code'),
      hiring_whatsapp_number: getString('hiring_whatsapp_number'),
      hiring_default_quotation_terms: getString('hiring_default_quotation_terms'),
      default_invoice_terms: getString('default_invoice_terms'),
      default_special_notes: getString('default_special_notes'),
      signature_url: signatureUrl || null,
      company_seal_url: companySealUrl || null,
      rate_usd: getString('rate_usd'),
      rate_eur: getString('rate_eur'),
      rate_gbp: getString('rate_gbp'),
      rate_aud: getString('rate_aud'),
      sms_gateway_enabled: formData.get('sms_gateway_enabled') === 'on',
      sms_gateway_provider: getString('sms_gateway_provider'),
      sms_sender_id: getString('sms_sender_id'),
      sms_api_url: getString('sms_api_url'),
      sms_api_key: getString('sms_api_key'),
    }

    try {
      const response = await fetch('/api/settings/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = (await response.json().catch(() => null)) as {
        success?: boolean
        error?: string
      } | null

      if (!response.ok || !data?.success) {
        setError(data?.error || `Failed to save settings (HTTP ${response.status}).`)
        return
      }

      setSaved(true)
      router.refresh()
      setTimeout(() => setSaved(false), 3000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred while saving settings.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Company Information */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">Company Information</h2>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2">
            <FormField
              label="Company Name"
              name="company_name"
              defaultValue={initialValues?.company_name}
              placeholder="Thennakoon Tours (Pvt) Ltd"
            />
          </div>
          <div className="md:col-span-2">
            <FormField
              label="Address"
              name="address"
              defaultValue={initialValues?.address}
              placeholder="No. 146/5A, Dutugemunu Street, Caldera Gardens, Kohuwala."
            />
          </div>
          <FormField
            label="Primary Phone"
            name="phone_primary"
            defaultValue={initialValues?.phone_primary}
            placeholder="+94 112 823 723"
            type="tel"
          />
          <FormField
            label="Secondary Phone"
            name="phone_secondary"
            defaultValue={initialValues?.phone_secondary}
            placeholder="+94 777 273 820"
            type="tel"
          />
          <FormField
            label="WhatsApp Number"
            name="whatsapp_number"
            defaultValue={initialValues?.whatsapp_number}
            placeholder="+94 777 474 938"
            type="tel"
          />
          <FormField
            label="Fleet Manager WhatsApp (Alerts)"
            name="fleet_manager_whatsapp"
            defaultValue={initialValues?.fleet_manager_whatsapp}
            placeholder="+94 777 474 938"
            type="tel"
          />
          <FormField
            label="Email"
            name="email"
            defaultValue={initialValues?.email}
            placeholder="info@thennakoontours.com"
            type="email"
          />
          <FormField
            label="Website"
            name="website"
            defaultValue={initialValues?.website}
            placeholder="thennakoontours.com"
          />
        </div>
      </div>

      {/* Numbering Settings (Administration -> Numbering Settings -> Invoice) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Invoice Numbering Settings</h2>
              <p className="text-[11px] text-slate-500">
                Continuous +1 sequence ({invPrefix}-{colomboYear}-000001). Year rollover updates only {colomboYear} → {colomboYear + 1} without resetting numbers.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20 flex items-center gap-1">
            <Hash size={12} />
            Next: {invNextNo}
          </span>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <FormField
            label="Invoice Prefix"
            name="invoice_prefix"
            defaultValue={invPrefix}
            placeholder="INV"
          />
          <FormField
            label="Sequence Start"
            name="starting_number"
            defaultValue="000001"
            readOnly
          />
          <FormField
            label="Next Number (Auto)"
            name="next_number"
            defaultValue={invNextNo}
            readOnly
          />
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Allow Manual Editing
            </label>
            <select
              name="allow_manual_edit"
              defaultValue={invoiceCounter?.allow_manual_edit !== false ? 'true' : 'false'}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors"
            >
              <option value="true">Enabled (Authorized Users)</option>
              <option value="false">Disabled (Auto Only)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Default Document Terms & Special Notes */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">Default Document Terms & Special Notes</h2>
            <p className="text-[11px] text-slate-500">Configure default terms and notes pre-filled on new invoices and quotations.</p>
          </div>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Default Special Notes (Customer PDF)
            </label>
            <textarea
              name="default_special_notes"
              rows={3}
              defaultValue={initialValues?.default_special_notes ?? COMPANY_CONFIG.defaultInvoiceSpecialNotes}
              placeholder="A grace period of two (2) days will be allowed..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Default Invoice Terms & Conditions (Customer PDF)
            </label>
            <textarea
              name="default_invoice_terms"
              rows={3}
              defaultValue={
                initialValues?.default_invoice_terms && !initialValues.default_invoice_terms.includes('Payment due upon receipt')
                  ? initialValues.default_invoice_terms
                  : COMPANY_CONFIG.defaultInvoiceImportantTerms
              }
              placeholder="Please find the account details below. Kindly ensure..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors"
            />
          </div>
        </div>
      </div>

      {/* Digital Signature (E-Signature) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Digital Signature (E-Signature)</h2>
              <p className="text-[11px] text-slate-500">Official company stamp or authorized digital signature embedded on PDFs.</p>
            </div>
          </div>
          {signatureUrl && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
              Active Signature Loaded
            </span>
          )}
        </div>
        <div className="p-6 space-y-4">
          <input type="hidden" name="signature_url" value={signatureUrl || ''} />

          <div className="flex flex-col sm:flex-row items-start gap-6">
            {/* Signature Preview Box */}
            <div className="w-full sm:w-64 h-32 bg-slate-50 dark:bg-slate-950 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-center p-3 relative overflow-hidden group">
              {signatureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signatureUrl}
                  alt="Digital Signature"
                  className="max-h-full max-w-full object-contain filter dark:invert-0"
                />
              ) : (
                <div className="text-center text-slate-400">
                  <p className="text-xs font-bold">No Signature Image</p>
                  <p className="text-[10px]">PNG with transparent background recommended</p>
                </div>
              )}
            </div>

            <div className="space-y-3 flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Upload Signature Image (PNG / JPG)
                </label>
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/jpg, image/webp"
                  onChange={handleSignatureUpload}
                  className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-amber-400 file:text-slate-950 hover:file:bg-amber-500 cursor-pointer"
                />
              </div>

              {signatureUrl && (
                <button
                  type="button"
                  onClick={() => setSignatureUrl(null)}
                  className="text-xs font-bold text-rose-500 hover:text-rose-600 transition-colors"
                >
                  Remove Signature
                </button>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                This signature will be embedded above the <strong>PREPARED BY:</strong> section on all generated invoices, receipts, quotations, and agreements.
              </p>
            </div>
          </div>

          {/* Official Company Seal / Rubber Stamp */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <input type="hidden" name="company_seal_url" value={companySealUrl || ''} />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stamp size={15} className="text-amber-500" />
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                    Official Company Seal / Rubber Stamp (Optional)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Rendered beside staff signatures on Agreement Extension Letters & official correspondence.
                  </p>
                </div>
              </div>
              {companySealUrl && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                  Seal Active
                </span>
              )}
            </div>

            {sealStatus && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  sealStatus.type === 'success'
                    ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                    : 'bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400'
                }`}
              >
                {sealStatus.type === 'success' ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
                <span>{sealStatus.text}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-start gap-6">
              <div className="w-full sm:w-44 h-32 bg-slate-50 dark:bg-slate-950 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-center p-3 overflow-hidden">
                {sealPreview || companySealUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sealPreview || companySealUrl || ''}
                    alt="Company Seal"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="text-center text-slate-400">
                    <p className="text-xs font-bold">No Seal Image</p>
                    <p className="text-[10px]">Transparent PNG recommended</p>
                  </div>
                )}
              </div>

              <div className="space-y-3 flex-1">
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/jpg, image/webp"
                  onChange={handleSealFileChange}
                  className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-amber-400 file:text-slate-950 hover:file:bg-amber-500 cursor-pointer"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSealUpload}
                    disabled={!sealFile || sealUploading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                  >
                    {sealUploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    <span>{sealUploading ? 'Uploading Seal...' : 'Upload & Save Company Seal'}</span>
                  </button>
                  {companySealUrl && (
                    <button
                      type="button"
                      onClick={handleSealRemove}
                      disabled={sealUploading}
                      className="text-xs font-bold text-rose-500 hover:text-rose-600 cursor-pointer"
                    >
                      Remove Seal
                    </button>
                  )}
                </div>
                {sealUploadProgress && (
                  <UploadProgressPanel
                    progress={sealUploadProgress}
                    onCancel={() => sealAbortRef.current?.abort()}
                    compact
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* System Preferences */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
          <h2 className="font-bold text-slate-900 dark:text-white text-sm">System Preferences</h2>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Default Currency
            </label>
            <select
              name="currency"
              defaultValue={initialValues?.currency ?? 'LKR'}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors"
            >
              <option value="LKR">LKR — Sri Lankan Rupee</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="AUD">AUD — Australian Dollar</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Timezone
            </label>
            <select
              name="timezone"
              defaultValue={initialValues?.timezone ?? 'Asia/Colombo'}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400 transition-colors"
            >
              <option value="Asia/Colombo">Asia/Colombo (GMT+5:30)</option>
              <option value="UTC">UTC (GMT+0)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Multi-Currency & Default Exchange Rates */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Currency & Exchange Rates (vs LKR)</h2>
              <p className="text-[11px] text-slate-500">Configure default benchmark exchange rates for foreign currency quotations, bookings, and invoices.</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            Base Currency: LKR
          </span>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>USD (US Dollar)</span>
                <span className="text-[10px] text-amber-500 font-mono font-bold">$</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-400 font-bold">1 USD =</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name="rate_usd"
                  defaultValue={initialValues?.default_exchange_rates?.USD ?? 300}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg pl-18 pr-12 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-400 transition-colors"
                />
                <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">LKR</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>EUR (Euro)</span>
                <span className="text-[10px] text-amber-500 font-mono font-bold">€</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-400 font-bold">1 EUR =</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name="rate_eur"
                  defaultValue={initialValues?.default_exchange_rates?.EUR ?? 325}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg pl-18 pr-12 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-400 transition-colors"
                />
                <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">LKR</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>GBP (British Pound)</span>
                <span className="text-[10px] text-amber-500 font-mono font-bold">£</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-400 font-bold">1 GBP =</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name="rate_gbp"
                  defaultValue={initialValues?.default_exchange_rates?.GBP ?? 380}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg pl-18 pr-12 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-400 transition-colors"
                />
                <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">LKR</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                <span>AUD (Australian Dollar)</span>
                <span className="text-[10px] text-amber-500 font-mono font-bold">A$</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-400 font-bold">1 AUD =</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name="rate_aud"
                  defaultValue={initialValues?.default_exchange_rates?.AUD ?? 195}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg pl-18 pr-12 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-400 transition-colors"
                />
                <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">LKR</span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Note: These exchange rates serve as default rates when drafting new quotations, bookings, and invoices in foreign currencies. You can adjust the exact spot exchange rate on each individual document during creation.
          </p>
        </div>
      </div>

      {/* Document Prefixes & Live System Numbering Preview */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Document Prefixes &amp; System Numbering Preview</h2>
              <p className="text-[11px] text-slate-500">
                Strict +1 continuous numbering (Sri Lanka Year {colomboYear}) with zero gaps and year-only rollover.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
            Asia/Colombo Year: {colomboYear} → {colomboYear + 1} Continuous
          </span>
        </div>
        <div className="p-6 space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-3">
              Rent-a-Car Division (Self-Drive) Prefixes
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FormField
                label="Quotation Prefix"
                name="quotation_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.quotation_prefix, 'QT')}
                placeholder="QT"
              />
              <FormField
                label="Booking Prefix"
                name="booking_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.booking_prefix, 'BK')}
                placeholder="BK"
              />
              <FormField
                label="Receipt Prefix"
                name="receipt_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.receipt_prefix, 'RCPT')}
                placeholder="RCPT"
              />
              <FormField
                label="Agreement Prefix"
                name="agreement_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.agreement_prefix, 'AGR')}
                placeholder="AGR"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-3">
              Hiring (With Driver / Tours) Division Prefixes &amp; Bank Defaults
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FormField
                label="Hiring Quotation Prefix"
                name="hiring_quotation_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.hiring_quotation_prefix, 'W/D')}
                placeholder="W/D"
              />
              <FormField
                label="Hiring Quotation Start #"
                name="hiring_quotation_start_number"
                type="number"
                defaultValue={String(initialValues?.hiring_quotation_start_number ?? 8120)}
                placeholder="8120"
              />
              <FormField
                label="Hiring Booking Prefix"
                name="hiring_booking_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.hiring_booking_prefix, 'HBK')}
                placeholder="HBK"
              />
              <FormField
                label="Hiring Invoice Prefix"
                name="hiring_invoice_prefix"
                defaultValue={hInvPrefix}
                placeholder="HINV"
              />
              <FormField
                label="Hiring Receipt Prefix"
                name="hiring_receipt_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.hiring_receipt_prefix, 'HRCPT')}
                placeholder="HRCPT"
              />
              <FormField
                label="Hiring Agreement Prefix"
                name="hiring_agreement_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.hiring_agreement_prefix, 'HAGR')}
                placeholder="HAGR"
              />
              <FormField
                label="Hiring Expense Prefix"
                name="hiring_expense_prefix"
                defaultValue={normalizeNumberPrefix(initialValues?.hiring_expense_prefix, 'HEXP')}
                placeholder="HEXP"
              />
              <FormField
                label="Hiring Payment Slip WhatsApp"
                name="hiring_whatsapp_number"
                defaultValue={initialValues?.hiring_whatsapp_number ?? '+94 777273820'}
                placeholder="+94 777273820"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mt-4">
              <FormField
                label="Hiring Bank Account Name"
                name="hiring_bank_account_name"
                defaultValue={initialValues?.hiring_bank_account_name ?? 'Thennakoon Tours (Pvt) Ltd'}
                placeholder="Thennakoon Tours (Pvt) Ltd"
              />
              <FormField
                label="Hiring Bank Name"
                name="hiring_bank_name"
                defaultValue={initialValues?.hiring_bank_name ?? 'Nations Trust Bank'}
                placeholder="Nations Trust Bank"
              />
              <FormField
                label="Hiring Bank Branch"
                name="hiring_bank_branch"
                defaultValue={initialValues?.hiring_bank_branch ?? 'Nugegoda'}
                placeholder="Nugegoda"
              />
              <FormField
                label="Hiring Bank Account #"
                name="hiring_bank_account_number"
                defaultValue={initialValues?.hiring_bank_account_number ?? '100530013843'}
                placeholder="100530013843"
              />
              <FormField
                label="Hiring SWIFT Code"
                name="hiring_bank_swift_code"
                defaultValue={initialValues?.hiring_bank_swift_code ?? 'NTBCLKLX'}
                placeholder="NTBCLKLX"
              />
            </div>

            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Default Hiring (W/D) Quotation Terms (One Clause Per Line)
              </label>
              <textarea
                name="hiring_default_quotation_terms"
                rows={4}
                defaultValue={
                  initialValues?.hiring_default_quotation_terms ??
                  `Above rates are With Driver & Fuel.\nRate given to the itinerary given. If changing the itinerary prices subjected to change.\nKilometers will be calculated garage to garage basis. (Nugegoda)\nAll Vehicles are fully insured.\nIn case of a break-down a substitute vehicle will be provided Island-Wide 24 Hours.\nAbove rates are excluding Tax, Highway, Paging, parking and entrance fee.\nAbove rates subject to change prevailing fuel fluctuations.\nResponsible, Professional & well-mannered English speaking Drivers.\nThis quotation valid 24 hours only\nExtra mileage and extra hours should be settled at the end of the hire.\nFull payment required to settle before the hire\nWhatsApp the payment slip to +94 777273820 as the reference.`
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-xs focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
              Live Next Sequential Numbers — Rent-a-Car &amp; Hiring (Year {colomboYear} • Zero Skips)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {[
                { label: 'Rent-a-Car Quotation #', val: effectivePreviews.quotationNumber },
                { label: 'Rent-a-Car Booking #', val: effectivePreviews.bookingNumber },
                { label: 'Rent-a-Car Invoice #', val: effectivePreviews.invoiceNumber },
                { label: 'Rent-a-Car Receipt #', val: effectivePreviews.receiptNumber },
                { label: 'Rent-a-Car Agreement #', val: effectivePreviews.agreementNumber },
                { label: 'Hiring Quotation #', val: effectivePreviews.hiringQuotationNumber, hiring: true },
                { label: 'Hiring Booking #', val: effectivePreviews.hiringBookingNumber, hiring: true },
                { label: 'Hiring Invoice #', val: effectivePreviews.hiringInvoiceNumber, hiring: true },
                { label: 'Hiring Receipt #', val: effectivePreviews.hiringReceiptNumber, hiring: true },
                { label: 'Hiring Agreement #', val: effectivePreviews.hiringAgreementNumber, hiring: true },
                { label: 'Hiring Expense #', val: effectivePreviews.hiringExpenseNumber, hiring: true },
                { label: 'Owner Agreement #', val: effectivePreviews.ownerAgreementNumber },
                { label: 'Expense Voucher #', val: effectivePreviews.expenseNumber },
                { label: 'Next Lead #', val: effectivePreviews.leadNumber },
                { label: 'Maintenance #', val: effectivePreviews.maintenanceNumber },
                { label: 'Inspection #', val: effectivePreviews.inspectionNumber },
                { label: 'Customer Code', val: effectivePreviews.customerCode },
                { label: 'Vehicle Code', val: effectivePreviews.vehicleCode },
                { label: 'Driver Code', val: effectivePreviews.driverCode },
                { label: 'Owner Code', val: effectivePreviews.ownerCode },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`rounded-lg border px-3 py-2 ${
                    'hiring' in item && item.hiring
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/40'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                    {item.label}
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                    {item.val}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              Year-Only Rollover Policy: When the Sri Lanka calendar year changes from {colomboYear} to {colomboYear + 1}, only the year segment updates while sequential counters continue +1 (e.g. {invPrefix}-{colomboYear}-000084 → {invPrefix}-{colomboYear + 1}-000085, {hInvPrefix}-{colomboYear}-000012 → {hInvPrefix}-{colomboYear + 1}-000013).
            </p>
          </div>
        </div>
      </div>

      {/* SMS Gateway Settings */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-2 h-5 bg-amber-400 rounded-full"></div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">SMS Gateway API Configuration</h2>
              <p className="text-[11px] text-slate-500">Optional live gateway API credentials for automated &amp; bulk SMS dispatch.</p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              name="sms_gateway_enabled"
              defaultChecked={Boolean(initialValues?.sms_gateway_enabled)}
              className="rounded border-slate-300 text-amber-500"
            />
            <span>Enable Live Gateway</span>
          </label>
        </div>
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              SMS Provider
            </label>
            <select
              name="sms_gateway_provider"
              defaultValue={initialValues?.sms_gateway_provider || 'custom_http'}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
            >
              <option value="dialog_bizsms">Dialog BizSMS</option>
              <option value="mobitel">Mobitel mSpace SMS</option>
              <option value="notify_lk">Notify.lk Gateway</option>
              <option value="twilio">Twilio Programmable SMS</option>
              <option value="custom_http">Custom HTTP JSON Webhook</option>
            </select>
          </div>
          <FormField
            label="Sender ID / Mask"
            name="sms_sender_id"
            defaultValue={initialValues?.sms_sender_id || 'Thennakoon'}
            placeholder="Thennakoon"
          />
          <FormField
            label="SMS API Endpoint URL"
            name="sms_api_url"
            defaultValue={initialValues?.sms_api_url}
            placeholder="https://app.notify.lk/api/v1/send"
          />
          <FormField
            label="SMS API Key / Token"
            name="sms_api_key"
            type="password"
            defaultValue={initialValues?.sms_api_key}
            placeholder="Enter provider API key / bearer token"
          />
        </div>
      </div>

      {/* Error / Success messages */}
      {error && (
        <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-semibold">
          {error}
        </div>
      )}
      {saved && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg text-xs font-semibold flex items-center gap-2">
          <CheckCircle size={14} />
          Company and Numbering settings saved successfully.
        </div>
      )}

      {/* Submit */}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={loading}
          className="bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm py-2.5 px-6 rounded-lg flex items-center gap-2 cursor-pointer shadow-sm hover:shadow-amber-400/20 transition-all disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save size={16} />
              Save Settings
            </>
          )}
        </button>
      </div>
    </form>
  )
}
