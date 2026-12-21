'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FileText,
  Printer,
  Download,
  Loader2,
  Edit3,
  History,
  ShieldAlert,
  AlertTriangle,
  X,
  CheckCircle2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'
import {
  USER_AGREEMENT_PREAMBLE,
  USER_AGREEMENT_CLAUSES,
  USER_AGREEMENT_SCHEDULE_TITLE,
  USER_AGREEMENT_DECLARATION,
  USER_AGREEMENT_COMPANY_REG_NO,
  USER_AGREEMENT_VERSION,
  calculateRentalPeriodDisplay,
  RentalPeriodResult,
  LegalClause,
} from '@/lib/agreements/templates/user-agreement-v1'
import { UserAgreementFormData, validateUserAgreementData } from '@/lib/agreements/user-agreement-service'
import { amendUserAgreementAction } from '@/app/(dashboard)/dashboard/agreements/user-agreement-actions'
import {
  AgreementLetterheadHeader,
  LegalDocumentViewer,
  UserExecutionSignatoryStrip,
  buildLegalPrintPageCss,
} from '@/lib/agreements/legal-document-viewer'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  buildMileageTemplateVariables,
  replaceResidualMileageTagsInSections,
  replaceResidualMileageTagsInText,
  replaceSigningLocationInSections,
  replaceSigningLocationInText,
} from '@/lib/agreements/template-renderer'
import {
  DEFAULT_LESSOR_BRANCH_ADDRESS,
  buildUserScheduleTemplateVariables,
  formatPickupWindow,
  formatScheduleOrdinalDay,
  normalizePermittedDrivers,
  resolveAgreementPermittedDrivers,
  resolveUserAgreementExecutionBlock,
  type PermittedDriver,
} from '@/lib/agreements/schedule-utils'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import { WitnessesEditorPanel, type WitnessesFormGroup } from '@/components/agreements/witnesses-editor-panel'
import {
  formatMonthName,
  formatOrdinalDay,
  formatYearOnly,
} from '@/lib/utils/formatters'
import {
  AgreementExtensionsPanel,
  ExtendAgreementButton,
  ExtendedBadge,
} from '@/components/agreements/agreement-extensions-panel'
import { buildExtensionModalDefaults } from '@/lib/agreements/extension-defaults'
import { toast } from '@/components/ui/app-toast'

interface UserAgreementPreviewClientProps {
  agreement: any
  isV1: boolean
  booking?: any
  customer?: any
  vehicle?: any
  companySettings?: any
  versionHistory?: any[]
  extensions?: any[]
  staffProfiles?: any[]
  currentUserId?: string | null
}

function formatDateSafe(val: any): string {
  if (!val) return '........................'
  try {
    const d = new Date(val)
    if (isNaN(d.getTime())) return '........................'
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch (_) {
    return '........................'
  }
}

function formatDateLegal(val: any): string {
  if (!val) return '........................'
  try {
    const d = new Date(val)
    if (isNaN(d.getTime())) return '........................'
    const day = d.getDate()
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    const month = months[d.getMonth()]
    const year = d.getFullYear()

    let suffix = 'th'
    if (day % 10 === 1 && day !== 11) suffix = 'st'
    else if (day % 10 === 2 && day !== 12) suffix = 'nd'
    else if (day % 10 === 3 && day !== 13) suffix = 'rd'

    return `${day}${suffix} day of ${month} ${year}`
  } catch {
    return '........................'
  }
}

function formatNumberSafe(val: any): string {
  const num = Number(val ?? 0)
  if (isNaN(num)) return '0.00'
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function UserAgreementPreviewClient({
  agreement,
  isV1,
  booking,
  customer,
  vehicle,
  companySettings,
  versionHistory = [],
  extensions = [],
  staffProfiles = [],
  currentUserId = null,
}: UserAgreementPreviewClientProps) {
  const router = useRouter()
  const [showAmendModal, setShowAmendModal] = useState(false)
  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [selectedVersion, setSelectedVersion] = useState<any>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  const activeAgreementData = selectedVersion
    ? {
        ...agreement,
        version_number: selectedVersion.version_number,
        lessee_snapshot: selectedVersion.lessee_snapshot || agreement.lessee_snapshot,
        vehicle_snapshot: selectedVersion.vehicle_snapshot || agreement.vehicle_snapshot,
        rental_snapshot: selectedVersion.rental_snapshot || agreement.rental_snapshot,
        agreement_variables_snapshot: selectedVersion.agreement_variables_snapshot || agreement.agreement_variables_snapshot,
        nominated_drivers: selectedVersion.nominated_drivers ?? agreement.nominated_drivers,
        nominated_drivers_snapshot: selectedVersion.nominated_drivers_snapshot || agreement.nominated_drivers_snapshot,
        witnesses_snapshot: selectedVersion.witnesses_snapshot || agreement.witnesses_snapshot,
        lessor_representative_snapshot: selectedVersion.lessor_representative_snapshot || agreement.lessor_representative_snapshot,
        lessor_officer_id: selectedVersion.lessor_officer_id ?? agreement.lessor_officer_id,
        lessor_officer_name: selectedVersion.lessor_officer_name ?? agreement.lessor_officer_name,
        lessor_officer_nic: selectedVersion.lessor_officer_nic ?? agreement.lessor_officer_nic,
        lessor_officer_designation: selectedVersion.lessor_officer_designation ?? agreement.lessor_officer_designation,
        lessor_officer_address: selectedVersion.lessor_officer_address ?? agreement.lessor_officer_address,
        lessor_signature_url: selectedVersion.lessor_signature_url ?? agreement.lessor_signature_url,
        include_lessor_signature:
          typeof selectedVersion.include_lessor_signature === 'boolean'
            ? selectedVersion.include_lessor_signature
            : agreement.include_lessor_signature,
        lessee_1_signature_url: selectedVersion.lessee_1_signature_url ?? agreement.lessee_1_signature_url,
        lessee_2_signature_url: selectedVersion.lessee_2_signature_url ?? agreement.lessee_2_signature_url,
        witness_1_name: selectedVersion.witness_1_name ?? agreement.witness_1_name,
        witness_1_id: selectedVersion.witness_1_id ?? agreement.witness_1_id,
        witness_1_address: selectedVersion.witness_1_address ?? agreement.witness_1_address,
        witness_1_mobile: selectedVersion.witness_1_mobile ?? agreement.witness_1_mobile,
        witness_1_signature_url: selectedVersion.witness_1_signature_url ?? agreement.witness_1_signature_url,
        witness_2_name: selectedVersion.witness_2_name ?? agreement.witness_2_name,
        witness_2_id: selectedVersion.witness_2_id ?? agreement.witness_2_id,
        witness_2_address: selectedVersion.witness_2_address ?? agreement.witness_2_address,
        witness_2_mobile: selectedVersion.witness_2_mobile ?? agreement.witness_2_mobile,
        witness_2_signature_url: selectedVersion.witness_2_signature_url ?? agreement.witness_2_signature_url,
        signing_location: selectedVersion.signing_location ?? agreement.signing_location,
        special_notes: selectedVersion.special_notes ?? agreement.special_notes,
      }
    : agreement

  useEffect(() => {
    if (typeof document !== 'undefined' && activeAgreementData?.agreement_number) {
      document.title = `${activeAgreementData.agreement_number}.pdf`
    }
  }, [activeAgreementData?.agreement_number])

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.open(`/print/user-agreement/${activeAgreementData.id}`, '_blank')
    }
  }

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    try {
      const { generateAgreementPDF } = await import('@/lib/documents/agreement-pdf')
      const doc = await generateAgreementPDF(
        {
          ...activeAgreementData,
          customer: activeAgreementData?.customer || customer,
          vehicle: activeAgreementData?.vehicle || vehicle,
          booking: activeAgreementData?.booking || booking,
          isOwner: false,
        },
        companySettings
      )
      const docNum = activeAgreementData?.agreement_number || activeAgreementData?.id?.slice(0, 8) || 'User-Agreement'
      const localFilename = `${docNum}-User-Agreement.pdf`
      doc.save(localFilename)
      archiveJsPdfInBackground(doc, {
        filename: buildPcloudPdfFilename('User-Agreement', docNum, activeAgreementData?.id),
        category: 'Agreements/User',
        businessDivision:
          activeAgreementData?.business_division || booking?.business_division || 'rent_a_car',
        logDownload: true,
        entityId: activeAgreementData?.id || null,
        referenceCode: docNum,
      })
    } catch (err: unknown) {
      console.error('Failed to generate User Agreement PDF:', err)
      toast.error(err instanceof Error ? err.message : 'Failed to generate User Agreement PDF.')
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 md:p-8 flex flex-col items-center">
      {/* Print CSS hiding ALL application UI chrome (rich-legal-content typography governed by globals.css) */}
      <style jsx global>{`
        @media print {
          ${buildLegalPrintPageCss(activeAgreementData?.agreement_number, 'legal')}
          html,
          body {
            background: white !important;
            color: black !important;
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
          h1, h2, h3 {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }
        }
      `}</style>

      {/* APPLICATION PREVIEW SHELL (EXCLUDED FROM PRINT / PDF) */}
      <div className="w-full max-w-4xl flex flex-col sm:flex-row items-center justify-between gap-4 mb-6 print:hidden no-print app-shell-ui">
        <Link
          href="/dashboard/agreements"
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors"
        >
          ← Back to Agreements Center
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-amber-400 font-bold">{activeAgreementData.agreement_number}</span>
          <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
            Revision {activeAgreementData.version_number || 1}
          </span>
          {(activeAgreementData.rendered_sections_snapshot?.length > 0 || activeAgreementData.rendered_content_snapshot) && (
            <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 font-mono">
              <Lock size={10} /> Locked Legal Snapshot
            </span>
          )}
          {selectedVersion && (
            <button
              onClick={() => setSelectedVersion(null)}
              className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 cursor-pointer"
            >
              Viewing Historical Revision {selectedVersion.version_number} (Click for Latest)
            </button>
          )}

          <button
            onClick={() => setShowHistoryModal(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <History size={14} />
            <span>Version History ({versionHistory.length || 1})</span>
          </button>

          <ExtendedBadge
            isExtended={agreement.is_extended || extensions.length > 0}
            count={extensions.length}
          />

          {!selectedVersion && agreement.status !== 'cancelled' && (
            <ExtendAgreementButton
              agreementType="user"
              agreementId={agreement.id}
              defaults={buildExtensionModalDefaults({
                agreementType: 'user',
                agreement,
                booking,
                customer,
                vehicle,
              })}
              staffProfiles={staffProfiles}
              currentUserId={currentUserId}
              variant="toolbar"
            />
          )}

          {!selectedVersion && (
            <button
              onClick={() => setShowAmendModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold flex items-center gap-1.5 border border-amber-500/30 cursor-pointer"
            >
              <Edit3 size={14} />
              <span>Edit / Amend Agreement</span>
            </button>
          )}

          <button
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs transition-all cursor-pointer shadow-xs flex items-center gap-1.5 border border-slate-700"
          >
            <Printer size={14} />
            <span>Print / Save PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all cursor-pointer shadow-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            {downloadingPdf ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* ISSUED EXTENSION LETTERS HISTORY BANNER (EXCLUDED ON PRINT) */}
      <AgreementExtensionsPanel
        agreementType="user"
        agreementId={agreement.id}
        isExtended={agreement.is_extended}
        canExtend={!selectedVersion && agreement.status !== 'cancelled'}
        extensions={extensions}
        defaults={buildExtensionModalDefaults({
          agreementType: 'user',
          agreement,
          booking,
          customer,
          vehicle,
        })}
        staffProfiles={staffProfiles}
        currentUserId={currentUserId}
        variant="banner"
      />

      {/* PURE DOCUMENT CONTENT CONTAINER (EXCLUSIVELY EXPORTED TO PRINT / PDF) */}
      <UserAgreementDocument
        agreement={activeAgreementData}
        isV1={isV1}
        booking={booking}
        customer={customer}
        vehicle={vehicle}
        companySettings={companySettings}
      />

      {/* AMENDMENT MODAL */}
      {showAmendModal && (
        <AmendAgreementModal
          agreement={agreement}
          staffProfiles={staffProfiles}
          currentUserId={currentUserId}
          companySettings={companySettings}
          onClose={() => setShowAmendModal(false)}
          onSuccess={() => {
            setShowAmendModal(false)
            router.refresh()
          }}
        />
      )}

      {/* VERSION HISTORY MODAL */}
      {showHistoryModal && (
        <VersionHistoryModal
          agreement={agreement}
          versionHistory={versionHistory}
          currentVersionNum={activeAgreementData.version_number || 1}
          onSelectVersion={(v) => {
            setSelectedVersion(v)
            setShowHistoryModal(false)
          }}
          onClose={() => setShowHistoryModal(false)}
        />
      )}
    </div>
  )
}

export function UserAgreementDocument({
  agreement,
  isV1,
  booking,
  customer,
  vehicle,
  companySettings,
}: {
  agreement: any
  isV1: boolean
  booking?: any
  customer?: any
  vehicle?: any
  companySettings?: any
}) {
  const lesseeSnap = agreement?.lessee_snapshot || {}
  const lessorRep = agreement?.lessor_representative_snapshot || {}
  const customerSignatureUrl =
    agreement?.customer_signature_path ||
    (lesseeSnap?.include_signature ? lesseeSnap?.saved_signature_url : null) ||
    null
  const companyRepSignatureUrl =
    agreement?.company_signature_path || lessorRep?.signature_url || null
  const companySealUrl = companySettings?.company_seal_url || null
  const lesseeDisplayName = lesseeSnap?.company_name || lesseeSnap?.full_name || customer?.full_name || 'Lessee'
  const mileageVars = buildMileageTemplateVariables({ agreement, vehicle, isOwner: false })
  const scheduleFallbackVars = buildUserScheduleTemplateVariables({
    agreement,
    customer,
    vehicle,
    booking,
    companySettings,
  })
  const executionBlock = resolveUserAgreementExecutionBlock(agreement, companySettings)
  const permittedDrivers = resolveAgreementPermittedDrivers(agreement)
  const resolvedSections: AgreementSection[] | null =
    agreement.rendered_sections_snapshot && Array.isArray(agreement.rendered_sections_snapshot)
      ? replaceSigningLocationInSections(
          replaceResidualMileageTagsInSections(
            agreement.rendered_sections_snapshot as AgreementSection[],
            mileageVars
          ),
          executionBlock.signingLocation
        )
      : null
  const resolvedContent = agreement.rendered_content_snapshot
    ? replaceSigningLocationInText(
        replaceResidualMileageTagsInText(agreement.rendered_content_snapshot, mileageVars),
        executionBlock.signingLocation
      )
    : null

  return (
    <div
      data-agreement-ref={agreement.agreement_number}
      className="legal-agreement-sheet relative w-full max-w-[215.9mm] min-h-[355.6mm] h-auto bg-white text-slate-950 shadow-2xl rounded-none px-[0.6in] pt-[0.55in] pb-[0.7in] space-y-6 text-[11pt] leading-[1.55] text-justify print:p-0 print:shadow-none print:w-full print:max-w-none font-sans"
    >
      <AgreementLetterheadHeader
        title="VEHICLE RENTAL AGREEMENT"
        refNumber={agreement.agreement_number}
      />

      {resolvedSections && resolvedSections.length > 0 ? (
        <LegalDocumentViewer
          sections={resolvedSections}
          companyRepSignatureUrl={companyRepSignatureUrl}
          companySealUrl={companySealUrl}
          recipientSignatureUrl={customerSignatureUrl}
          companyRepName={lessorRep?.name}
          recipientName={lesseeDisplayName}
          recipientRoleLabel="Signed by THE LESSEE"
          scheduleFallbackVars={scheduleFallbackVars}
          permittedDrivers={permittedDrivers}
          executionBlock={executionBlock}
        />
      ) : resolvedContent ? (
        <LegalDocumentViewer
          content={resolvedContent}
          companyRepSignatureUrl={companyRepSignatureUrl}
          companySealUrl={companySealUrl}
          recipientSignatureUrl={customerSignatureUrl}
          companyRepName={lessorRep?.name}
          recipientName={lesseeDisplayName}
          recipientRoleLabel="Signed by THE LESSEE"
          scheduleFallbackVars={scheduleFallbackVars}
          permittedDrivers={permittedDrivers}
          executionBlock={executionBlock}
        />
      ) : isV1 ? (
        <V1UserAgreementContent
          agreement={agreement}
          customer={customer}
          vehicle={vehicle}
          companySettings={companySettings}
        />
      ) : (
        <LegacyUserAgreementContent
          agreement={agreement}
          booking={booking}
          customer={customer}
          vehicle={vehicle}
          companySettings={companySettings}
        />
      )}

      {/* Dynamic Footer */}
      <div className="pt-8 border-t border-slate-300 text-center text-[10px] text-slate-600 flex items-center justify-between font-mono">
        <span>Agreement Ref: {agreement.agreement_number}</span>
        <span>Thennakoon Tours (Pvt) Ltd (Reg No. {USER_AGREEMENT_COMPANY_REG_NO})</span>
      </div>
    </div>
  )
}

function V1UserAgreementContent({ agreement, customer, vehicle, companySettings }: any) {
  const lessee = agreement.lessee_snapshot || customer || {}
  const veh = agreement.vehicle_snapshot || vehicle || {}
  const rental = agreement.rental_snapshot || {}
  const variables = agreement.agreement_variables_snapshot || {}
  const drivers = resolveAgreementPermittedDrivers(agreement)
  const companySealUrl = companySettings?.company_seal_url || null

  const lesseeName = lessee.company_name || lessee.full_name || 'Lessee'
  const lesseeId = lessee.nic || lessee.identifier_no || lessee.passport_number || '........................'
  const lesseeAddr = lessee.address || lessee.address_line_1 || 'Sri Lanka'

  const rentalPeriodDays = rental.rental_period_days || 30
  const periodDisplay = calculateRentalPeriodDisplay(rentalPeriodDays)
  const mileageVars = buildMileageTemplateVariables({ agreement, vehicle, isOwner: false })

  const replaceTokens = (str: string) => {
    if (!str) return ''
    const rentalStart = formatDateLegal(agreement.rental_start_at)
    const rentalEnd = formatDateLegal(agreement.rental_end_at)
    const rentalAmount = formatNumberSafe(rental.monthly_rental_rate || rental.daily_rental_rate || 7500)
    const dueDateDay = String(variables.due_date_day || '1st')
    const extraKmRate = mileageVars.extra_km_charge
    const minorAccidentThreshold = formatNumberSafe(variables.minor_accident_threshold || 25000)

    const agrDateSource = agreement.agreement_date || agreement.rental_start_at || new Date()
    const agrDay = formatOrdinalDay(agrDateSource) || '1st'
    const agrMonth = formatMonthName(agrDateSource)
    const agrYear = formatYearOnly(agrDateSource)
    const endDay = formatOrdinalDay(agreement.rental_end_at)

    return str
      .replace(/{{AGREEMENT_NUMBER}}/g, agreement.agreement_number || 'N/A')
      .replace(/{{AGREEMENT_DATE}}/g, agreement.agreement_date || formatDateLegal(new Date()))
      .replace(/{{(AGREEMENT_DAY|AGREEMENT_DATE_DAY|ISSUE_DAY)}}/gi, agrDay)
      .replace(/{{AGREEMENT_MONTH}}/gi, agrMonth)
      .replace(/{{AGREEMENT_YEAR}}/gi, agrYear)
      .replace(/{{END_DAY}}/gi, endDay || agrDay)
      .replace(/{{RENTAL_START}}/g, rentalStart)
      .replace(/{{RENTAL_END}}/g, rentalEnd)
      .replace(/{{RENTAL_PERIOD_DAYS}}/g, periodDisplay.valueStr)
      .replace(/{{RENTAL_PERIOD_DISPLAY}}/g, periodDisplay.formattedText)
      .replace(/{{MONTHLY_OR_DAILY_RENTAL}}/g, rentalAmount)
      .replace(/{{DUE_DATE_DAY}}/g, dueDateDay)
      .replace(/{{LESSEE_FULL_NAME}}/g, lesseeName)
      .replace(/{{LESSEE_IDENTIFIER_NO}}/g, lesseeId)
      .replace(/{{MONTHLY_KM_QUOTA}}/gi, mileageVars.monthly_km_quota)
      .replace(/{{ALLOWED_KM_PER_DAY}}/gi, mileageVars.allowed_km_per_day)
      .replace(/{{(EXTRA_KM_CHARGE|EXCESS_KM_RATE|EXTRA_KM_RATE)}}/gi, extraKmRate)
      .replace(/{{MINOR_ACCIDENT_THRESHOLD}}/g, minorAccidentThreshold)
      // Source placeholder variations
      .replace(/\(FULL NAME OF USER\)/gi, lesseeName)
      .replace(/\(USER FULL ADDRESS\)/gi, lesseeAddr)
      .replace(/\(Name of the Lessee\)/gi, lesseeName)
      .replace(/\(RENTAL STARTING DATE AND YEAR\)/gi, rentalStart)
      .replace(/\(PERIOD\)/gi, periodDisplay.formattedText)
      .replace(/\(RENTAL AMAOUNT\)/gi, `LKR ${rentalAmount}`)
      .replace(/\(RENTAL DATE ONLY\)/gi, dueDateDay)
  }

  const renderClause18Content = (content: string) => {
    const blocks = content.split('\n\n')
    return blocks.map((block, idx) => {
      const match = block.match(/^([A-Za-z0-9\s\&\(\)\,\.]+)\s*(\-\s*|\:\s*|\–\s*)([\s\S]*)$/)
      if (match) {
        const term = match[1].trim()
        const sep = match[2]
        const def = match[3]
        return (
          <p key={idx} className="my-1.5">
            <strong className="font-bold">{term}</strong> {sep} {replaceTokens(def)}
          </p>
        )
      }
      return <p key={idx} className="my-1.5">{replaceTokens(block)}</p>
    })
  }

  const renderClauseContent = (clause: LegalClause) => {
    if (clause.number === '1') {
      const rentalStart = formatDateLegal(agreement.rental_start_at)
      return (
        <span>
          Subject to and upon the terms and conditions contained in this Agreement The Lessor shall provide The Vehicle to The lessee on hire and The lessee can use the vehicle as from the {rentalStart} and during the entirety of the definite and ascertained period of <span dangerouslySetInnerHTML={{ __html: periodDisplay.formattedHtml }} /> commencing from {rentalStart} (Hereinafter referred to The Period&quot;).
        </span>
      )
    }
    if (clause.number === '18') {
      return renderClause18Content(clause.content)
    }
    return replaceTokens(clause.content)
  }

  return (
    <div className="space-y-6">
      {/* PREAMBLE WITH RICH BOLD TYPOGRAPHY */}
      <div className="p-4 border border-slate-300 bg-white whitespace-pre-wrap text-xs leading-relaxed text-justify text-slate-950">
        <p className="font-bold">Agreement No: {agreement.agreement_number || 'N/A'}</p>
        <p className="font-bold text-center my-2 text-sm uppercase tracking-wide">VEHICLE RENTAL AGREEMENT</p>
        <p>
          <strong className="font-bold">Thennakoon Tours (Pvt) Ltd</strong> bearing registration No <strong className="font-bold font-mono">PV00312253</strong> Having its Principal Business Place at No. 146/5A, Dutugemunu Street, Caldera Gardens, Kohuwala. (hereinafter referred to as <strong className="font-bold">&quot;The Lessor&quot;</strong> which term or expression shall where the context so requires or admits be taken to mean and include the said Thennakoon Tours (Pvt) Ltd and his heirs executors and administrators of the <strong className="font-bold">First Part</strong> and (the Lessee) No <strong className="font-bold font-mono">{lesseeId}</strong> (Hereinafter referred to as <strong className="font-bold">&quot;The Lessee&quot;</strong> which term or expression shall where the context so requires or admits betaken to mean and include the said <strong className="font-bold">{lesseeName}</strong> (Name of the Lessee) and it&apos;s Successor or Successors in Office and assigns) of the <strong className="font-bold">Second Part</strong>.
        </p>
        <p className="mt-2">
          Whereas the Lessee is desirous of hiring from <strong className="font-bold">The Lessor</strong> a motor car belonging to <strong className="font-bold">The Lessor</strong> and described in the Schedule to this agreement (hereinafter referred to as <strong className="font-bold">&quot;The Vehicle&quot;</strong>) and <strong className="font-bold">&quot;Lessor&quot;</strong> has agreed with the <strong className="font-bold">&quot;Lessee&quot;</strong> to hire the Vehicle to The lessee subject to and upon the terms and conditions hereinafter set forth.
        </p>
        <p className="mt-2">
          Now it is hereby agreed between <strong className="font-bold">The Lessor</strong> and <strong className="font-bold">The Lessee</strong> that in consideration ofthe parties doing, observing and performing all of the respective terms, conditions, covenants, stipulations and obligations contained in this agreement to be done, observed and performed respectively by either of them the parties hereto agree as follows:-
        </p>
      </div>

      {/* LEGAL CLAUSES 1 to 18 */}
      <div className="space-y-5">
        <h2 className="font-bold text-xs uppercase tracking-wider text-slate-950 border-b-2 border-slate-950 pb-1">
          TERMS AND CONDITIONS OF HIRE
        </h2>
        {USER_AGREEMENT_CLAUSES.map((clause) => (
          <div key={clause.number} className="space-y-1.5 text-xs">
            <h3 className="font-bold text-slate-950 uppercase">{clause.number}. {clause.title}</h3>
            <div className="whitespace-pre-wrap text-slate-950 pl-3 border-l-2 border-slate-300 leading-relaxed text-justify">
              {renderClauseContent(clause)}
            </div>
          </div>
        ))}
      </div>

      {/* SCHEDULE TO AGREEMENT */}
      <div className="pt-6 space-y-4 break-inside-avoid page-break-inside-avoid">
        <h2 className="font-bold text-xs uppercase tracking-wider text-slate-950 border-b-2 border-slate-950 pb-1 text-center">
          {USER_AGREEMENT_SCHEDULE_TITLE || 'SCHEDULE TO AGREEMENT'}
        </h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 border border-slate-950 p-4 text-xs">
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Lessee Name:</span>
            <span className="font-bold text-right">{lesseeName}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">NIC Number:</span>
            <span className="font-mono font-bold text-right">{lesseeId}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">D/L Number:</span>
            <span className="font-mono font-bold text-right">{lessee.driving_license_number || customer?.driving_license_number || '—'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Mobile number:</span>
            <span className="text-right">{lessee.mobile || customer?.mobile || '—'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Fixed Line/Relative:</span>
            <span className="text-right">{agreement.lessee_alt_phone || lessee.fixed_line || lessee.relative_contact || '—'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">E-mail address:</span>
            <span className="text-right">{lessee.email || customer?.email || '—'}</span>
          </div>
          <div className="col-span-2 flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Registered post address:</span>
            <span className="text-right">{lesseeAddr}</span>
          </div>
          <div className="col-span-2 flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">License & Insurance of vehicle:</span>
            <span className="italic text-slate-700 text-right">Received at delivery, Signature ………………</span>
          </div>

          <div className="col-span-2 border-t-2 border-slate-950 my-2 pt-2 font-black text-slate-950 uppercase text-center tracking-wide">
            Vehicle & Rental Details
          </div>

          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Make & Model:</span>
            <span className="font-bold text-right">{veh.make_model || veh.vehicle_name || 'Toyota Axio'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Registration No:</span>
            <span className="font-mono font-bold text-slate-950 text-right">{veh.registration_number || vehicle?.registration_number || 'N/A'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Color:</span>
            <span className="text-right">{veh.color || vehicle?.colour || vehicle?.color || 'White'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Fuel Type:</span>
            <span className="text-right">{veh.fuel_type || vehicle?.fuel_type || 'Petrol'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Odometer Reading:</span>
            <span className="font-mono text-right">
              {Number(agreement.odometer_reading ?? veh.pickup_odometer ?? vehicle?.current_mileage ?? 0).toLocaleString()} KM
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Monthly Rental:</span>
            <span className="font-mono text-right">
              {Number(agreement.monthly_rate ?? rental.monthly_rental_rate ?? 0) > 0
                ? `LKR ${formatNumberSafe(agreement.monthly_rate ?? rental.monthly_rental_rate)}`
                : '—'}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Payment Due Date:</span>
            <span className="text-right">
              {agreement.payment_due_date ||
                rental.payment_due_date ||
                `${formatScheduleOrdinalDay(agreement.rental_start_at || agreement.agreement_date)} of every month`}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Daily Rental Fee:</span>
            <span className="font-mono text-right">LKR {formatNumberSafe(rental.daily_rental_rate || 7500)}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Security Deposit:</span>
            <span className="font-mono text-right">LKR {formatNumberSafe(rental.security_deposit || 50000)}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Period:</span>
            <span className="text-right">{rentalPeriodDays} Days ({formatDateSafe(agreement.rental_start_at)} to {formatDateSafe(agreement.rental_end_at)})</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Extra Mileage Fee:</span>
            <span className="font-mono text-right">LKR {formatNumberSafe(mileageVars.extra_km_charge)}</span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Deliver Fee:</span>
            <span className="font-mono text-right">
              LKR {formatNumberSafe(agreement.delivery_fee ?? rental.delivery_fee ?? 0)}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Deliver To:</span>
            <span className="text-right">
              {agreement.delivery_location || agreement.pickup_delivery_snapshot?.delivery_fee_to || '—'}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Pick up fee:</span>
            <span className="text-right">
              LKR {formatNumberSafe(agreement.pickup_fee ?? rental.pickup_fee ?? 0)} |{' '}
              {formatPickupWindow(
                agreement.pickup_fee ?? rental.pickup_fee ?? 0,
                agreement.pickup_within_business_hours ??
                  agreement.pickup_delivery_snapshot?.pickup_within_business_hours
              )}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Advance:</span>
            <span className="font-mono text-right">
              LKR {formatNumberSafe(agreement.advance_amount ?? rental.advance_paid ?? 0)}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Return Date:</span>
            <span className="text-right">{formatDateSafe(agreement.rental_end_at)}</span>
          </div>
          <div className="col-span-2 flex justify-between border-b border-slate-200 pb-1">
            <span className="font-bold text-slate-950">Inventory Remarks:</span>
            <span className="text-right">{agreement.inventory_remarks || 'Refer delivery and return note'}</span>
          </div>
          {agreement.special_notes && (
            <div className="col-span-2 flex justify-between border-b border-slate-200 pb-1">
              <span className="font-bold text-slate-950">Special Note:</span>
              <span className="text-right">{agreement.special_notes}</span>
            </div>
          )}
        </div>
      </div>

      {/* NOMINATED DRIVER DETAILS */}
      <div className="pt-4 space-y-2 break-inside-avoid page-break-inside-avoid">
        <p className="text-xs text-slate-950 leading-relaxed font-bold">
          The Details of the Nominated Drivers by the Lessee in terms of above explained clause 5 (b) comes under the heading of use of vehicle.
        </p>
        <table className="w-full text-left text-xs border border-slate-950">
          <thead>
            <tr className="bg-slate-100 font-bold border-b border-slate-950">
              <th className="p-2 border-r border-slate-950">Driver Name</th>
              <th className="p-2 border-r border-slate-950">Driving license Number</th>
              <th className="p-2">Mobile</th>
            </tr>
          </thead>
          <tbody>
            {drivers.length > 0 ? (
              drivers.map((d: any, idx: number) => (
                <tr key={idx} className="border-b border-slate-300">
                  <td className="p-2 font-bold border-r border-slate-300">{d.name}</td>
                  <td className="p-2 font-mono border-r border-slate-300">{d.license_number || '........................'}</td>
                  <td className="p-2">{d.mobile || '........................'}</td>
                </tr>
              ))
            ) : (
              <tr className="border-b border-slate-300">
                <td colSpan={3} className="p-2 italic text-slate-600">
                  None (Lessee Only)
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* LESSEE DECLARATION */}
      <div className="pt-4 space-y-2 break-inside-avoid page-break-inside-avoid">
        <div className="p-4 border border-slate-950 bg-white text-xs text-slate-950 leading-relaxed">
          {replaceTokens(USER_AGREEMENT_DECLARATION)}
        </div>
      </div>

      {/* LESSOR / LESSEE 01 & 02 EXECUTION SECTION */}
      <UserExecutionSignatoryStrip
        execution={resolveUserAgreementExecutionBlock(agreement, companySettings)}
        companySealUrl={companySealUrl}
      />



      {/* CLOSING ATTESTATION */}
      <div className="pt-4 text-xs break-inside-avoid page-break-inside-avoid">
        <p className="text-slate-950 font-bold text-center">
          Sign before us on this {formatDateLegal(agreement.agreement_date || new Date())} at{' '}
          {resolveUserAgreementExecutionBlock(agreement, companySettings).signingLocation}.
        </p>
      </div>
    </div>
  )
}

function LegacyUserAgreementContent({ agreement, booking, customer, vehicle, companySettings }: any) {
  const custName = customer?.full_name || 'Customer / Hirer'
  const custNic = customer?.nic || customer?.passport_number || 'N/A'
  const custMobile = customer?.mobile || 'N/A'
  const custAddress = customer?.address || customer?.address_line_1 || 'Sri Lanka'
  const vehName = vehicle?.vehicle_name || 'Allocated Vehicle'
  const vehReg = vehicle?.registration_number || 'N/A'
  const startDate = formatDateSafe(agreement.rental_start_at || booking?.rental_start_at || agreement.agreement_date)
  const endDate = formatDateSafe(agreement.rental_end_at || booking?.rental_end_at)
  const dailyRate = booking?.daily_rate || vehicle?.daily_rate || 7500
  const deposit = booking?.refundable_deposit || vehicle?.refundable_deposit || 50000
  const termsText = agreement.terms_snapshot || companySettings?.default_agreement_terms || '1. Hirer is responsible for vehicle during rental period. 2. Fuel level must match pickup level. 3. Vehicle must be returned on time.'
  const customerSignatureUrl =
    agreement?.customer_signature_path ||
    (agreement?.lessee_snapshot?.include_signature ? agreement?.lessee_snapshot?.saved_signature_url : null) ||
    null
  const companyRepSignatureUrl =
    agreement?.company_signature_path || agreement?.lessor_representative_snapshot?.signature_url || null
  const companySealUrl = companySettings?.company_seal_url || null
  const lessorRepName = agreement?.lessor_representative_snapshot?.name || 'Authorized Officer'

  return (
    <div className="space-y-6">
      <div className="border border-slate-950 p-4 space-y-3">
        <h3 className="font-bold text-slate-950 uppercase">1. HIRER / LESSEE DETAILS</h3>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div><span className="text-slate-700 block">Full Name:</span><span className="font-bold">{custName}</span></div>
          <div><span className="text-slate-700 block">NIC / Passport:</span><span className="font-mono font-bold">{custNic}</span></div>
          <div><span className="text-slate-700 block">Mobile Phone:</span><span>{custMobile}</span></div>
          <div><span className="text-slate-700 block">Address:</span><span>{custAddress}</span></div>
        </div>
      </div>

      <div className="border border-slate-950 p-4 space-y-3">
        <h3 className="font-bold text-slate-950 uppercase">2. VEHICLE & RENTAL PERIOD</h3>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div><span className="text-slate-700 block">Vehicle Name:</span><span className="font-bold">{vehName}</span></div>
          <div><span className="text-slate-700 block">Registration Number:</span><span className="font-mono font-bold text-slate-950">{vehReg}</span></div>
          <div><span className="text-slate-700 block">Rental Start Date:</span><span>{startDate}</span></div>
          <div><span className="text-slate-700 block">Rental End Date:</span><span>{endDate}</span></div>
          <div><span className="text-slate-700 block">Daily Tariff:</span><span className="font-mono">LKR {formatNumberSafe(dailyRate)}</span></div>
          <div><span className="text-slate-700 block">Security Deposit:</span><span className="font-mono">LKR {formatNumberSafe(deposit)}</span></div>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="font-bold text-slate-950 uppercase">3. TERMS AND CONDITIONS</h3>
        <div className="p-4 border border-slate-950 font-mono text-xs leading-relaxed whitespace-pre-wrap">
          {termsText}
        </div>
      </div>

      <div className="pt-8 grid grid-cols-2 gap-12 text-xs">
        <div>
          <div className="h-[54px] flex items-end justify-center mb-1">
            {customerSignatureUrl && (
              <img
                src={customerSignatureUrl}
                alt={`${custName} Signature`}
                className="h-[42px] max-w-[160px] object-contain"
              />
            )}
          </div>
          <div className="border-t border-dotted border-slate-950 pt-2 text-center space-y-1">
            <p className="font-bold text-slate-950">HIRER SIGNATURE</p>
            <p className="text-slate-800">{custName}</p>
          </div>
        </div>
        <div>
          <div className="h-[54px] flex items-end justify-center mb-1">
            {companyRepSignatureUrl && (
              <img
                src={companyRepSignatureUrl}
                alt="Company Representative Signature"
                className="h-[42px] max-w-[160px] object-contain"
              />
            )}
            {companySealUrl && (
              <img
                src={companySealUrl}
                alt="Official Company Seal"
                className={`h-[52px] w-[52px] object-contain opacity-90 pointer-events-none select-none ${
                  companyRepSignatureUrl ? '-ml-3' : ''
                }`}
              />
            )}
          </div>
          <div className="border-t border-dotted border-slate-950 pt-2 text-center space-y-1">
            <p className="font-bold text-slate-950">FOR THENNAKOON TOURS (PVT) LTD</p>
            <p className="text-slate-800">{lessorRepName}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

function AmendAgreementModal({
  agreement,
  staffProfiles = [],
  currentUserId = null,
  companySettings,
  onClose,
  onSuccess,
}: {
  agreement: any
  staffProfiles?: any[]
  currentUserId?: string | null
  companySettings?: any
  onClose: () => void
  onSuccess: () => void
}) {
  const isSignedOrActive = ['signed', 'active'].includes(agreement.status)
  const currentVersion = agreement.version_number || 1
  const nextVersion = currentVersion + 1

  const initialExecution = resolveUserAgreementExecutionBlock(agreement, companySettings)
  const currentOfficerProfile =
    staffProfiles.find((p: any) => p.id === currentUserId) || null

  const [amendmentReason, setAmendmentReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [lesseeName, setLesseeName] = useState(agreement.lessee_snapshot?.full_name || '')
  const [lesseeNic, setLesseeNic] = useState(agreement.lessee_snapshot?.identifier_no || '')
  const [lesseeDlNumber, setLesseeDlNumber] = useState(agreement.lessee_snapshot?.driving_license_number || '')
  const [lesseeMobile, setLesseeMobile] = useState(agreement.lessee_snapshot?.mobile || '')
  const [lesseeAltPhone, setLesseeAltPhone] = useState(
    agreement.lessee_alt_phone ?? agreement.lessee_snapshot?.fixed_line ?? ''
  )
  const [lesseeEmail, setLesseeEmail] = useState(agreement.lessee_snapshot?.email || '')
  const [lesseeAddress, setLesseeAddress] = useState(agreement.lessee_snapshot?.address || '')

  const [vehMakeModel, setVehMakeModel] = useState(agreement.vehicle_snapshot?.make_model || '')
  const [vehRegNo, setVehRegNo] = useState(agreement.vehicle_snapshot?.registration_number || '')
  const [vehColor, setVehColor] = useState(agreement.vehicle_snapshot?.color || 'White')
  const [vehFuelType, setVehFuelType] = useState(agreement.vehicle_snapshot?.fuel_type || 'Petrol')
  const [vehOdometer, setVehOdometer] = useState(
    agreement.odometer_reading ?? agreement.vehicle_snapshot?.pickup_odometer ?? 0
  )

  const [dailyRate, setDailyRate] = useState(agreement.rental_snapshot?.daily_rental_rate ?? 7500)
  const [monthlyRate, setMonthlyRate] = useState<string>(
    agreement.monthly_rate !== undefined && agreement.monthly_rate !== null
      ? String(agreement.monthly_rate)
      : agreement.rental_snapshot?.monthly_rental_rate !== undefined &&
          agreement.rental_snapshot?.monthly_rental_rate !== null
        ? String(agreement.rental_snapshot.monthly_rental_rate)
        : ''
  )
  const [paymentDueDate, setPaymentDueDate] = useState(
    agreement.payment_due_date ??
      agreement.rental_snapshot?.payment_due_date ??
      `${formatScheduleOrdinalDay(agreement.rental_start_at || agreement.agreement_date)} of every month`
  )
  const [securityDeposit, setSecurityDeposit] = useState(agreement.rental_snapshot?.security_deposit ?? 50000)
  const [advancePaid, setAdvancePaid] = useState(
    agreement.advance_amount ?? agreement.rental_snapshot?.advance_paid ?? 0
  )
  const [deliveryFee, setDeliveryFee] = useState(
    agreement.delivery_fee ?? agreement.rental_snapshot?.delivery_fee ?? 0
  )
  const [deliveryLocation, setDeliveryLocation] = useState(
    agreement.delivery_location ?? agreement.pickup_delivery_snapshot?.delivery_fee_to ?? ''
  )
  const [pickupFee, setPickupFee] = useState(
    agreement.pickup_fee ?? agreement.rental_snapshot?.pickup_fee ?? 0
  )
  const [pickupWithinHours, setPickupWithinHours] = useState<boolean>(
    Number(agreement.pickup_fee ?? agreement.rental_snapshot?.pickup_fee ?? 0) > 0 &&
      (agreement.pickup_within_business_hours ??
        agreement.pickup_delivery_snapshot?.pickup_within_business_hours ??
        true)
  )
  const [monthlyKmQuota, setMonthlyKmQuota] = useState(
    agreement.monthly_km_quota ?? agreement.rental_snapshot?.monthly_km_quota ?? 3000
  )
  const [allowedKmPerDay, setAllowedKmPerDay] = useState(
    agreement.allowed_km_per_day ??
      agreement.rental_snapshot?.allowed_km_per_day ??
      agreement.agreement_variables_snapshot?.allowed_km_per_day ??
      100
  )
  const [extraKmRate, setExtraKmRate] = useState(
    agreement.extra_km_charge ?? agreement.rental_snapshot?.extra_km_rate ?? 75
  )

  const [inventoryRemarks, setInventoryRemarks] = useState(
    agreement.inventory_remarks || 'Refer delivery and return note'
  )
  const [specialNotes, setSpecialNotes] = useState(agreement.special_notes || '')
  const [nominatedDrivers, setNominatedDrivers] = useState<PermittedDriver[]>(() =>
    resolveAgreementPermittedDrivers(agreement)
  )
  const [lessorOfficerId, setLessorOfficerId] = useState<string | null>(
    initialExecution.lessorOfficerId
  )
  const [lessorOfficerNic, setLessorOfficerNic] = useState(initialExecution.lessorOfficerNic)
  const [lessorOfficerDesignation, setLessorOfficerDesignation] = useState(
    initialExecution.lessorOfficerDesignation
  )
  const [lessorOfficerName, setLessorOfficerName] = useState(initialExecution.lessorOfficerName)
  const [lessorOfficerAddress, setLessorOfficerAddress] = useState(
    initialExecution.lessorOfficerAddress
  )
  const [lessorSignatureUrl, setLessorSignatureUrl] = useState<string | null>(
    initialExecution.lessorSignatureUrl
  )
  const [includeLessorSignature, setIncludeLessorSignature] = useState<boolean>(
    initialExecution.includeLessorSignature
  )
  const [lessee1SignatureUrl, setLessee1SignatureUrl] = useState<string | null>(
    initialExecution.lessee1SignatureUrl
  )
  const [lessee2SignatureUrl, setLessee2SignatureUrl] = useState<string | null>(
    initialExecution.lessee2SignatureUrl
  )
  const [signingLocation, setSigningLocation] = useState(initialExecution.signingLocation)
  const [witnesses, setWitnesses] = useState<WitnessesFormGroup>({
    witness_1: {
      name: initialExecution.witness1.name,
      id_no: initialExecution.witness1.idNo,
      address: initialExecution.witness1.address,
      mobile: initialExecution.witness1.mobile,
      signature_url: initialExecution.witness1.signatureUrl,
    },
    witness_2: {
      name: initialExecution.witness2.name,
      id_no: initialExecution.witness2.idNo,
      address: initialExecution.witness2.address,
      mobile: initialExecution.witness2.mobile,
      signature_url: initialExecution.witness2.signatureUrl,
    },
  })
  const hasAnyInitialWitness = Boolean(
    initialExecution.witness1.name ||
      initialExecution.witness1.idNo ||
      initialExecution.witness1.address ||
      initialExecution.witness1.mobile ||
      initialExecution.witness1.signatureUrl ||
      initialExecution.witness2.name ||
      initialExecution.witness2.idNo ||
      initialExecution.witness2.address ||
      initialExecution.witness2.mobile ||
      initialExecution.witness2.signatureUrl
  )

  const handleApplyStaffProfile = (prof: any) => {
    if (!prof) return
    const formattedRole = prof.role
      ? prof.role.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())
      : 'Authorized Officer'
    setLessorOfficerId(prof.id || null)
    setLessorOfficerName(prof.full_name || 'Authorized Officer')
    setLessorOfficerDesignation(prof.designation || formattedRole)
    setLessorOfficerNic(prof.nic || '')
    setLessorOfficerAddress(
      prof.address || companySettings?.address || DEFAULT_LESSOR_BRANCH_ADDRESS
    )
    setLessorSignatureUrl(prof.signature_url || null)
  }

  const handleSaveAmendment = async () => {
    if (!amendmentReason.trim()) {
      setError('Please provide a valid Amendment Reason before saving this revision.')
      return
    }

    setSaving(true)
    setError('')

    const formData: UserAgreementFormData = {
      agreement_number: agreement.agreement_number,
      booking_id: agreement.booking_id,
      customer_id: agreement.customer_id,
      vehicle_id: agreement.vehicle_id || agreement.vehicle_snapshot?.id,
      template_version: USER_AGREEMENT_VERSION,
      agreement_date: agreement.agreement_date,
      rental_start_at: agreement.rental_start_at,
      rental_end_at: agreement.rental_end_at,
      rental_period_days: agreement.rental_snapshot?.rental_period_days || 30,
      lessee: {
        ...agreement.lessee_snapshot,
        full_name: lesseeName,
        identifier_no: lesseeNic,
        driving_license_number: lesseeDlNumber,
        mobile: lesseeMobile,
        fixed_line: lesseeAltPhone,
        email: lesseeEmail,
        address: lesseeAddress,
        include_signature: Boolean(lessee1SignatureUrl),
        lessee_1_signature_url: lessee1SignatureUrl,
        lessee_2_signature_url: lessee2SignatureUrl,
      },
      vehicle: {
        ...agreement.vehicle_snapshot,
        make_model: vehMakeModel,
        registration_number: vehRegNo,
        color: vehColor,
        fuel_type: vehFuelType,
        pickup_odometer: Number(vehOdometer),
      },
      rental: {
        ...agreement.rental_snapshot,
        daily_rental_rate: Number(dailyRate),
        monthly_rental_rate: monthlyRate === '' ? undefined : Number(monthlyRate),
        payment_due_date: paymentDueDate,
        security_deposit: Number(securityDeposit),
        advance_paid: Number(advancePaid),
        delivery_fee: Number(deliveryFee),
        pickup_fee: Number(pickupFee),
        monthly_km_quota: Number(monthlyKmQuota),
        allowed_km_per_day: Number(allowedKmPerDay),
        extra_km_rate: Number(extraKmRate),
      },
      nominated_drivers: normalizePermittedDrivers(nominatedDrivers),
      pickup_delivery: {
        ...(agreement.pickup_delivery_snapshot || { pickup_location: 'Kohuwala, Sri Lanka', dropoff_location: 'Kohuwala, Sri Lanka' }),
        delivery_fee_to: deliveryLocation,
        pickup_fee_from: formatPickupWindow(pickupFee, pickupWithinHours),
        pickup_within_business_hours: Number(pickupFee) > 0 && pickupWithinHours,
      },
      special_notes: specialNotes,
      inventory_remarks: inventoryRemarks || 'Refer delivery and return note',
      signing_location: signingLocation.trim() || DEFAULT_LESSOR_BRANCH_ADDRESS,
      lessor_representative: {
        ...(agreement.lessor_representative_snapshot || {}),
        id: lessorOfficerId,
        name: lessorOfficerName || 'Authorized Officer',
        position: lessorOfficerDesignation || 'Authorized Officer',
        nic: lessorOfficerNic,
        address: lessorOfficerAddress || DEFAULT_LESSOR_BRANCH_ADDRESS,
        signature_url: lessorSignatureUrl,
        include_signature: includeLessorSignature,
        signature_date:
          agreement.lessor_representative_snapshot?.signature_date ||
          agreement.agreement_date ||
          new Date().toISOString().slice(0, 10),
      },
      witnesses,
      variables: {
        ...(agreement.agreement_variables_snapshot || {
          minor_repair_limit: 13500,
          insurance_excess: 15000,
          minor_accident_threshold: 25000,
          cleaning_fee: 1500,
          full_interior_cleaning_fee: 12000,
          additional_driver_fee: 5000,
          security_deposit_hold_days: 14,
          notice_period_days: 30,
          third_party_insurance_cover: 500000,
          agreement_location: 'Nugegoda, Sri Lanka',
          company_hotline: '+94 112 823 723',
          company_bank_details: 'Nations Trust Bank - Nugegoda Branch, Account # 100530013140',
        }),
        allowed_km_per_day: Number(allowedKmPerDay),
      },
    }

    try {
      const res = await amendUserAgreementAction(agreement.id, formData, amendmentReason)
      if (res.success) {
        alert(`Successfully saved User Agreement Revision ${res.versionNumber}!`)
        onSuccess()
      } else {
        setError(res.error || 'Failed to save amendment.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 text-slate-100 w-full max-w-2xl rounded-2xl border border-slate-800 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <span className="font-mono text-xs text-amber-400 font-bold">{agreement.agreement_number}</span>
            <h2 className="text-base font-bold text-white">Amend User Agreement Snapshot → Save Revision {nextVersion}</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {isSignedOrActive && (
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0 text-amber-400" />
            <span>
              <strong>Warning:</strong> This agreement is currently in status &quot;{agreement.status}&quot;. Saving this amendment will create Revision {nextVersion} without altering historical Revision {currentVersion}.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-300 text-xs flex items-center gap-2">
            <ShieldAlert size={16} className="shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-4 text-xs max-h-[60vh] overflow-y-auto pr-1">
          <div className="p-3 bg-slate-800/50 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-center gap-2">
            <Lock size={14} className="text-emerald-400 shrink-0" />
            <span>Legal 18 Clauses, PV 00312253 company reg, and source-defined numeric limits remain locked and un-editable.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-300 block mb-1">Lessee Full Name</label>
              <input
                value={lesseeName}
                onChange={(e) => setLesseeName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Lessee NIC / Passport</label>
              <input
                value={lesseeNic}
                onChange={(e) => setLesseeNic(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">D/L Number</label>
              <input
                value={lesseeDlNumber}
                onChange={(e) => setLesseeDlNumber(e.target.value)}
                placeholder="e.g. B2481920"
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Mobile Phone</label>
              <input
                value={lesseeMobile}
                onChange={(e) => setLesseeMobile(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Fixed Line / Relative</label>
              <input
                value={lesseeAltPhone}
                onChange={(e) => setLesseeAltPhone(e.target.value)}
                placeholder="e.g. +94 11 285 4321"
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">E-mail Address</label>
              <input
                type="email"
                value={lesseeEmail}
                onChange={(e) => setLesseeEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-300 block mb-1">Registered Address</label>
              <input
                value={lesseeAddress}
                onChange={(e) => setLesseeAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Vehicle Make & Model</label>
              <input
                value={vehMakeModel}
                onChange={(e) => setVehMakeModel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Registration Number</label>
              <input
                value={vehRegNo}
                onChange={(e) => setVehRegNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-400 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Vehicle Color</label>
              <input
                value={vehColor}
                onChange={(e) => setVehColor(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Fuel Type</label>
              <input
                value={vehFuelType}
                onChange={(e) => setVehFuelType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Odometer Reading (KM)</label>
              <input
                type="number"
                min={0}
                value={vehOdometer}
                onChange={(e) => setVehOdometer(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Daily Rental Tariff (LKR)</label>
              <input
                type="number"
                value={dailyRate}
                onChange={(e) => setDailyRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Monthly Rental (LKR)</label>
              <input
                type="number"
                min={0}
                value={monthlyRate}
                onChange={(e) => setMonthlyRate(e.target.value)}
                placeholder="e.g. 350000"
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Payment Due Date</label>
              <input
                value={paymentDueDate}
                onChange={(e) => setPaymentDueDate(e.target.value)}
                placeholder="e.g. 25th of every month"
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Security Deposit (LKR)</label>
              <input
                type="number"
                value={securityDeposit}
                onChange={(e) => setSecurityDeposit(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-emerald-400 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Advance Paid (LKR)</label>
              <input
                type="number"
                min={0}
                value={advancePaid}
                onChange={(e) => setAdvancePaid(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Deliver Fee (LKR)</label>
              <input
                type="number"
                min={0}
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Delivery Location (To)</label>
              <input
                value={deliveryLocation}
                onChange={(e) => setDeliveryLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Pick Up Fee (LKR)</label>
              <input
                type="number"
                min={0}
                value={pickupFee}
                onChange={(e) => {
                  const prevFee = Number(pickupFee ?? 0)
                  const nextFee = Number(e.target.value)
                  setPickupFee(nextFee)
                  if (nextFee <= 0) {
                    setPickupWithinHours(false)
                  } else if (prevFee <= 0) {
                    setPickupWithinHours(true)
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div className="flex flex-col justify-end">
              <label className="font-bold text-slate-300 block mb-1">Pickup Time Window</label>
              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 ${
                  Number(pickupFee ?? 0) > 0 ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={Number(pickupFee ?? 0) <= 0}
                  checked={Number(pickupFee ?? 0) > 0 && pickupWithinHours}
                  onChange={(e) =>
                    setPickupWithinHours(Number(pickupFee ?? 0) > 0 && e.target.checked)
                  }
                  className="rounded border-slate-600 text-amber-400"
                />
                <span className="text-white font-medium">From (8.am to 6.P.M)</span>
              </label>
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Monthly KM Quota</label>
              <input
                type="number"
                min={0}
                value={monthlyKmQuota}
                onChange={(e) => setMonthlyKmQuota(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Allowed KM / Day</label>
              <input
                type="number"
                min={0}
                value={allowedKmPerDay}
                onChange={(e) => setAllowedKmPerDay(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-300 block mb-1">Extra KM Charge (LKR/KM)</label>
              <input
                type="number"
                min={0}
                value={extraKmRate}
                onChange={(e) => setExtraKmRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-300 block mb-1">Inventory Remarks</label>
              <input
                value={inventoryRemarks}
                onChange={(e) => setInventoryRemarks(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-300 block mb-1">Special Notes</label>
              <input
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="font-bold text-slate-200 block">
                    Permitted / Additional Drivers (Special Note)
                  </label>
                  <span className="text-[10px] text-slate-400">
                    Addition to vehicle user, only following drivers will be permitted to drive the vehicle.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setNominatedDrivers([
                      ...nominatedDrivers,
                      { name: '', license_number: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] cursor-pointer"
                >
                  <Plus size={13} />
                  Add Driver
                </button>
              </div>

              {nominatedDrivers.length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-slate-700 bg-slate-800/40 text-[11px] text-slate-400 text-center">
                  No additional drivers (<strong className="text-slate-200">None (Lessee Only)</strong>). Click{' '}
                  <strong className="text-amber-400">+ Add Driver</strong> to permit additional drivers.
                </div>
              ) : (
                <div className="space-y-2">
                  {nominatedDrivers.map((drv, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-800/70 border border-slate-700 items-end"
                    >
                      <div className="sm:col-span-6">
                        <label className="font-bold text-slate-400 block mb-1 text-[10px]">
                          Driver Name
                        </label>
                        <input
                          value={drv.name}
                          onChange={(e) => {
                            const updated = [...nominatedDrivers]
                            updated[idx] = { ...updated[idx], name: e.target.value }
                            setNominatedDrivers(updated)
                          }}
                          placeholder="e.g. Sandun Janaka Dissanayaka"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-semibold"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <label className="font-bold text-slate-400 block mb-1 text-[10px]">
                          Driving license Number
                        </label>
                        <input
                          value={drv.license_number}
                          onChange={(e) => {
                            const updated = [...nominatedDrivers]
                            updated[idx] = { ...updated[idx], license_number: e.target.value }
                            setNominatedDrivers(updated)
                          }}
                          placeholder="e.g. B1237740"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setNominatedDrivers(nominatedDrivers.filter((_, i) => i !== idx))
                          }
                          title="Remove driver"
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-2 pt-3 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="font-bold text-slate-200 block">
                    Execution &amp; Signatories (Lessor &amp; Lessee 01 / 02)
                  </label>
                  <span className="text-[10px] text-slate-400">
                    Customize authorized Lessor officer details, toggle Lessor digital signature, or attach optional Lessee signatures.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {staffProfiles.length > 0 && (
                    <select
                      value={lessorOfficerId || ''}
                      onChange={(e) => {
                        const selected = staffProfiles.find((p: any) => p.id === e.target.value)
                        if (selected) handleApplyStaffProfile(selected)
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold"
                    >
                      <option value="">Select Staff Officer...</option>
                      {staffProfiles.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} {p.designation ? `(${p.designation})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  {currentOfficerProfile && (
                    <button
                      type="button"
                      onClick={() => handleApplyStaffProfile(currentOfficerProfile)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold cursor-pointer"
                    >
                      Auto-fill from My Profile
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="font-bold text-slate-300 text-[10px]">
                      Signing / Execution Location
                    </label>
                    {signingLocation !== DEFAULT_LESSOR_BRANCH_ADDRESS && (
                      <button
                        type="button"
                        onClick={() => setSigningLocation(DEFAULT_LESSOR_BRANCH_ADDRESS)}
                        className="text-[10px] font-bold text-amber-400 hover:underline cursor-pointer"
                      >
                        Reset to Kohuwala Office
                      </button>
                    )}
                  </div>
                  <input
                    value={signingLocation}
                    onChange={(e) => setSigningLocation(e.target.value)}
                    placeholder={DEFAULT_LESSOR_BRANCH_ADDRESS}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-400 block mb-1 text-[10px]">Lessor Officer NIC</label>
                  <input
                    value={lessorOfficerNic}
                    onChange={(e) => setLessorOfficerNic(e.target.value)}
                    placeholder="e.g. 881843935V"
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-400 block mb-1 text-[10px]">Lessor Designation</label>
                  <input
                    value={lessorOfficerDesignation}
                    onChange={(e) => setLessorOfficerDesignation(e.target.value)}
                    placeholder="e.g. Technical Officer"
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-400 block mb-1 text-[10px]">Lessor Officer Name</label>
                  <input
                    value={lessorOfficerName}
                    onChange={(e) => setLessorOfficerName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-400 block mb-1 text-[10px]">Lessor / Branch Address</label>
                  <input
                    value={lessorOfficerAddress}
                    onChange={(e) => setLessorOfficerAddress(e.target.value)}
                    placeholder={DEFAULT_LESSOR_BRANCH_ADDRESS}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700">
                <div className="flex items-center gap-3">
                  <div className="w-28 h-10 rounded-lg bg-white flex items-center justify-center p-1 overflow-hidden">
                    {lessorSignatureUrl && includeLessorSignature ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={lessorSignatureUrl}
                        alt="Lessor officer signature"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-500 text-center leading-tight">
                        {lessorSignatureUrl ? 'Wet-Ink Line' : 'No Signature'}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {includeLessorSignature && lessorSignatureUrl
                      ? 'Officer digital signature prints above dotted line.'
                      : 'Blank dotted line for physical wet-ink signing.'}
                  </span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLessorSignature}
                    onChange={(e) => setIncludeLessorSignature(e.target.checked)}
                    className="rounded border-slate-600 text-amber-400"
                  />
                  <span>Include Lessor Digital Signature</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SignatureUploadField
                  compact
                  label="The Lessee — 01 Signature (Optional)"
                  helperText="Optional remote signature. Clear for manual pen signing."
                  value={lessee1SignatureUrl}
                  onChange={(url) => setLessee1SignatureUrl(url)}
                  entityFolder="customers"
                  entityId={`lessee1-${agreement.customer_id}`}
                />
                <SignatureUploadField
                  compact
                  label="The Lessee — 02 Signature (Optional)"
                  helperText="Optional joint lessee signature. Clear for manual signing."
                  value={lessee2SignatureUrl}
                  onChange={(url) => setLessee2SignatureUrl(url)}
                  entityFolder="customers"
                  entityId={`lessee2-${agreement.customer_id}`}
                />
              </div>

              <div className="pt-2">
                <WitnessesEditorPanel
                  witnesses={witnesses}
                  onChange={setWitnesses}
                  customerId={agreement.customer_id}
                  variant="dark"
                  collapsible
                  defaultOpen={hasAnyInitialWitness}
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800">
            <label className="font-bold text-amber-400 block mb-1">Amendment Reason (Required) *</label>
            <textarea
              rows={2}
              placeholder="e.g. Corrected Lessee passport number and vehicle registration typo."
              value={amendmentReason}
              onChange={(e) => setAmendmentReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-white font-semibold text-xs placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs hover:bg-slate-700 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={handleSaveAmendment}
            disabled={saving || !amendmentReason.trim()}
            className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            {saving ? 'Saving Revision...' : `Save Revision ${nextVersion}`}
          </button>
        </div>
      </div>
    </div>
  )
}

function VersionHistoryModal({
  agreement,
  versionHistory = [],
  currentVersionNum,
  onSelectVersion,
  onClose,
}: {
  agreement: any
  versionHistory: any[]
  currentVersionNum: number
  onSelectVersion: (v: any) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 text-slate-100 w-full max-w-xl rounded-2xl border border-slate-800 p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <span className="font-mono text-xs text-amber-400 font-bold">{agreement.agreement_number}</span>
            <h2 className="text-base font-bold text-white">Agreement Version History</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {versionHistory.length > 0 ? (
            versionHistory.map((v: any) => {
              const isCurrent = v.version_number === currentVersionNum
              return (
                <div
                  key={v.id || v.version_number}
                  className={`p-4 rounded-xl border text-xs space-y-2 transition-all ${
                    isCurrent
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                      : 'bg-slate-800/40 border-slate-800 text-slate-300 hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-amber-400">Revision {v.version_number}</span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-400 text-slate-950 uppercase">
                          Active Revision
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">{formatDateSafe(v.created_at)}</span>
                  </div>

                  <p className="text-slate-300 font-semibold">{v.amendment_reason || 'Initial Agreement Generated'}</p>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-[10px] text-slate-400">
                    <span>By: {v.creator?.full_name || 'System / Staff'}</span>
                    <button
                      onClick={() => onSelectVersion(v)}
                      className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold cursor-pointer"
                    >
                      View / Print Revision {v.version_number}
                    </button>
                  </div>
                </div>
              )
            })
          ) : (
            <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-800 text-xs text-slate-400 space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span className="font-mono text-amber-400">Revision 1 (Active)</span>
                <span className="text-[10px] font-mono">{formatDateSafe(agreement.created_at)}</span>
              </div>
              <p className="text-slate-300">Initial Agreement Generated (Revision 1)</p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-800 pt-3">
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs hover:bg-slate-700 cursor-pointer">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
