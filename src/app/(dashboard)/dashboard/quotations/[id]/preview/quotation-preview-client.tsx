'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Download,
  Share2,
  Loader2,
  AlertCircle,
  Printer,
  FileText,
  Eye,
} from 'lucide-react'
import {
  fetchFullQuotationForPdf,
  type FullQuotationBundle,
} from '@/lib/documents/client-document-actions'
import { normalizeCommercialDocument } from '@/lib/documents/commercial-letterhead-utils'
import { CommercialDocumentSheet } from '@/components/documents/commercial-document-sheet'
import { HiringQuotationSheet } from '@/components/documents/hiring-quotation-sheet'
import { isHiringQuotationDocument } from '@/lib/divisions/hiring-quotation-defaults'
import { generateQuotationPDF } from '@/lib/documents/quotation-pdf'
import {
  archiveBlobToPcloudInBackground,
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'
import { buildWhatsAppQuotationUrl } from '@/lib/utils/formatters'
import { toast } from '@/components/ui/app-toast'

function buildQuotationFilename(quotation: FullQuotationBundle['quotation'] | null): string {
  if (!quotation) return 'QT-10001.pdf'
  const qNum = quotation.quotation_number ? String(quotation.quotation_number).trim().toUpperCase() : ''
  if (qNum) {
    return `${qNum.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`
  }
  return `QT-${quotation.id.slice(0, 5).toUpperCase()}.pdf`
}

export function QuotationPreviewClient({ quotationId }: { quotationId: string }) {
  const [bundle, setBundle] = useState<FullQuotationBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'document' | 'pdf'>('document')
  const [renderError, setRenderError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null

    async function loadData() {
      try {
        const res = await fetchFullQuotationForPdf(quotationId)
        if (!active) return
        setBundle(res)

        const pdfFilename = buildQuotationFilename(res.quotation)
        if (typeof document !== 'undefined') {
          document.title = pdfFilename
        }

        const pdfDoc = await generateQuotationPDF(res.quotation, res.companySettings)
        const rawBlob = pdfDoc.output('blob')
        const pdfBlob = new Blob([rawBlob], { type: 'application/pdf' })
        objectUrl = URL.createObjectURL(pdfBlob)
        if (active) {
          setPdfUrl(objectUrl)
        } else {
          URL.revokeObjectURL(objectUrl)
        }
      } catch (err: unknown) {
        if (!active) return
        console.error('Error generating quotation preview:', err)
        setRenderError(
          err instanceof Error ? err.message : 'Unable to generate quotation preview.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    loadData()

    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [quotationId])

  const triggerDownload = async () => {
    if (!bundle?.quotation) return null
    const filename = buildQuotationFilename(bundle.quotation)
    const archiveFilename = buildPcloudPdfFilename(
      'Quotation',
      typeof bundle.quotation.quotation_number === 'string'
        ? bundle.quotation.quotation_number
        : filename,
      bundle.quotation.id
    )
    if (pdfUrl) {
      const a = document.createElement('a')
      a.href = pdfUrl
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      void fetch(pdfUrl)
        .then((r) => r.blob())
        .then((blob) =>
          archiveBlobToPcloudInBackground({
            blob,
            filename: archiveFilename,
            category: 'Quotations',
            businessDivision:
              (bundle.quotation as { business_division?: string | null }).business_division ||
              'rent_a_car',
            logDownload: true,
            entityId: bundle.quotation.id,
            referenceCode: bundle.quotation.quotation_number || filename,
          })
        )
        .catch((err: unknown) => {
          toast.error(
            err instanceof Error ? err.message : 'Failed to prepare quotation PDF for pCloud archive.'
          )
        })
    } else {
      const pdfDoc = await generateQuotationPDF(bundle.quotation, bundle.companySettings)
      pdfDoc.save(filename)
      archiveJsPdfInBackground(pdfDoc, {
        filename: archiveFilename,
        category: 'Quotations',
        businessDivision:
          (bundle.quotation as { business_division?: string | null }).business_division ||
          'rent_a_car',
        logDownload: true,
        entityId: bundle.quotation.id,
        referenceCode: bundle.quotation.quotation_number || filename,
      })
    }
    return filename
  }

  const handleDownload = async () => {
    if (!bundle?.quotation || downloading) return
    setDownloading(true)
    try {
      const filename = await triggerDownload()
      if (filename) toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      console.error('Download PDF Error:', err)
      toast.error(err instanceof Error ? err.message : 'Failed to download PDF.')
    } finally {
      setDownloading(false)
    }
  }

  const handleDownloadAndWhatsAppShare = async () => {
    if (!bundle?.quotation || sharing) return
    setSharing(true)
    try {
      await triggerDownload()
      const companyName =
        bundle.quotation.company_name_snapshot ||
        (typeof bundle.companySettings?.company_name === 'string'
          ? bundle.companySettings.company_name
          : 'Thennakoon Tours')
      const waUrl = buildWhatsAppQuotationUrl(bundle.quotation, companyName)
      if (!waUrl.includes('text=')) {
        throw new Error('WhatsApp URL validation failed: missing text= parameter')
      }
      window.open(waUrl, '_blank')
    } catch (err: unknown) {
      console.error('WhatsApp PDF Share Error:', err)
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to generate PDF for WhatsApp. Please try downloading directly.'
      )
    } finally {
      setSharing(false)
    }
  }

  const handlePrint = () => {
    if (viewMode !== 'document') {
      setViewMode('document')
      setTimeout(() => window.print(), 100)
      return
    }
    window.print()
  }

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3">
        <Loader2 size={32} className="mx-auto text-amber-500 animate-spin" />
        <p className="text-xs font-bold text-slate-500">Generating Official Quotation Document...</p>
      </div>
    )
  }

  if (renderError || !bundle?.quotation) {
    return (
      <div className="p-8 max-w-md mx-auto my-12 text-center space-y-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
        <AlertCircle size={32} className="mx-auto text-rose-500" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {renderError || 'Quotation not found.'}
        </h2>
        <Link
          href="/dashboard/quotations"
          className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
        >
          Back to Quotations List
        </Link>
      </div>
    )
  }

  const quotation = bundle.quotation
  const isHiringTemplate = isHiringQuotationDocument({
    businessDivision:
      typeof quotation.business_division === 'string' ? quotation.business_division : null,
    quotationNumber: quotation.quotation_number,
    configuredHiringPrefix:
      typeof bundle.companySettings?.hiring_quotation_prefix === 'string'
        ? bundle.companySettings.hiring_quotation_prefix
        : null,
  })
  const normalizedDoc = isHiringTemplate
    ? null
    : normalizeCommercialDocument({
        kind: 'quotation',
        record: quotation,
        companySettings: bundle.companySettings,
      })

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-12">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Page Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print app-shell-ui">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/quotations/${quotation.id}`}
            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Official Quotation ({quotation.quotation_number})
            </h1>
            <p className="text-xs text-slate-500">
              Unified Thennakoon Tours A4 letterhead preview, print &amp; PDF export.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('document')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'document'
                  ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Eye size={13} />
              <span>Letterhead View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pdf')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'pdf'
                  ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileText size={13} />
              <span>PDF Embed</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAndWhatsAppShare}
            disabled={sharing}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
          >
            {sharing ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
            <span>Download &amp; WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="px-4 py-2 bg-amber-400 text-slate-950 font-bold rounded-xl text-xs hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* WhatsApp Baseline Explanation Banner */}
      <div className="bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 p-3 rounded-xl text-xs flex items-center gap-2 font-medium no-print app-shell-ui">
        <AlertCircle size={15} className="shrink-0 text-amber-500" />
        <span>
          WhatsApp Web cannot attach files automatically. Clicking Download &amp; WhatsApp saves
          the PDF first so you can attach it in WhatsApp.
        </span>
      </div>

      {/* Soft Slate Document Container */}
      {viewMode === 'document' ? (
        <div className="rounded-2xl bg-slate-200/70 dark:bg-slate-900/75 border border-slate-300/80 dark:border-slate-800 p-3 sm:p-6 md:p-8 print:bg-white print:border-0 print:p-0 print:rounded-none">
          {isHiringTemplate || !normalizedDoc ? (
            <HiringQuotationSheet
              quotation={quotation}
              companySettings={bundle.companySettings}
            />
          ) : (
            <CommercialDocumentSheet document={normalizedDoc} />
          )}
        </div>
      ) : (
        <div className="bg-slate-800 p-2 rounded-2xl border border-slate-700 shadow-xl overflow-hidden min-h-[700px] no-print app-shell-ui">
          {pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-[780px] rounded-xl bg-white"
              title="Quotation PDF"
            />
          ) : (
            <div className="p-12 text-center text-white text-xs">Failed to render PDF blob.</div>
          )}
        </div>
      )}
    </div>
  )
}
