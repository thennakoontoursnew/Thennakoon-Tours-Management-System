'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Download, Loader2, Printer, Lock } from 'lucide-react'
import { buildLegalPrintPageCss } from '@/lib/agreements/legal-document-viewer'
import type {
  AgreementExtensionListItem,
  ExtensionStaffProfile,
} from '@/components/agreements/agreement-extensions-panel'
import {
  AgreementExtensionsPanel,
  ExtendAgreementButton,
  ExtendedBadge,
} from '@/components/agreements/agreement-extensions-panel'
import { buildExtensionModalDefaults } from '@/lib/agreements/extension-defaults'
import {
  OwnerAgreementDocument,
  parseOwnerAgreementJson,
  type OwnerPreviewCompanySettings,
  type OwnerPreviewParty,
  type OwnerPreviewRecord,
  type OwnerPreviewVehicleEntry,
} from '@/components/agreements/owner-agreement-document'
import { toast } from '@/components/ui/app-toast'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'

interface OwnerAgreementPreviewClientProps {
  agreement: OwnerPreviewRecord
  owner?: OwnerPreviewParty | null
  vehicles?: OwnerPreviewVehicleEntry[]
  extensions?: AgreementExtensionListItem[]
  staffProfiles?: ExtensionStaffProfile[]
  currentUserId?: string | null
  companySettings?: OwnerPreviewCompanySettings | null
}

export function OwnerAgreementPreviewClient({
  agreement,
  owner,
  vehicles = [],
  extensions = [],
  staffProfiles = [],
  currentUserId = null,
  companySettings = null,
}: OwnerAgreementPreviewClientProps) {
  const safeAgreement: OwnerPreviewRecord =
    agreement && typeof agreement === 'object' ? agreement : { id: '' }
  const safeVehicles = Array.isArray(vehicles) ? vehicles : []
  const safeExtensions = Array.isArray(extensions) ? extensions : []
  const safeStaffProfiles = Array.isArray(staffProfiles) ? staffProfiles : []
  const data = parseOwnerAgreementJson(safeAgreement.agreement_data)
  const normalizedAgreement = {
    ...safeAgreement,
    agreement_data: data,
  }
  const rawFirstVehicle = safeVehicles?.[0]?.vehicle
  const firstCovered = (Array.isArray(rawFirstVehicle) ? rawFirstVehicle[0] : rawFirstVehicle) || {}
  const vehicleRegNo =
    data.vehicle?.registration_number || firstCovered?.registration_number || 'WP CBA-XXXX'

  const [downloadingPdf, setDownloadingPdf] = useState(false)

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${safeAgreement?.agreement_number || vehicleRegNo}-Owner-Agreement.pdf`
    }
  }, [safeAgreement?.agreement_number, vehicleRegNo])

  const handlePrint = () => {
    if (typeof window !== 'undefined' && safeAgreement.id) {
      window.open(`/print/owner-agreement/${safeAgreement.id}`, '_blank')
    }
  }

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    try {
      const { generateAgreementPDF } = await import('@/lib/documents/agreement-pdf')
      const doc = await generateAgreementPDF(
        { ...normalizedAgreement, isOwner: true },
        companySettings
      )
      const filename = `${safeAgreement?.agreement_number || vehicleRegNo}-Owner-Agreement.pdf`
      doc.save(filename)
      archiveJsPdfInBackground(doc, {
        filename: buildPcloudPdfFilename(
          'Owner-Agreement',
          safeAgreement?.agreement_number || vehicleRegNo,
          safeAgreement?.id
        ),
        category: 'Agreements/Owner',
        logDownload: true,
        entityId: safeAgreement?.id || null,
        referenceCode: safeAgreement?.agreement_number || vehicleRegNo,
      })
      toast.success('Owner Agreement PDF downloaded.')
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate Owner Agreement PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  const hasLockedSnapshot =
    (Array.isArray(safeAgreement.rendered_sections_snapshot) &&
      safeAgreement.rendered_sections_snapshot.length > 0) ||
    Boolean(safeAgreement.rendered_content_snapshot)

  const canExtend =
    safeAgreement.status !== 'draft' &&
    safeAgreement.status !== 'terminated' &&
    safeAgreement.status !== 'cancelled'

  const extensionDefaults = buildExtensionModalDefaults({
    agreementType: 'owner',
    agreement: normalizedAgreement,
    owner,
    vehicles: safeVehicles,
  })

  return (
    <div className="w-full max-w-6xl mx-auto rounded-2xl bg-slate-200/70 dark:bg-slate-900/75 border border-slate-300/80 dark:border-slate-800 p-3 sm:p-6 md:p-8 flex flex-col items-center print:p-0 print:bg-white print:border-0 print:rounded-none print:max-w-none">
      {/* Fallback Print CSS if user prints directly from dashboard route */}
      <style jsx global>{`
        @media print {
          ${buildLegalPrintPageCss(safeAgreement?.agreement_number, 'legal')}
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
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          h1,
          h2,
          h3 {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }
        }
      `}</style>

      {/* Top Interactive Toolbar (Hidden during print) */}
      <div className="w-full max-w-[215.9mm] flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 print:hidden no-print app-shell-ui">
        <Link
          href={`/dashboard/agreements/owner/${safeAgreement.id}`}
          className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 shadow-2xs transition-colors flex items-center gap-1.5 w-fit"
        >
          <ArrowLeft size={15} /> Back to Details
        </Link>
        <div className="flex flex-wrap items-center gap-2 justify-end">
          <span className="font-mono text-xs bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 px-2.5 py-1 rounded-lg font-bold">
            {safeAgreement.agreement_number}
          </span>
          <ExtendedBadge
            isExtended={safeAgreement.is_extended || safeExtensions.length > 0}
            count={safeExtensions.length}
          />
          {hasLockedSnapshot ? (
            <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30 flex items-center gap-1">
              <Lock size={11} /> Immutable Legal Snapshot Locked
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30">
              Official 10-Clause Legal Contract (Legal)
            </span>
          )}
          {canExtend && (
            <ExtendAgreementButton
              agreementType="owner"
              agreementId={safeAgreement.id}
              defaults={extensionDefaults}
              staffProfiles={safeStaffProfiles}
              currentUserId={currentUserId}
              variant="toolbar"
            />
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 shadow-2xs disabled:opacity-50"
          >
            {downloadingPdf ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs hover:bg-amber-300 transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
          >
            <Printer size={15} /> Print / Save as PDF
          </button>
        </div>
      </div>

      <div className="w-full max-w-[215.9mm] print:hidden no-print app-shell-ui">
        <AgreementExtensionsPanel
          agreementType="owner"
          agreementId={safeAgreement.id}
          isExtended={safeAgreement.is_extended}
          canExtend={canExtend}
          extensions={safeExtensions}
          defaults={extensionDefaults}
          staffProfiles={safeStaffProfiles}
          currentUserId={currentUserId}
          variant="banner"
        />
      </div>

      {/* Formal Legal Document Paper Container */}
      <OwnerAgreementDocument
        agreement={safeAgreement}
        owner={owner}
        vehicles={safeVehicles}
        companySettings={companySettings}
      />
    </div>
  )
}
