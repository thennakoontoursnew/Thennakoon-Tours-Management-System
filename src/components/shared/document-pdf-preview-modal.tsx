'use client'

import { useEffect } from 'react'
import { Download, ExternalLink, Eye, FileText, Loader2, Save, X } from 'lucide-react'

interface DocumentPdfPreviewModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string
  badgeText?: string
  blobUrl: string | null
  filename?: string
  isGenerating?: boolean
  error?: string | null
  onSaveNow?: () => void
  saveNowLabel?: string
  isSaving?: boolean
}

/**
 * Full-screen in-memory PDF preview modal matching corporate letterhead output
 * without persisting anything to Supabase or pCloud until the user confirms Save.
 */
export function DocumentPdfPreviewModal({
  isOpen,
  onClose,
  title,
  subtitle,
  badgeText = 'DRAFT PREVIEW — NOT SAVED',
  blobUrl,
  filename = 'Document-Preview.pdf',
  isGenerating = false,
  error = null,
  onSaveNow,
  saveNowLabel = 'Save Now',
  isSaving = false,
}: DocumentPdfPreviewModalProps) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleDownload = () => {
    if (!blobUrl) return
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {title}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  {badgeText}
                </span>
              </div>
              {subtitle && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {blobUrl && (
              <>
                <button
                  type="button"
                  onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink size={13} />
                  <span className="hidden sm:inline">Open Tab</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} />
                  <span className="hidden sm:inline">Download</span>
                </button>
              </>
            )}

            {onSaveNow && (
              <button
                type="button"
                onClick={onSaveNow}
                disabled={isSaving || isGenerating}
                className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                <span>{isSaving ? 'Saving...' : saveNowLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Preview Body */}
        <div className="flex-1 bg-slate-200/70 dark:bg-slate-950 relative overflow-hidden">
          {isGenerating ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 size={28} className="animate-spin text-amber-500" />
              <div className="text-xs font-bold">Rendering corporate letterhead PDF preview...</div>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-2">
              <Eye size={28} className="text-rose-500" />
              <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                Could not generate preview
              </div>
              <p className="text-xs text-slate-500 max-w-md">{error}</p>
            </div>
          ) : blobUrl ? (
            <iframe
              src={`${blobUrl}#toolbar=1&navpanes=0`}
              title={title}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
              No PDF data available.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
