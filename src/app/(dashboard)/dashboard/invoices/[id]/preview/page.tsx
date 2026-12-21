'use client'

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import {
  fetchFullInvoiceForPdf,
  type FullInvoiceBundle,
} from '@/lib/documents/client-document-actions'
import { normalizeCommercialDocument } from '@/lib/documents/commercial-letterhead-utils'
import { CommercialDocumentSheet } from '@/components/documents/commercial-document-sheet'
import { generateInvoicePDF } from '@/lib/documents/invoice-pdf'
import {
  archiveBlobToPcloudInBackground,
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'
import {
  ArrowLeft,
  Download,
  Loader2,
  AlertTriangle,
  Printer,
  Eye,
  FileText,
} from 'lucide-react'
import { toast } from '@/components/ui/app-toast'

interface PageProps {
  params: Promise<{ id: string }>
}

export default function InvoicePreviewPage({ params }: PageProps) {
  const { id } = use(params)
  const [bundle, setBundle] = useState<FullInvoiceBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'document' | 'pdf'>('document')
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let active = true
    let blobUrl: string | null = null

    async function loadData() {
      try {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        if (!id || !uuidRegex.test(id)) {
          setErrorMsg('Invalid invoice ID format.')
          setLoading(false)
          return
        }

        const res = await fetchFullInvoiceForPdf(id)
        if (!active) return
        setBundle(res)

        const cleanDocNum =
          res.invoice.invoice_number || `INVOICE-${res.invoice.id.slice(0, 8)}`
        if (typeof document !== 'undefined') {
          document.title = `${cleanDocNum}.pdf`
        }

        const pdfDoc = await generateInvoicePDF(
          res.invoice,
          res.companySettings || undefined
        )
        const rawBlob = pdfDoc.output('blob')
        const pdfBlob = new Blob([rawBlob], { type: 'application/pdf' })
        blobUrl = URL.createObjectURL(pdfBlob)
        if (active) {
          setPdfBlobUrl(blobUrl)
        } else {
          URL.revokeObjectURL(blobUrl)
        }
      } catch (err: unknown) {
        if (!active) return
        console.error('INVOICE PREVIEW EXCEPTION', err)
        setErrorMsg(
          err instanceof Error ? err.message : 'An unexpected error occurred.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    loadData()

    return () => {
      active = false
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl)
      }
    }
  }, [id])

  const handleDownload = async () => {
    if (!bundle?.invoice || downloading) return
    setDownloading(true)
    try {
      const cleanDocNum =
        bundle.invoice.invoice_number || `INVOICE-${bundle.invoice.id.slice(0, 8)}`
      const filename = `${cleanDocNum}.pdf`
      const archiveFilename = buildPcloudPdfFilename(
        'Invoice',
        String(cleanDocNum),
        bundle.invoice.id
      )
      if (pdfBlobUrl) {
        const a = document.createElement('a')
        a.href = pdfBlobUrl
        a.download = filename
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        void fetch(pdfBlobUrl)
          .then((r) => r.blob())
          .then((blob) =>
            archiveBlobToPcloudInBackground({
              blob,
              filename: archiveFilename,
              category: 'Invoices',
              businessDivision:
                (bundle.invoice as { business_division?: string | null }).business_division ||
                'rent_a_car',
              logDownload: true,
              entityId: String(bundle.invoice.id || id),
              referenceCode: bundle.invoice.invoice_number || filename,
            })
          )
          .catch((err: unknown) => {
            toast.error(
              err instanceof Error ? err.message : 'Failed to prepare invoice PDF for pCloud archive.'
            )
          })
      } else {
        const pdfDoc = await generateInvoicePDF(
          bundle.invoice,
          bundle.companySettings || undefined
        )
        pdfDoc.save(filename)
        archiveJsPdfInBackground(pdfDoc, {
          filename: archiveFilename,
          category: 'Invoices',
          businessDivision:
            (bundle.invoice as { business_division?: string | null }).business_division ||
            'rent_a_car',
          logDownload: true,
          entityId: String(bundle.invoice.id || id),
          referenceCode: bundle.invoice.invoice_number || filename,
        })
      }
      toast.success(`Downloaded ${filename}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to download PDF.')
    } finally {
      setDownloading(false)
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
        <p className="text-xs font-bold text-slate-500">
          Loading Official Commercial Invoice...
        </p>
      </div>
    )
  }

  if (errorMsg || !bundle?.invoice) {
    return (
      <div className="max-w-md mx-auto my-16 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-4 shadow-xl">
        <AlertTriangle size={36} className="mx-auto text-rose-500" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Invoice Data Missing
        </h2>
        <p className="text-xs text-slate-500">
          {errorMsg || 'The requested invoice data is missing or invalid.'}
        </p>
        <Link
          href="/dashboard/invoices"
          className="inline-block px-4 py-2 bg-amber-400 text-slate-950 font-bold rounded-xl text-xs hover:bg-amber-300 transition-all shadow-xs"
        >
          Back to Invoices
        </Link>
      </div>
    )
  }

  const invoice = bundle.invoice
  const normalizedDoc = normalizeCommercialDocument({
    kind: 'invoice',
    record: invoice,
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

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print app-shell-ui">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/invoices/${invoice.id}`}
            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Commercial Invoice ({invoice.invoice_number})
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
            onClick={handleDownload}
            disabled={downloading}
            className="px-4 py-2 bg-amber-400 text-slate-950 font-bold rounded-xl text-xs hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span>Download Invoice PDF</span>
          </button>
        </div>
      </div>

      {/* Unified Letterhead Document / PDF Embed Viewer */}
      {viewMode === 'document' ? (
        <div className="rounded-2xl bg-slate-200/70 dark:bg-slate-900/75 border border-slate-300/80 dark:border-slate-800 p-3 sm:p-6 md:p-8 print:bg-white print:border-0 print:p-0 print:rounded-none">
          <CommercialDocumentSheet document={normalizedDoc} />
        </div>
      ) : (
        <div className="bg-slate-800 p-2 rounded-2xl border border-slate-700 shadow-xl overflow-hidden min-h-[700px] no-print app-shell-ui">
          {pdfBlobUrl ? (
            <iframe
              src={pdfBlobUrl}
              className="w-full h-[780px] rounded-xl bg-white"
              title="Invoice PDF Viewer"
            />
          ) : (
            <div className="p-12 text-center text-white text-xs">
              Failed to render PDF preview blob.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
