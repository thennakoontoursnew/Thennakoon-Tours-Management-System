'use client'

import { useEffect, useState } from 'react'
import { Download, Loader2, Printer, X } from 'lucide-react'
import {
  OwnerAgreementDocument,
  type OwnerAgreementDocumentProps,
} from '@/components/agreements/owner-agreement-document'
import { buildLegalPrintPageCss } from '@/lib/agreements/legal-document-viewer'
import { toast } from '@/components/ui/app-toast'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'

export function OwnerAgreementPrintClient({
  agreement,
  owner,
  vehicles = [],
  companySettings = null,
}: OwnerAgreementDocumentProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        window.print()
      }
    }, 600)
    return () => clearTimeout(timer)
  }, [])

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print()
    }
  }

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    try {
      const { generateAgreementPDF } = await import('@/lib/documents/agreement-pdf')
      const doc = await generateAgreementPDF(
        { ...agreement, isOwner: true },
        companySettings
      )
      doc.save(`${agreement?.agreement_number || 'Owner'}-Owner-Agreement.pdf`)
      archiveJsPdfInBackground(doc, {
        filename: buildPcloudPdfFilename(
          'Owner-Agreement',
          agreement?.agreement_number,
          agreement?.id
        ),
        category: 'Agreements/Owner',
        logDownload: true,
        entityId: agreement?.id ? String(agreement.id) : undefined,
        referenceCode: agreement?.agreement_number || null,
      })
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate Owner Agreement PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleClose = () => {
    if (typeof window !== 'undefined') {
      window.close()
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 md:p-8 flex flex-col items-center print:p-0 print:bg-white print:text-black">
      {/* Strict Document-Only Legal Print CSS */}
      <style jsx global>{`
        @media print {
          ${buildLegalPrintPageCss(agreement?.agreement_number, 'legal')}
          html,
          body {
            background: white !important;
            color: #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          .no-print,
          .app-shell-ui {
            display: none !important;
          }
          .avoid-break,
          table {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          h1,
          h2,
          h3 {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }
        }
      `}</style>

      {/* FLOATING ACTION BAR FOR DEDICATED PRINT ROUTE (NO DASHBOARD LAYOUT) */}
      <div className="w-full max-w-[215.9mm] flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden no-print app-shell-ui bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg font-bold">
            {agreement?.agreement_number}
          </span>
          <span className="text-xs font-medium text-slate-600">
            Document-Only Legal Print View (8.5in × 14in)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold text-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            {downloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>{downloadingPdf ? 'Generating...' : 'Download Vector PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 cursor-pointer flex items-center gap-1.5 shadow-2xs"
          >
            <Printer size={14} />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 font-bold text-xs cursor-pointer flex items-center gap-1"
          >
            <X size={14} />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* PURE DOCUMENT CANVAS */}
      <OwnerAgreementDocument
        agreement={agreement}
        owner={owner}
        vehicles={vehicles}
        companySettings={companySettings}
      />
    </div>
  )
}
