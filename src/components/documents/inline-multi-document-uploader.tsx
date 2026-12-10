'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  getDocumentOptionsForEntity,
  getDocumentTypeLabel,
  isImageDocument,
  isSupportedDocumentFile,
  MAX_DOCUMENT_FILE_BYTES,
  type DocumentEntityType,
} from '@/lib/documents/document-types'
import {
  guessDocumentTypeFromFilename,
  type ExistingEntityDocumentSummary,
  type QueuedEntityDocument,
} from '@/lib/documents/inline-upload-client'
import type { BatchUploadProgressState } from '@/lib/api/upload-with-progress'
import { InlineItemProgressBar, UploadProgressPanel } from '@/components/shared/upload-progress-panel'
import { SyncPcloudDocumentsButton } from '@/components/documents/sync-pcloud-documents-button'

interface PresetButton {
  value: string
  shortLabel: string
}

const ENTITY_QUICK_PRESETS: Record<'vehicle' | 'driver' | 'owner', PresetButton[]> = {
  vehicle: [
    { value: 'insurance', shortLabel: '+ Insurance' },
    { value: 'revenue_license', shortLabel: '+ Revenue License' },
    { value: 'emission_test', shortLabel: '+ Emission Test' },
    { value: 'registration', shortLabel: '+ Vehicle Reg (CR)' },
    { value: 'fitness_certificate', shortLabel: '+ Fitness Cert' },
    { value: 'lease_finance', shortLabel: '+ Lease / Finance' },
    { value: 'other', shortLabel: '+ Other Doc' },
  ],
  driver: [
    { value: 'driving_license_front', shortLabel: '+ License Front' },
    { value: 'driving_license_back', shortLabel: '+ License Back' },
    { value: 'nic_front', shortLabel: '+ NIC Front' },
    { value: 'nic_back', shortLabel: '+ NIC Back' },
    { value: 'police_clearance', shortLabel: '+ Police Clearance' },
    { value: 'medical_certificate', shortLabel: '+ Medical Cert' },
    { value: 'profile_photo', shortLabel: '+ Driver Photo' },
    { value: 'water_bill', shortLabel: '+ Water Bill' },
    { value: 'electricity_bill', shortLabel: '+ Electricity Bill' },
  ],
  owner: [
    { value: 'nic_front', shortLabel: '+ NIC Front' },
    { value: 'nic_back', shortLabel: '+ NIC Back' },
    { value: 'passport', shortLabel: '+ Passport' },
    { value: 'water_bill', shortLabel: '+ Water Bill' },
    { value: 'electricity_bill', shortLabel: '+ Electricity Bill' },
    { value: 'company_registration', shortLabel: '+ Company BR' },
    { value: 'authorization_letter', shortLabel: '+ Authorization Letter' },
    { value: 'owner_agreement_copy', shortLabel: '+ Signed Agreement' },
  ],
}

const ENTITY_PCLOUD_FOLDERS: Record<'vehicle' | 'driver' | 'owner', string> = {
  vehicle: '/Thennakoon_Tours_System/Vehicles',
  driver: '/Thennakoon_Tours_System/Drivers',
  owner: '/Thennakoon_Tours_System/Owners',
}

interface InlineMultiDocumentUploaderProps {
  entityType: 'vehicle' | 'driver' | 'owner'
  entityId?: string
  queuedDocs: QueuedEntityDocument[]
  onChange: React.Dispatch<React.SetStateAction<QueuedEntityDocument[]>>
  entityFolderPreview?: string
  existingDocuments?: ExistingEntityDocumentSummary[]
  defaultFallbackExpiries?: Partial<Record<string, string>>
  showProviderField?: boolean
  title?: string
  subtitle?: string
  compact?: boolean
  uploadProgress?: BatchUploadProgressState | null
  onCancelUpload?: () => void
}

function sanitizePreviewSegment(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[<>:"/\\|?*\s]+/g, '_').replace(/_+/g, '_')
  return cleaned.replace(/^_+|_+$/g, '') || '<ID>'
}

export function InlineMultiDocumentUploader({
  entityType,
  entityId,
  queuedDocs,
  onChange,
  entityFolderPreview,
  existingDocuments = [],
  defaultFallbackExpiries,
  showProviderField = false,
  title,
  subtitle,
  compact = false,
  uploadProgress = null,
  onCancelUpload,
}: InlineMultiDocumentUploaderProps) {
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [defaultDropType, setDefaultDropType] = useState<string>(
    ENTITY_QUICK_PRESETS[entityType][0]?.value || 'other'
  )

  const dropInputRef = useRef<HTMLInputElement>(null)
  const slotInputRef = useRef<HTMLInputElement>(null)
  const pendingSlotTypeRef = useRef<string>(ENTITY_QUICK_PRESETS[entityType][0]?.value || 'other')
  const queuedRef = useRef<QueuedEntityDocument[]>(queuedDocs)

  useEffect(() => {
    queuedRef.current = queuedDocs
  }, [queuedDocs])

  // Revoke any remaining preview URLs when the form unmounts
  useEffect(() => {
    return () => {
      for (const item of queuedRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      }
    }
  }, [])

  const orderedOptions = useMemo(() => {
    const allOptions = getDocumentOptionsForEntity(entityType as DocumentEntityType)
    const priorityOrder = ENTITY_QUICK_PRESETS[entityType].map((p) => p.value)
    return [...allOptions].sort((a, b) => {
      const idxA = priorityOrder.indexOf(a.value)
      const idxB = priorityOrder.indexOf(b.value)
      if (idxA !== -1 && idxB !== -1) return idxA - idxB
      if (idxA !== -1) return -1
      if (idxB !== -1) return 1
      return a.label.localeCompare(b.label)
    })
  }, [entityType])

  const presets = ENTITY_QUICK_PRESETS[entityType]
  const pcloudFolderDisplay = `${ENTITY_PCLOUD_FOLDERS[entityType]}/${sanitizePreviewSegment(entityFolderPreview)}`

  const enqueueFiles = (fileList: FileList | File[] | null | undefined, explicitType?: string) => {
    setValidationError(null)
    if (!fileList || fileList.length === 0) return

    const files = Array.from(fileList)
    const accepted: QueuedEntityDocument[] = []
    const rejected: string[] = []

    for (const file of files) {
      if (!isSupportedDocumentFile(file)) {
        rejected.push(`${file.name} (unsupported format — use JPG, PNG, WEBP, HEIC, or PDF)`)
        continue
      }
      if (file.size > MAX_DOCUMENT_FILE_BYTES) {
        rejected.push(`${file.name} (exceeds 10 MB limit)`)
        continue
      }

      const resolvedType =
        explicitType || guessDocumentTypeFromFilename(entityType, file.name, defaultDropType)
      const previewUrl = isImageDocument(file.name, file.type) ? URL.createObjectURL(file) : null
      const matchedFallbackExpiry = defaultFallbackExpiries?.[resolvedType] || ''

      accepted.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl,
        document_type: resolvedType,
        document_number: '',
        issue_date: '',
        expiry_date: matchedFallbackExpiry,
        provider: '',
        notes: '',
      })
    }

    if (rejected.length > 0) {
      setValidationError(`Skipped: ${rejected.join('; ')}`)
    }

    if (accepted.length > 0) {
      onChange((prev) => [...prev, ...accepted])
    }
  }

  const triggerSlotPicker = (docType: string) => {
    pendingSlotTypeRef.current = docType
    if (slotInputRef.current) {
      slotInputRef.current.value = ''
      slotInputRef.current.click()
    }
  }

  const updateItem = (localId: string, patch: Partial<QueuedEntityDocument>) => {
    onChange((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item
        const updated = { ...item, ...patch }
        if (patch.document_type && !item.expiry_date && defaultFallbackExpiries?.[patch.document_type]) {
          updated.expiry_date = defaultFallbackExpiries[patch.document_type] || ''
        }
        return updated
      })
    )
  }

  const removeItem = (localId: string) => {
    onChange((prev) => {
      const target = prev.find((i) => i.localId === localId)
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl)
      }
      return prev.filter((i) => i.localId !== localId)
    })
  }

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/40 ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      {/* Header & Destination */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Upload size={14} className="text-amber-500" />
            <span>
              {title ||
                (entityType === 'vehicle'
                  ? 'Attach Vehicle Compliance Documents & Photos (Multi-Upload)'
                  : entityType === 'driver'
                  ? 'Attach Driver Verification Documents & Photo (Multi-Upload)'
                  : 'Owner Verification & Utility Documents (Multi-Upload)')}
            </span>
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {subtitle ||
              'JPG, PNG, WEBP, HEIC or PDF up to 10 MB each. Automatically stored in Supabase & synced to your pCloud folder on save.'}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-600 dark:text-slate-300 shrink-0 max-w-full overflow-hidden">
          <Cloud size={12} className="text-purple-500 shrink-0" />
          <span className="truncate">{pcloudFolderDisplay}/</span>
        </div>
      </div>

      {/* Quick-Attach Type Pills */}
      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => {
          const attachedCount = queuedDocs.filter((q) => q.document_type === preset.value).length
          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => triggerSlotPicker(preset.value)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                attachedCount > 0
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400'
              }`}
            >
              {attachedCount > 0 ? <CheckCircle2 size={12} /> : <Plus size={12} />}
              <span>{preset.shortLabel.replace(/^\+\s*/, '')}</span>
              {attachedCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[9px] font-black">
                  {attachedCount}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Hidden input for Quick-Attach buttons */}
      <input
        ref={slotInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
        onChange={(e) => {
          enqueueFiles(e.target.files, pendingSlotTypeRef.current)
          e.target.value = ''
        }}
        className="hidden"
      />

      {/* Validation Warning */}
      {validationError && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Multi-File Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          enqueueFiles(e.dataTransfer.files)
        }}
        className={`border-2 border-dashed rounded-xl p-4 transition-colors ${
          isDragging
            ? 'border-amber-500 bg-amber-500/10'
            : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-amber-400'
        }`}
      >
        <input
          ref={dropInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
          onChange={(e) => {
            enqueueFiles(e.target.files)
            e.target.value = ''
          }}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => dropInputRef.current?.click()}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Upload size={18} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Drop multiple images / PDFs here or click to browse
              </p>
              <p className="text-[10px] text-slate-400">
                Supports batch upload · Auto-detects document type from filename or uses selected default
              </p>
            </div>
          </button>

          <div
            className="flex items-center gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-[10px] font-bold text-slate-400">Default:</span>
            <select
              value={defaultDropType}
              onChange={(e) => setDefaultDropType(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
            >
              {orderedOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Staged Queue List */}
      {queuedDocs.length > 0 && (
        <div className="space-y-2.5">
          {uploadProgress && (
            <UploadProgressPanel
              progress={uploadProgress}
              onCancel={onCancelUpload}
              compact
            />
          )}

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Ready to Upload &amp; Sync ({queuedDocs.length} file{queuedDocs.length === 1 ? '' : 's'})
            </span>
            <button
              type="button"
              disabled={Boolean(uploadProgress && uploadProgress.phase !== 'done' && uploadProgress.phase !== 'error')}
              onClick={() => {
                for (const item of queuedDocs) {
                  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
                }
                onChange([])
              }}
              className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer disabled:opacity-40"
            >
              Clear Queue
            </button>
          </div>

          <div className="space-y-2">
            {queuedDocs.map((item) => {
              const itemProg = uploadProgress?.itemStates[item.localId]
              return (
              <div
                key={item.localId}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start gap-3 shadow-2xs"
              >
                {/* Live Thumbnail / PDF Icon */}
                {item.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-purple-500/10 text-purple-500 flex flex-col items-center justify-center shrink-0 border border-purple-500/20">
                    {isImageDocument(item.file.name, item.file.type) ? (
                      <ImageIcon size={20} />
                    ) : (
                      <FileText size={20} />
                    )}
                    <span className="text-[9px] font-bold uppercase mt-0.5">
                      {(item.file.name.split('.').pop() || 'DOC').slice(0, 4)}
                    </span>
                  </div>
                )}

                {/* Controls */}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.file.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {item.file.size >= 1024 * 1024
                          ? `${(item.file.size / (1024 * 1024)).toFixed(2)} MB`
                          : `${Math.max(1, Math.round(item.file.size / 1024))} KB`}{' '}
                        · Will sync to{' '}
                        <span className="font-mono text-purple-600 dark:text-purple-400">
                          {item.document_type}_{item.file.name}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(itemProg && (itemProg.phase === 'uploading' || itemProg.phase === 'syncing_pcloud'))}
                      onClick={() => removeItem(item.localId)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0 disabled:opacity-40"
                      title="Remove from upload queue"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Document Type *
                      </label>
                      <select
                        value={item.document_type}
                        onChange={(e) => updateItem(item.localId, { document_type: e.target.value })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-900 dark:text-white"
                      >
                        {orderedOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Doc / Policy No (Optional)
                      </label>
                      <input
                        type="text"
                        value={item.document_number}
                        onChange={(e) => updateItem(item.localId, { document_number: e.target.value })}
                        placeholder="e.g. Policy / Ref #"
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        Expiry Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={item.expiry_date}
                        onChange={(e) => updateItem(item.localId, { expiry_date: e.target.value })}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {showProviderField && (
                    <div>
                      <input
                        type="text"
                        value={item.provider}
                        onChange={(e) => updateItem(item.localId, { provider: e.target.value })}
                        placeholder="Issuing Company / Provider (e.g. Ceylinco Insurance / DMT)"
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <InlineItemProgressBar item={itemProg} syncLabel="Synced to pCloud ✓" />
                </div>
              </div>
            )
            })}
          </div>
        </div>
      )}

      {/* Existing Saved Documents (shown on Edit forms) */}
      {(existingDocuments.length > 0 || Boolean(entityId)) && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Previously Uploaded Documents ({existingDocuments.length})
            </span>
            {entityId && (
              <SyncPcloudDocumentsButton
                entityType={entityType}
                entityId={entityId}
                compact
              />
            )}
          </div>
          {existingDocuments.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {existingDocuments.map((doc) => {
              const url =
                doc.file_url ||
                doc.public_url ||
                (doc.pcloud_path
                  ? `/api/pcloud/file?path=${encodeURIComponent(doc.pcloud_path)}${
                      doc.file_name ? `&name=${encodeURIComponent(doc.file_name)}` : ''
                    }`
                  : null)
              const isImg = isImageDocument(doc.file_name || url, null)
              return (
                <div
                  key={doc.id}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {url && isImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={url}
                        alt={doc.file_name || doc.document_type}
                        className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0">
                        <FileText size={15} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 dark:text-slate-200 truncate">
                        {getDocumentTypeLabel(doc.document_type)}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {doc.file_name || (doc.expiry_date ? `Exp: ${doc.expiry_date}` : 'Saved')}
                      </p>
                    </div>
                  </div>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-amber-500/10 shrink-0"
                      title="Open document in new tab"
                    >
                      <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              )
            })}
          </div>
          )}
        </div>
      )}
    </div>
  )
}
