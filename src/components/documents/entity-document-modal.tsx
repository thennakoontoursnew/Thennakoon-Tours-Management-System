'use client'

import { useState, useRef } from 'react'
import {
  FileCheck,
  X,
  AlertTriangle,
  Upload,
  FileText,
  Trash2,
  Cloud,
  Image as ImageIcon,
} from 'lucide-react'
import {
  getDocumentOptionsForEntity,
  isImageDocument,
  isSupportedDocumentFile,
  MAX_DOCUMENT_FILE_BYTES,
  type DocumentEntityType,
} from '@/lib/documents/document-types'
import {
  buildSingleFileBatchProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import { toast } from '@/components/ui/app-toast'

interface EntityDocumentModalProps {
  isOpen: boolean
  entityType: DocumentEntityType
  entityId: string
  entityLabel?: string
  onClose: () => void
  onSuccess?: () => void
  defaultDocumentType?: string
  showProviderField?: boolean
  requireFile?: boolean
}

const ENTITY_TITLES: Record<DocumentEntityType, { title: string; subtitle: string; pcloudBase: string }> = {
  customer: {
    title: 'Add Customer Verification Document',
    subtitle: 'NIC, Passport, License, Water/Electricity Utility Bills -> Supabase & pCloud',
    pcloudBase: '/Thennakoon_Tours_System/Customers',
  },
  owner: {
    title: 'Add Vehicle Owner Document',
    subtitle: 'Owner NIC, Utility Bills, Bank/Tax Proof, Vehicle CR -> Supabase & pCloud',
    pcloudBase: '/Thennakoon_Tours_System/Owners',
  },
  vehicle: {
    title: 'Add Vehicle Compliance Document',
    subtitle: 'Insurance, Revenue License, Emission Test, CR, Utility Bills -> Supabase & pCloud',
    pcloudBase: '/Thennakoon_Tours_System/Vehicles',
  },
  driver: {
    title: 'Add Driver Compliance Document',
    subtitle: 'Driving License, NIC, Police Clearance, Utility Bills -> Supabase & pCloud',
    pcloudBase: '/Thennakoon_Tours_System/Drivers',
  },
}

export function EntityDocumentModal({
  isOpen,
  entityType,
  entityId,
  entityLabel,
  onClose,
  onSuccess,
  defaultDocumentType,
  showProviderField = false,
  requireFile = false,
}: EntityDocumentModalProps) {
  const options = getDocumentOptionsForEntity(entityType)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [docType, setDocType] = useState(defaultDocumentType || options[0]?.value || 'other')
  const [docNumber, setDocNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [provider, setProvider] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  if (!isOpen) return null

  const meta = ENTITY_TITLES[entityType]

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    setSelectedFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleClose = () => {
    if (loading) return
    setErrorMsg(null)
    onClose()
  }

  const acceptFile = (file: File | null | undefined) => {
    setErrorMsg(null)
    if (!file) return
    if (!isSupportedDocumentFile(file)) {
      setErrorMsg('Unsupported format. Please upload JPG, PNG, WEBP, HEIC, or PDF files.')
      return
    }
    if (file.size > MAX_DOCUMENT_FILE_BYTES) {
      setErrorMsg('File exceeds maximum 10 MB size limit.')
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setSelectedFile(file)
    if (isImageDocument(file.name, file.type)) {
      setPreviewUrl(URL.createObjectURL(file))
    } else {
      setPreviewUrl(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (requireFile && !selectedFile) {
      setErrorMsg('Please attach a valid image or PDF document file.')
      return
    }
    if (entityType === 'vehicle' && !expiryDate && !selectedFile) {
      setErrorMsg('Please specify an Expiry Date or attach a document file.')
      return
    }
    if (issueDate && expiryDate && expiryDate < issueDate) {
      setErrorMsg('Expiry Date cannot be earlier than Issue Date.')
      return
    }

    setLoading(true)
    setUploadProgress(null)
    const controller = new AbortController()
    abortControllerRef.current = controller
    const syncLabel = `${meta.pcloudBase.split('/').pop() || 'Entity'} pCloud`
    try {
      const fd = new FormData()
      fd.append('entityType', entityType)
      fd.append('entityId', entityId)
      fd.append('document_type', docType)
      if (docNumber.trim()) fd.append('document_number', docNumber.trim())
      if (issueDate) fd.append('issue_date', issueDate)
      if (expiryDate) fd.append('expiry_date', expiryDate)
      if (provider.trim()) fd.append('provider', provider.trim())
      if (notes.trim()) fd.append('notes', notes.trim())
      if (selectedFile) {
        fd.append('file', selectedFile)
        setUploadProgress(
          buildSingleFileBatchProgress(
            selectedFile,
            { loadedBytes: 0, totalBytes: selectedFile.size, percent: 0, phase: 'uploading' },
            syncLabel
          )
        )
      }

      const res = await uploadFormDataWithProgress<{ pcloudSynced?: boolean }>('/api/documents', fd, {
        method: 'POST',
        signal: controller.signal,
        hasCloudSync: Boolean(selectedFile),
        onProgress: selectedFile
          ? (evt) => {
              setUploadProgress(buildSingleFileBatchProgress(selectedFile, evt, syncLabel))
            }
          : undefined,
      })

      if (!res.ok) {
        const errMsg = res.error || 'Failed to save document record.'
        if (selectedFile) {
          setUploadProgress(
            buildSingleFileBatchProgress(
              selectedFile,
              {
                loadedBytes: 0,
                totalBytes: selectedFile.size,
                percent: 0,
                phase: 'error',
                error: errMsg,
              },
              syncLabel
            )
          )
        }
        setErrorMsg(errMsg)
        toast.error(errMsg)
        return
      }

      const payload = res.data
      if (payload?.warning && typeof payload.warning === 'string') {
        toast.info(payload.warning)
      } else if (payload?.pcloudSynced) {
        toast.success('Document saved & backed up to entity pCloud folder.')
      } else {
        toast.success('Document record saved.')
      }

      setDocNumber('')
      setIssueDate('')
      setExpiryDate('')
      setProvider('')
      setNotes('')
      setUploadProgress(null)
      clearSelectedFile()
      onSuccess?.()
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error uploading document.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      abortControllerRef.current = null
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full my-6 overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500">
              <FileCheck size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {meta.title}
                {entityLabel ? ` — ${entityLabel}` : ''}
              </h2>
              <p className="text-[11px] text-slate-400">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Document Type <span className="text-rose-500">*</span>
            </label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
            >
              {options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Document Number
              </label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="e.g. B1234567 / Account Ref"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>

            {showProviderField && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Issuing Provider / Insurer
                </label>
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder="e.g. Ceylinco / LECO / NWSDB"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Issue / Billing Date
              </label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Expiry Date {entityType === 'vehicle' && !selectedFile ? '*' : '(Optional)'}
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Drag & Drop File Uploader with Preview */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Upload Document / Photo Scan (JPG, PNG, WEBP, HEIC, PDF · Max 10 MB){' '}
              {requireFile && <span className="text-rose-500">*</span>}
            </label>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                acceptFile(e.dataTransfer.files?.[0])
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-4 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-purple-500 bg-purple-500/10'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-850 hover:border-purple-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                onChange={(e) => acceptFile(e.target.files?.[0])}
                className="hidden"
              />
              {!selectedFile ? (
                <div className="space-y-1">
                  <Upload size={20} className="mx-auto text-purple-500" />
                  <p className="font-bold text-slate-700 dark:text-slate-200">
                    Click to choose file or drag &amp; drop here
                  </p>
                  <p className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
                    <Cloud size={11} />
                    <span>Automatically synced to {meta.pcloudBase}/</span>
                  </p>
                </div>
              ) : (
                <div
                  className="flex items-center justify-between gap-3 text-left"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewUrl}
                        alt="Document preview"
                        className="w-14 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-purple-500/10 text-purple-500 flex items-center justify-center shrink-0">
                        {isImageDocument(selectedFile.name, selectedFile.type) ? (
                          <ImageIcon size={20} />
                        ) : (
                          <FileText size={20} />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 dark:text-slate-200 truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {(selectedFile.size / 1024).toFixed(1)} KB · Ready to upload &amp; sync
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    title="Remove file"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record verification notes, address on utility bill, or license classes..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
            />
          </div>

          {uploadProgress && (
            <UploadProgressPanel
              progress={uploadProgress}
              onCancel={() => abortControllerRef.current?.abort()}
              compact
            />
          )}

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Uploading & Saving...' : 'Save Document Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
