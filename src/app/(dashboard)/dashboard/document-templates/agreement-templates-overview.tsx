'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  CalendarPlus,
  Download,
  Edit3,
  Eye,
  FileCheck,
  FileSignature,
  FileText,
  Loader2,
} from 'lucide-react'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import type {
  CompanySettingsPreview,
  SampleTemplateBranding,
} from '@/lib/agreements/template-sample-data'
import { downloadSampleTemplatePdf } from '@/lib/documents/sample-template-pdf'
import { TemplatePreviewModal } from '@/components/templates/TemplatePreviewModal'

export interface AgreementTemplateOverviewItem {
  id?: string
  document_type: string
  display_name?: string | null
  title?: string | null
  sections_json?: AgreementSection[] | null
  updated_at?: string | null
}

interface AgreementTemplatesOverviewProps {
  templates: AgreementTemplateOverviewItem[]
  activeType: string
  branding: SampleTemplateBranding
  companySettings?: CompanySettingsPreview | null
}

const TEMPLATE_META: Record<
  string,
  { label: string; unitLabel: string; accentClass: string; icon: typeof FileText }
> = {
  user_agreement: {
    label: 'User Agreement',
    unitLabel: 'clauses',
    accentClass: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20',
    icon: FileCheck,
  },
  owner_agreement: {
    label: 'Owner Agreement',
    unitLabel: 'clauses',
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
    icon: FileText,
  },
  user_extension_letter: {
    label: 'User Extension Letter',
    unitLabel: 'sections',
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    icon: CalendarPlus,
  },
  owner_extension_letter: {
    label: 'Owner Extension Letter',
    unitLabel: 'sections',
    accentClass: 'text-violet-600 dark:text-violet-400 bg-violet-500/10 border-violet-500/20',
    icon: FileSignature,
  },
}

export function AgreementTemplatesOverview({
  templates,
  activeType,
  branding,
  companySettings,
}: AgreementTemplatesOverviewProps) {
  const [previewTarget, setPreviewTarget] = useState<AgreementTemplateOverviewItem | null>(null)
  const [downloadingType, setDownloadingType] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleQuickDownload = async (tmpl: AgreementTemplateOverviewItem) => {
    setDownloadingType(tmpl.document_type)
    setErrorMsg(null)
    try {
      await downloadSampleTemplatePdf({
        documentType: tmpl.document_type,
        sections: Array.isArray(tmpl.sections_json) ? tmpl.sections_json : [],
        branding,
        companySettings,
      })
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate sample PDF.')
    } finally {
      setDownloadingType(null)
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Quick A4 Preview &amp; Sample PDF Export
        </span>
        {errorMsg && (
          <span className="text-xs font-semibold text-rose-500">{errorMsg}</span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {templates.map((tmpl) => {
          const meta = TEMPLATE_META[tmpl.document_type] || TEMPLATE_META.user_agreement
          const Icon = meta.icon
          const sectionCount = Array.isArray(tmpl.sections_json) ? tmpl.sections_json.length : 0
          const isActive = activeType === tmpl.document_type
          const isDownloading = downloadingType === tmpl.document_type

          return (
            <div
              key={tmpl.document_type}
              className={`rounded-2xl border p-3.5 transition-all flex flex-col justify-between gap-3 ${
                isActive
                  ? 'bg-amber-400/5 border-amber-400/60 dark:border-amber-400/50 shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wide ${meta.accentClass}`}
                  >
                    <Icon size={12} />
                    <span>{meta.label}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {sectionCount} {meta.unitLabel}
                  </span>
                </div>

                <Link
                  href={`/dashboard/document-templates?type=${tmpl.document_type}`}
                  className="block text-xs font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400 truncate transition-colors"
                  title={tmpl.display_name || meta.label}
                >
                  {tmpl.display_name || meta.label}
                </Link>
              </div>

              <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewTarget(tmpl)}
                  title={`Preview ${meta.label} with sample data`}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <Eye size={13} className="text-amber-500 shrink-0" />
                  <span>Preview</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleQuickDownload(tmpl)}
                  disabled={isDownloading}
                  title={`Download Sample PDF for ${meta.label}`}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isDownloading ? (
                    <Loader2 size={13} className="animate-spin shrink-0" />
                  ) : (
                    <Download size={13} className="shrink-0" />
                  )}
                  <span>{isDownloading ? 'PDF...' : 'Download PDF'}</span>
                </button>

                <Link
                  href={`/dashboard/document-templates?type=${tmpl.document_type}`}
                  title={`Edit ${meta.label}`}
                  className={`p-1.5 rounded-lg border text-[11px] font-bold transition-colors flex items-center justify-center ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Edit3 size={13} />
                </Link>
              </div>
            </div>
          )
        })}
      </div>

      {previewTarget && (
        <TemplatePreviewModal
          isOpen={Boolean(previewTarget)}
          onClose={() => setPreviewTarget(null)}
          documentType={previewTarget.document_type}
          templateName={
            previewTarget.display_name ||
            TEMPLATE_META[previewTarget.document_type]?.label ||
            previewTarget.document_type
          }
          sections={Array.isArray(previewTarget.sections_json) ? previewTarget.sections_json : []}
          branding={branding}
          companySettings={companySettings}
        />
      )}
    </div>
  )
}
