'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Eye, FileText, Loader2, Printer, X } from 'lucide-react'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  SAMPLE_PERMITTED_DRIVERS,
  getSampleTemplateVariables,
  isExtensionTemplateType,
  isOwnerTemplateType,
  resolveSampleTemplateSections,
  type CompanySettingsPreview,
  type SampleTemplateBranding,
} from '@/lib/agreements/template-sample-data'
import { LegalDocumentViewer } from '@/lib/agreements/legal-document-viewer'
import { ExtensionLetterContentRenderer } from '@/components/agreements/extension-letter-content-renderer'
import { downloadSampleTemplatePdf } from '@/lib/documents/sample-template-pdf'

interface TemplatePreviewModalProps {
  isOpen: boolean
  onClose: () => void
  documentType: string
  templateName?: string | null
  sections: AgreementSection[]
  branding?: SampleTemplateBranding
  companySettings?: CompanySettingsPreview | null
}

type PaperSizeOption = 'legal' | 'a4'

export function TemplatePreviewModal({
  isOpen,
  onClose,
  documentType,
  templateName,
  sections,
  branding,
  companySettings,
}: TemplatePreviewModalProps) {
  const normalizedType = documentType === 'rental_agreement' ? 'user_agreement' : documentType
  const isOwner = isOwnerTemplateType(normalizedType)
  const isExtension = isExtensionTemplateType(normalizedType)

  const [paperSizeOverride, setPaperSizeOverride] = useState<{
    type: string
    size: PaperSizeOption
  } | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const paperSize: PaperSizeOption =
    paperSizeOverride?.type === normalizedType
      ? paperSizeOverride.size
      : isExtension
      ? 'a4'
      : 'legal'

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const sampleVars = getSampleTemplateVariables(normalizedType, branding)
  const resolvedSections = resolveSampleTemplateSections(normalizedType, sections, branding)

  const handleDownloadPdf = async () => {
    setDownloading(true)
    setDownloadError(null)
    try {
      await downloadSampleTemplatePdf({
        documentType: normalizedType,
        sections,
        branding,
        companySettings,
      })
    } catch (err: unknown) {
      setDownloadError(err instanceof Error ? err.message : 'Failed to generate sample PDF.')
    } finally {
      setDownloading(false)
    }
  }

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print()
    }
  }

  const printPageSizeRule =
    paperSize === 'legal' ? 'size: legal portrait;' : 'size: A4 portrait;'
  const printPageMarginRule = isExtension ? 'margin: 0;' : 'margin: 16mm 18mm;'

  const screenSheetWidthClass =
    paperSize === 'legal'
      ? 'max-w-[215.9mm] min-h-[355.6mm]'
      : 'max-w-[210mm] min-h-[297mm]'

  const modalNode = (
    <div
      className="template-preview-portal fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Template Sample Preview"
    >
      <style jsx global>{`
        .rich-legal-content ul {
          list-style-type: disc;
          padding-left: 1.5rem;
          margin-left: 0;
        }
        .rich-legal-content ol {
          list-style-type: decimal;
          padding-left: 1.5rem;
          margin-left: 0;
        }
        .rich-legal-content ol[type="1"] {
          list-style-type: decimal !important;
        }
        .rich-legal-content ol[type="A" s] {
          list-style-type: upper-alpha !important;
        }
        .rich-legal-content ol[type="a" s] {
          list-style-type: lower-alpha !important;
        }
        .rich-legal-content ol[type="i" s] {
          list-style-type: lower-roman !important;
        }
        @media print {
          @page {
            ${printPageSizeRule}
            ${printPageMarginRule}
          }
          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          body > :not(.template-preview-portal) {
            display: none !important;
          }
          .template-preview-portal {
            position: static !important;
            inset: auto !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            background: #ffffff !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .template-preview-portal .no-print {
            display: none !important;
          }
          .template-preview-scroll {
            position: static !important;
            height: auto !important;
            overflow: visible !important;
            padding: 0 !important;
          }
          .template-sample-print-area {
            position: static !important;
            width: 100% !important;
            max-width: none !important;
            min-height: 0 !important;
            height: auto !important;
            margin: 0 !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
          }
          .template-sample-agreement-sheet {
            padding: 0 !important;
          }
          .template-sample-print-area h1,
          .template-sample-print-area h2,
          .template-sample-print-area h3 {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }
          .template-sample-print-area .avoid-break,
          .template-sample-print-area table {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .template-sample-print-area .rich-legal-content ul {
            list-style-type: disc !important;
            padding-left: 1.5rem !important;
            margin-left: 0 !important;
          }
          .template-sample-print-area .rich-legal-content ol {
            list-style-type: decimal !important;
            padding-left: 1.5rem !important;
            margin-left: 0 !important;
          }
          .template-sample-print-area .rich-legal-content ol[type="1"] {
            list-style-type: decimal !important;
          }
          .template-sample-print-area .rich-legal-content ol[type="A" s] {
            list-style-type: upper-alpha !important;
          }
          .template-sample-print-area .rich-legal-content ol[type="a" s] {
            list-style-type: lower-alpha !important;
          }
          .template-sample-print-area .rich-legal-content ol[type="i" s] {
            list-style-type: lower-roman !important;
          }
        }
      `}</style>

      {/* Modal Header Toolbar */}
      <div className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
            <FileText size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white truncate">
                {templateName || 'Document Template'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-400/40">
                Sample Preview
              </span>
            </div>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Eye size={11} className="text-amber-400 shrink-0" />
              <span>
                Continuous {paperSize === 'legal' ? 'Legal (8.5" × 14")' : 'A4'} layout with Sri Lankan sample merge tags (unsaved edits included)
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Paper Size Toggle */}
          <div
            role="group"
            aria-label="Paper size"
            className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => setPaperSizeOverride({ type: normalizedType, size: 'legal' })}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                paperSize === 'legal'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Legal (8.5&quot;×14&quot;)
            </button>
            <button
              type="button"
              onClick={() => setPaperSizeOverride({ type: normalizedType, size: 'a4' })}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                paperSize === 'a4'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              A4
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="px-3.5 py-2 rounded-xl text-xs font-black bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>{downloading ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Preview Modal"
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="mx-auto mt-3 px-4 py-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-xs text-rose-200 max-w-2xl no-print">
          {downloadError}
        </div>
      )}

      {/* Continuous Scrollable Document Canvas (No fixed heights or clipping overlays) */}
      <div className="template-preview-scroll flex-1 overflow-y-auto py-6 px-4 sm:px-6">
        {isExtension ? (
          <div
            className={`template-sample-print-area relative w-full ${screenSheetWidthClass} h-auto mx-auto bg-white text-slate-900 shadow-2xl rounded-sm overflow-visible`}
          >
            <img
              src={branding?.letterheadUrl || '/documents/thennakoon-tours-letterhead.png'}
              alt="Thennakoon Tours Official Letterhead"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            />
            <div
              className="relative z-10"
              style={{
                padding: '44mm 18mm 46mm 18mm',
                fontFamily: 'Georgia, Cambria, "Times New Roman", Times, serif',
              }}
            >
              <div className="flex justify-end mb-2 no-print">
                <span className="px-2.5 py-0.5 rounded bg-amber-100 border border-amber-400 font-sans text-[9px] font-black uppercase tracking-wider text-amber-800">
                  Sample Preview
                </span>
              </div>

              <ExtensionLetterContentRenderer sections={resolvedSections} />

              <div className="mt-6 grid grid-cols-2 gap-12 font-sans text-slate-900 avoid-break">
                <div className="flex flex-col">
                  <p className="text-[11px] text-slate-600 font-medium">Issued For &amp; On Behalf of</p>
                  <p className="text-[12px] font-bold text-slate-950">
                    {branding?.companyName || 'Thennakoon Tours (Pvt) Ltd'}
                  </p>
                  <div className="relative h-16 flex items-end my-1.5">
                    {branding?.officerSignatureUrl && (
                      <img
                        src={branding.officerSignatureUrl}
                        alt="Officer Signature"
                        className="h-14 max-w-[180px] object-contain object-left pb-0.5"
                      />
                    )}
                    {branding?.companySealUrl && (
                      <img
                        src={branding.companySealUrl}
                        alt="Official Company Seal"
                        className={`h-16 w-16 object-contain opacity-90 pointer-events-none select-none ${
                          branding?.officerSignatureUrl ? '-ml-3' : ''
                        }`}
                      />
                    )}
                  </div>
                  <div className="border-t border-dotted border-slate-500 pt-1.5">
                    <p className="text-[12px] font-bold text-slate-950">
                      {sampleVars.company_rep_name}
                    </p>
                    <p className="text-[11px] text-slate-600 font-medium capitalize">
                      {sampleVars.company_rep_designation}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col">
                  <p className="text-[11px] text-slate-600 font-medium">Acknowledged &amp; Accepted By</p>
                  <p className="text-[12px] font-bold text-slate-950">
                    {isOwner ? 'Vehicle Owner' : 'Customer / Authorized Signatory'}
                  </p>
                  <div className="h-16 my-1.5" />
                  <div className="border-t border-dotted border-slate-500 pt-1.5 space-y-0.5">
                    <p className="text-[12px] font-bold text-slate-950">
                      {sampleVars.recipient_name}
                    </p>
                    <p className="text-[11px] text-slate-600 font-medium">Signature</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`template-sample-print-area template-sample-agreement-sheet w-full ${screenSheetWidthClass} h-auto mx-auto bg-white text-slate-900 shadow-2xl rounded-sm px-[18mm] py-[16mm] space-y-6 text-[14.5px] leading-[1.6] text-justify font-serif`}
            style={{ fontFamily: 'Georgia, Cambria, "Times New Roman", Times, serif' }}
          >
            {/* Formal Company Header (Single continuous flow — no duplicate summary box) */}
            <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
              <div className="flex justify-end mb-1 no-print">
                <span className="px-2.5 py-0.5 rounded bg-amber-100 border border-amber-400 font-sans text-[9px] font-black uppercase tracking-wider text-amber-800">
                  Sample Preview
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-wide uppercase text-slate-900 font-sans [break-after:avoid] [page-break-after:avoid]">
                THENNAKOON TOURS (PRIVATE) LIMITED
              </h1>
              <p className="text-[10.5px] text-slate-600 font-sans">
                Company Registration No: <strong>PV 00312253</strong> • Registered under the Companies Act No. 07 of 2007
              </p>
              <p className="text-[10.5px] text-slate-600 font-sans">
                Registered Office: No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka.
              </p>
              <div className="pt-2.5 flex items-center justify-between text-[11.5px] font-sans text-slate-800 border-t border-slate-200 mt-2">
                <span className="font-bold uppercase tracking-wide">
                  {isOwner ? 'VEHICLE OWNER RENTAL AGREEMENT' : 'VEHICLE RENTAL AGREEMENT'}
                </span>
                <span className="font-mono font-bold">Ref: {sampleVars.agreement_number}</span>
              </div>
            </div>

            {/* Rendered Legal Sections */}
            <LegalDocumentViewer
              sections={resolvedSections}
              companyRepSignatureUrl={branding?.officerSignatureUrl}
              companySealUrl={branding?.companySealUrl}
              companyRepName={sampleVars.company_rep_name}
              recipientName={sampleVars.recipient_name}
              recipientRoleLabel={isOwner ? 'Signed by the VEHICLE OWNER' : 'Signed by THE LESSEE'}
              scheduleFallbackVars={!isOwner ? sampleVars : undefined}
              permittedDrivers={!isOwner ? SAMPLE_PERMITTED_DRIVERS : undefined}
            />
          </div>
        )}
      </div>
    </div>
  )

  return createPortal(modalNode, document.body)
}
