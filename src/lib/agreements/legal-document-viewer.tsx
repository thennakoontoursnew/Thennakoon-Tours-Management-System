'use client'

import React from 'react'
import { AgreementSection } from './section-template-renderer'
import { containsHtmlFormatting, sanitizeRichHtml } from './rich-text-utils'
import {
  replaceSigningLocationInSections,
  replaceSigningLocationInText,
} from './template-renderer'
import {
  ScheduleTableRow,
  PermittedDriver,
  UserAgreementExecutionBlock,
  OwnerAgreementExecutionBlock,
  WitnessExecutionInfo,
  isScheduleSectionTitle,
  extractScheduleTableRows,
  isPermittedDriversSection,
  extractPermittedDriversContent,
} from './schedule-utils'
import { USER_AGREEMENT_COMPANY_REG_NO } from './templates/user-agreement-v1'

export function AgreementLetterheadHeader({
  title = 'VEHICLE RENTAL AGREEMENT',
  refNumber,
}: {
  title?: string
  refNumber?: string | null
}) {
  return (
    <div className="border-b-2 border-slate-900 pb-3 mb-5 text-center space-y-1">
      <h1 className="legal-company-title text-[16pt] font-bold tracking-wide uppercase text-slate-900 font-sans [break-after:avoid] [page-break-after:avoid]">
        THENNAKOON TOURS (PRIVATE) LIMITED
      </h1>
      <p className="legal-company-meta text-[9.5pt] text-slate-600 font-sans">
        Company Registration No: <strong>{USER_AGREEMENT_COMPANY_REG_NO}</strong> • Registered under the Companies Act No. 07 of 2007
      </p>
      <p className="legal-company-meta text-[9.5pt] text-slate-600 font-sans">
        Registered Office: No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka.
      </p>
      <div className="pt-2.5 flex items-center justify-between font-sans text-slate-800 border-t border-slate-200 mt-2">
        <span className="legal-doc-title text-[13pt] font-bold uppercase tracking-wide">{title}</span>
        <span className="legal-doc-ref text-[10.5pt] font-bold">Ref: {refNumber || 'N/A'}</span>
      </div>
    </div>
  )
}

export function buildLegalPrintPageCss(
  refNumber?: string | null,
  paperSize: 'legal' | 'a4' = 'legal'
): string {
  const safeRef = String(refNumber || 'N/A').replace(/["\\]/g, '')
  const sizeRule = paperSize === 'legal' ? 'size: 8.5in 14in;' : 'size: A4 portrait;'
  return `
    @page {
      ${sizeRule}
      margin: 0.55in 0.6in 0.7in 0.6in;
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right { content: ""; }
      @bottom-left {
        content: "Ref: ${safeRef}";
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
        font-size: 8.5pt;
        color: #475569;
        border-top: 0.75pt solid #cbd5e1;
        padding-top: 6pt;
        vertical-align: top;
      }
      @bottom-center {
        content: "";
        border-top: 0.75pt solid #cbd5e1;
        padding-top: 6pt;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
        font-size: 8.5pt;
        color: #475569;
        border-top: 0.75pt solid #cbd5e1;
        padding-top: 6pt;
        vertical-align: top;
      }
    }
    .legal-agreement-sheet,
    .legal-agreement-sheet .font-sans,
    .legal-agreement-sheet .font-serif {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif !important;
    }
    .legal-agreement-sheet {
      font-size: 11pt !important;
      line-height: 1.55 !important;
    }
    .legal-clause-section + .legal-clause-section {
      margin-top: 1.75rem !important;
    }
    .schedule-keep-together {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .legal-clause-section > h2,
    .legal-clause-section > h3 {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: avoid !important;
      page-break-after: avoid !important;
    }
    .rich-legal-content {
      orphans: 3;
      widows: 3;
    }
    .rich-legal-content p,
    .rich-legal-content li,
    .rich-legal-content blockquote {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
  `
}

interface LegalDocumentViewerProps {
  content?: string
  sections?: AgreementSection[]
  companyRepSignatureUrl?: string | null
  companySealUrl?: string | null
  recipientSignatureUrl?: string | null
  companyRepName?: string | null
  recipientName?: string | null
  recipientRoleLabel?: string
  scheduleFallbackVars?: Record<string, string>
  permittedDrivers?: PermittedDriver[]
  executionBlock?: UserAgreementExecutionBlock | null
  ownerExecution?: OwnerAgreementExecutionBlock | null
}

function WitnessColumnsSection({
  witness1,
  witness2,
}: {
  witness1: WitnessExecutionInfo
  witness2: WitnessExecutionInfo
}) {
  return (
    <div className="pt-5 border-t border-slate-200 space-y-4 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
      <p className="font-bold text-slate-950 text-[11pt]">In the Presence of:</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
        {([
          ['Witness 1', witness1],
          ['Witness 2', witness2],
        ] as Array<[string, WitnessExecutionInfo]>).map(([title, w]) => {
          const blankLine = (
            <span className="inline-block w-48 sm:w-56 max-w-full border-b border-dotted border-slate-500 h-4 align-bottom" />
          )

          return (
            <div
              key={title}
              className="space-y-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]"
            >
              <p className="font-bold text-slate-950 text-[10.5pt]">{title}</p>
              <div className="space-y-3.5 text-[9.5pt]">
                <div className="grid grid-cols-[84px_10px_1fr] items-end pt-2">
                  <span className="font-semibold text-slate-900">Signature</span>
                  <span className="font-semibold text-slate-900">:</span>
                  <span>
                    {w?.signatureUrl ? (
                      <img
                        src={w.signatureUrl}
                        alt={`${title} Signature`}
                        className="h-[34px] max-w-[140px] object-contain object-left -mb-1"
                      />
                    ) : (
                      blankLine
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-[84px_10px_1fr] items-end">
                  <span className="font-semibold text-slate-900">Name</span>
                  <span className="font-semibold text-slate-900">:</span>
                  <span className="text-slate-950">{w?.name ? w.name : blankLine}</span>
                </div>

                <div className="grid grid-cols-[84px_10px_1fr] items-end">
                  <span className="font-semibold text-slate-900">ID No.</span>
                  <span className="font-semibold text-slate-900">:</span>
                  <span className={w?.idNo ? 'text-slate-950' : ''}>
                    {w?.idNo ? w.idNo : blankLine}
                  </span>
                </div>

                <div className="grid grid-cols-[84px_10px_1fr] items-end">
                  <span className="font-semibold text-slate-900">Address</span>
                  <span className="font-semibold text-slate-900">:</span>
                  <span className="text-slate-900">{w?.address ? w.address : blankLine}</span>
                </div>

                <div className="grid grid-cols-[84px_10px_1fr] items-end">
                  <span className="font-semibold text-slate-900">Mobile No</span>
                  <span className="font-semibold text-slate-900">:</span>
                  <span className="text-slate-900">{w?.mobile ? w.mobile : blankLine}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Renders the formal Sri Lankan User Agreement execution block:
 * - Left-aligned Lessor / Officer execution block with toggleable signature & aligned metadata
 * - Side-by-side 2-column Lessee 01 & Lessee 02 dotted signature strip (wet-ink default / optional upload)
 */
export function UserExecutionSignatoryStrip({
  execution,
  companySealUrl,
}: {
  execution: UserAgreementExecutionBlock
  companySealUrl?: string | null
}) {
  const showLessorSig = Boolean(execution.includeLessorSignature && execution.lessorSignatureUrl)

  return (
    <div className="mt-5 pt-2 space-y-8 font-sans text-[10.5pt] leading-snug text-slate-950 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
      {/* Top Left-Aligned Lessor Execution Block */}
      <div className="max-w-lg">
        <div className="h-[52px] flex items-end pb-1">
          {showLessorSig && execution.lessorSignatureUrl && (
            <img
              src={execution.lessorSignatureUrl}
              alt="Lessor Authorized Officer Signature"
              className="h-[44px] max-w-[175px] object-contain object-left"
            />
          )}
          {showLessorSig && companySealUrl && (
            <img
              src={companySealUrl}
              alt="Official Company Seal"
              className="h-[50px] w-[50px] object-contain opacity-90 pointer-events-none select-none -ml-3"
            />
          )}
        </div>
        <div className="w-64 border-t border-dotted border-slate-700 pt-1.5" />
        <p className="font-bold text-[11pt] text-slate-950 mb-1.5">The Lessor/ on behalf of the Lessor</p>
        <div className="grid grid-cols-[105px_12px_1fr] gap-y-1 text-[9.5pt]">
          <span className="font-semibold text-slate-900">NIC</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-950">{execution.lessorOfficerNic || '........................'}</span>

          <span className="font-semibold text-slate-900">Designation</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-950">{execution.lessorOfficerDesignation || 'Authorized Officer'}</span>

          <span className="font-semibold text-slate-900">Name</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="font-semibold text-slate-950">{execution.lessorOfficerName || 'Authorized Officer'}</span>

          <span className="font-semibold text-slate-900">Address</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-900">{execution.lessorOfficerAddress}</span>
        </div>
      </div>

      {/* Bottom Side-by-Side 2-Column Lessee Strip */}
      <div className="grid grid-cols-2 gap-12 pt-2">
        <div>
          <div className="h-[52px] flex items-end pb-1">
            {execution.lessee1SignatureUrl && (
              <img
                src={execution.lessee1SignatureUrl}
                alt="The Lessee 01 Signature"
                className="h-[44px] max-w-[175px] object-contain object-left"
              />
            )}
          </div>
          <div className="border-t border-dotted border-slate-700 pt-1.5">
            <span className="font-bold text-slate-950">The Lessee----01</span>
          </div>
        </div>

        <div>
          <div className="h-[52px] flex items-end pb-1">
            {execution.lessee2SignatureUrl && (
              <img
                src={execution.lessee2SignatureUrl}
                alt="The Lessee 02 Signature"
                className="h-[44px] max-w-[175px] object-contain object-left"
              />
            )}
          </div>
          <div className="border-t border-dotted border-slate-700 pt-1.5">
            <span className="font-bold text-slate-950">The Lessee----02</span>
          </div>
        </div>
      </div>

      {/* Witnesses Section ("In the Presence of:") */}
      <WitnessColumnsSection witness1={execution.witness1} witness2={execution.witness2} />
    </div>
  )
}

/**
 * Renders the formal Vehicle Owner Agreement SIGNATORIES block:
 * - Top-Left Company Rep block (`The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd`) with Auto/Custom/Manual signature support
 * - Single Vehicle Owner block (`The Vehicle Owner / Lessor`)
 * - 2-Column Witness section (`In the Presence of:`) + bottom attestation line
 */
export function OwnerExecutionSignatoryStrip({
  execution,
  companySealUrl,
}: {
  execution: OwnerAgreementExecutionBlock
  companySealUrl?: string | null
}) {
  const showCompanySig = execution.signatureMode !== 'manual' && Boolean(execution.companyRepSignatureUrl)

  return (
    <div className="mt-5 pt-2 space-y-7 font-sans text-[10.5pt] leading-snug text-slate-950 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
      {/* Top Left-Aligned Company Representative Block */}
      <div className="max-w-lg">
        <div className="h-[52px] flex items-end pb-1">
          {showCompanySig && execution.companyRepSignatureUrl && (
            <img
              src={execution.companyRepSignatureUrl}
              alt="Company Representative Signature"
              className="h-[44px] max-w-[175px] object-contain object-left"
            />
          )}
          {showCompanySig && companySealUrl && (
            <img
              src={companySealUrl}
              alt="Official Company Seal"
              className="h-[50px] w-[50px] object-contain opacity-90 pointer-events-none select-none -ml-3"
            />
          )}
        </div>
        <div className="w-64 border-t border-dotted border-slate-700 pt-1.5" />
        <p className="font-bold text-[11pt] text-slate-950 mb-1.5">
          The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd
        </p>
        <div className="grid grid-cols-[105px_12px_1fr] gap-y-1 text-[9.5pt]">
          <span className="font-semibold text-slate-900">NIC</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-950">{execution.companyRepNic || '........................'}</span>

          <span className="font-semibold text-slate-900">Designation</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-950">{execution.companyRepDesignation || 'Authorized Officer'}</span>

          <span className="font-semibold text-slate-900">Name</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="font-bold text-slate-950">{execution.companyRepName || 'Authorized Officer'}</span>

          <span className="font-semibold text-slate-900">Address</span>
          <span className="font-semibold text-slate-900">:</span>
          <span className="text-slate-900">{execution.companyRepAddress}</span>
        </div>
      </div>

      {/* Single Vehicle Owner Signature Block */}
      <div className="max-w-md pt-1 pb-4 border-b border-slate-200">
        <div className="h-[52px] flex items-end pb-1">
          {execution.ownerSignatureUrl && (
            <img
              src={execution.ownerSignatureUrl}
              alt="The Vehicle Owner Signature"
              className="h-[44px] max-w-[175px] object-contain object-left"
            />
          )}
        </div>
        <div className="w-72 border-t border-dotted border-slate-700 pt-1.5" />
        <p className="font-bold text-[11pt] text-slate-950">The Vehicle Owner / Lessor</p>
        {(execution.ownerName || execution.ownerNic) && (
          <div className="mt-1 space-y-0.5 text-[9.5pt] text-slate-900">
            {execution.ownerName && <p className="font-semibold text-slate-950">{execution.ownerName}</p>}
            {execution.ownerNic && <p className="text-slate-700">NIC: {execution.ownerNic}</p>}
          </div>
        )}
      </div>

      {/* Witnesses Section ("In the Presence of:") */}
      <WitnessColumnsSection witness1={execution.witness1} witness2={execution.witness2} />

      {/* Execution Attestation Line */}
      <p className="text-[10.5pt] text-slate-950 pt-1">
        Signed before us on this <strong>{execution.agreementDateText}</strong> at{' '}
        <strong>{execution.signingLocation}</strong>.
      </p>
    </div>
  )
}

/**
 * Parses and renders legal markdown text or structured sections into clean, print-ready legal document blocks.
 * Ensures headings do not orphan, multi-paragraph clauses flow across pages cleanly, and schedules/signatures avoid breaks.
 */
export function LegalDocumentViewer({
  content,
  sections,
  companyRepSignatureUrl,
  companySealUrl,
  recipientSignatureUrl,
  companyRepName,
  recipientName,
  recipientRoleLabel = 'Authorized Signatory',
  scheduleFallbackVars,
  permittedDrivers,
  executionBlock,
  ownerExecution,
}: LegalDocumentViewerProps) {
  const renderSignatoriesVisualStrip = () => (
    <div className="mt-4 pt-3 grid grid-cols-2 gap-10 font-sans text-[12px] text-slate-900 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
      <div className="flex flex-col">
        <p className="text-[11px] font-bold uppercase text-slate-600">
          For &amp; On Behalf of Thennakoon Tours (Pvt) Ltd
        </p>
        <div className="h-[54px] flex items-end my-1">
          {companyRepSignatureUrl && (
            <img
              src={companyRepSignatureUrl}
              alt="Company Representative Signature"
              className="h-[42px] max-w-[160px] object-contain object-left pb-0.5"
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
        <div className="border-t border-dotted border-slate-500 pt-1">
          <span className="font-bold text-slate-900">{companyRepName || 'Authorized Signatory'}</span>
        </div>
      </div>

      <div className="flex flex-col">
        <p className="text-[11px] font-bold uppercase text-slate-600">{recipientRoleLabel}</p>
        <div className="h-[54px] flex items-end my-1">
          {recipientSignatureUrl && (
            <img
              src={recipientSignatureUrl}
              alt="Recipient Saved E-Signature"
              className="h-[42px] max-w-[160px] object-contain object-left pb-0.5"
            />
          )}
        </div>
        <div className="border-t border-dotted border-slate-500 pt-1">
          <span className="font-bold text-slate-900">{recipientName || 'Signature'}</span>
        </div>
      </div>
    </div>
  )

  const isSignatoriesHeader = (title?: string | null, flag?: boolean) =>
    Boolean(flag) ||
    Boolean(title && (title.toUpperCase().includes('SIGNATOR') || title.toUpperCase().includes('WITNESS')))

  if (sections && Array.isArray(sections) && sections.length > 0) {
    const activeSigningLocation = executionBlock?.signingLocation || ownerExecution?.signingLocation
    const locationAdjusted = activeSigningLocation
      ? replaceSigningLocationInSections(sections, activeSigningLocation)
      : sections
    const sorted = [...locationAdjusted].sort((a, b) => (a.order || 0) - (b.order || 0))
    const hasExplicitSignatories = sorted.some((s) => isSignatoriesHeader(s.title, s.is_signatories))

    return (
      <div className="space-y-7 text-justify text-[11pt] leading-[1.55] text-slate-900">
        {sorted.map((sec, sIdx) => {
          const isSignatories = isSignatoriesHeader(sec.title, sec.is_signatories)
          const isSchedule = isScheduleSectionTitle(sec.title, sec.is_schedule)
          const isDrivers = !isSchedule && isPermittedDriversSection(sec.title, sec.body)

          return (
            <div
              key={sec.id || sIdx}
              className={`legal-clause-section space-y-2 text-justify ${
                isSignatories
                  ? 'pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isSchedule
                  ? 'pt-2 schedule-keep-together avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isDrivers
                  ? 'pt-3'
                  : ''
              }`}
            >
              {sec.title && (
                <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
                  {isSignatories && ownerExecution ? 'SIGNATORIES' : sec.title}
                </h2>
              )}
              {isSignatories && executionBlock ? (
                <UserExecutionSignatoryStrip
                  execution={executionBlock}
                  companySealUrl={companySealUrl}
                />
              ) : isSignatories && ownerExecution ? (
                <OwnerExecutionSignatoryStrip
                  execution={ownerExecution}
                  companySealUrl={companySealUrl}
                />
              ) : (
                <>
                  {isSignatories && renderSignatoriesVisualStrip()}
                  {renderSectionBody(
                    sec.body,
                    Boolean(isSchedule),
                    scheduleFallbackVars,
                    isDrivers,
                    permittedDrivers
                  )}
                </>
              )}
            </div>
          )
        })}

        {executionBlock && !hasExplicitSignatories && (
          <div className="pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
            <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
              SIGNATORIES
            </h2>
            <UserExecutionSignatoryStrip
              execution={executionBlock}
              companySealUrl={companySealUrl}
            />
          </div>
        )}

        {ownerExecution && !hasExplicitSignatories && (
          <div className="pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
            <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
              SIGNATORIES
            </h2>
            <OwnerExecutionSignatoryStrip
              execution={ownerExecution}
              companySealUrl={companySealUrl}
            />
          </div>
        )}
      </div>
    )
  }

  if (!content) return null

  const activeContentLocation = executionBlock?.signingLocation || ownerExecution?.signingLocation
  const locationAdjustedContent = activeContentLocation
    ? replaceSigningLocationInText(content, activeContentLocation)
    : content

  // Split content into major sections by "### "
  const rawSections = locationAdjustedContent.split(/\n(?=###\s+)/)
  const hasContentSignatories = rawSections.some((section) => {
    const t = section.trim()
    if (!t.startsWith('### ')) return false
    const nl = t.indexOf('\n')
    const h = nl !== -1 ? t.slice(4, nl).trim() : t.slice(4).trim()
    return isSignatoriesHeader(h, false)
  })

  return (
    <div className="space-y-7 text-justify text-[11pt] leading-[1.55] text-slate-900">
      {rawSections.map((section, sIdx) => {
        const trimmed = section.trim()
        if (!trimmed) return null

        // If section starts with ###, it's a legal clause or schedule
        if (trimmed.startsWith('### ')) {
          const firstLineEnd = trimmed.indexOf('\n')
          const heading = firstLineEnd !== -1 ? trimmed.slice(4, firstLineEnd).trim() : trimmed.slice(4).trim()
          const body = firstLineEnd !== -1 ? trimmed.slice(firstLineEnd).trim() : ''

          const isSignatories = isSignatoriesHeader(heading, false)
          const isSchedule = isScheduleSectionTitle(heading)
          const isDrivers = !isSchedule && isPermittedDriversSection(heading, body)

          return (
            <div
              key={sIdx}
              className={`legal-clause-section space-y-2 text-justify ${
                isSignatories
                  ? 'pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isSchedule
                  ? 'pt-2 schedule-keep-together avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isDrivers
                  ? 'pt-3'
                  : ''
              }`}
            >
              <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
                {isSignatories && ownerExecution ? 'SIGNATORIES' : heading}
              </h2>
              {isSignatories && executionBlock ? (
                <UserExecutionSignatoryStrip
                  execution={executionBlock}
                  companySealUrl={companySealUrl}
                />
              ) : isSignatories && ownerExecution ? (
                <OwnerExecutionSignatoryStrip
                  execution={ownerExecution}
                  companySealUrl={companySealUrl}
                />
              ) : (
                <>
                  {isSignatories && renderSignatoriesVisualStrip()}
                  {renderSectionBody(body, isSchedule, scheduleFallbackVars, isDrivers, permittedDrivers)}
                </>
              )}
            </div>
          )
        }

        // Otherwise it's preamble or top heading
        return (
          <div key={sIdx} className="space-y-2.5 text-justify">
            {renderSectionBody(trimmed, false)}
          </div>
        )
      })}

      {executionBlock && !hasContentSignatories && (
        <div className="pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
          <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
            SIGNATORIES
          </h2>
          <UserExecutionSignatoryStrip
            execution={executionBlock}
            companySealUrl={companySealUrl}
          />
        </div>
      )}

      {ownerExecution && !hasContentSignatories && (
        <div className="pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]">
          <h2 className="legal-section-heading font-sans font-bold text-slate-900 uppercase tracking-wide text-[11.5pt] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
            SIGNATORIES
          </h2>
          <OwnerExecutionSignatoryStrip
            execution={ownerExecution}
            companySealUrl={companySealUrl}
          />
        </div>
      )}
    </div>
  )
}

function renderScheduleTable(rows: ScheduleTableRow[]) {
  return (
    <div className="my-2 overflow-hidden rounded border border-slate-300 schedule-keep-together avoid-break [break-inside:avoid] [page-break-inside:avoid]">
      <table className="schedule-table w-full border-collapse font-sans text-[10.5pt] leading-snug text-slate-900">
        <thead>
          <tr className="bg-slate-100 border-b border-slate-300 text-[10.5pt] uppercase tracking-wider text-slate-700">
            <th className="w-[38%] px-3 py-1 text-left font-bold border-r border-slate-300">
              Field / Particular
            </th>
            <th className="px-3 py-1 text-left font-bold">Details / Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="border-b border-slate-200 last:border-b-0 [break-inside:avoid] [page-break-inside:avoid]"
            >
              <td className="w-[38%] bg-slate-50 px-3 py-1 font-bold text-slate-800 border-r border-slate-200 align-top">
                {row.label}
              </td>
              <td className="bg-white px-3 py-1 text-slate-900 align-top text-left">
                {row.secondaryValue ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{row.value}</span>
                    <span className="border-l border-slate-300 pl-3 text-slate-800">
                      {row.secondaryLabel ? (
                        <>
                          <strong className="font-semibold">{row.secondaryLabel}:</strong>{' '}
                          {row.secondaryValue}
                        </>
                      ) : (
                        row.secondaryValue
                      )}
                    </span>
                  </div>
                ) : (
                  row.value
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function renderPermittedDriversBlock(
  introText: string,
  drivers: PermittedDriver[]
) {
  return (
    <div className="my-2 space-y-2.5 font-sans text-[10.5pt] text-slate-900">
      <p className="font-bold text-[11pt] text-slate-900 leading-snug">{introText}</p>
      {drivers.length > 0 ? (
        <div className="space-y-1.5">
          {drivers.map((d, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 px-3 py-2 rounded border border-slate-200 bg-slate-50/70 avoid-break [break-inside:avoid] [page-break-inside:avoid]"
            >
              <div className="flex flex-wrap gap-1.5">
                <span className="font-bold text-slate-800">Driver Name :</span>
                <span className="text-slate-900">{d.name || '—'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="font-bold text-slate-800">Driving license Number :</span>
                <span className="text-slate-900">{d.license_number || '—'}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="italic text-slate-600 pl-1">None (Lessee Only)</p>
      )}
    </div>
  )
}

function renderSectionBody(
  body: string,
  isSchedule: boolean,
  scheduleFallbackVars?: Record<string, string>,
  isDrivers?: boolean,
  permittedDrivers?: PermittedDriver[]
) {
  if (!body) return null

  if (isSchedule) {
    const scheduleRows = extractScheduleTableRows(body, scheduleFallbackVars)
    if (scheduleRows.length > 0) {
      return renderScheduleTable(scheduleRows)
    }
  }

  if (isDrivers) {
    const { introText, drivers } = extractPermittedDriversContent(body, permittedDrivers)
    return renderPermittedDriversBlock(introText, drivers)
  }

  if (containsHtmlFormatting(body)) {
    const safeHtml = sanitizeRichHtml(body).replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
    return (
      <div
        className={`rich-legal-content leading-[1.55] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:pl-6 [&_ol_ol]:pl-6 [&_ul_ul]:pl-6 [&_ol_ol_ol]:pl-6 [&_li>p]:my-0 [&_li_p]:my-0 [&_b]:font-bold [&_strong]:font-bold ${
          isSchedule
            ? 'my-2 p-3 bg-slate-50 border border-slate-300 rounded font-sans text-[12.5px] avoid-break [break-inside:avoid] [page-break-inside:avoid]'
            : 'text-justify'
        }`}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    )
  }

  return renderParagraphs(body)
}

function renderParagraphs(text: string) {
  if (!text) return null
  const paragraphs = text.split(/\n\n+/)

  const rendered = paragraphs
    .map((para, pIdx) => {
      const trimmedPara = para.trim()
      if (!trimmedPara) return null

      // Main Title #
      if (trimmedPara.startsWith('# ')) {
        return (
          <h1
            key={pIdx}
            className="font-sans font-black text-center uppercase tracking-wide text-base text-slate-900 border-b-2 border-slate-900 pb-2 mb-3 [break-after:avoid] [page-break-after:avoid]"
          >
            {trimmedPara.slice(2).trim()}
          </h1>
        )
      }

      // List items (e.g. Schedule rows or bullet points)
      if (trimmedPara.includes('\n- ') || trimmedPara.startsWith('- ') || trimmedPara.startsWith('• ')) {
        const items = trimmedPara.split(/\n[-•]\s*/).filter(Boolean)
        return (
          <div
            key={pIdx}
            className="my-2 p-3 bg-slate-50 border border-slate-300 rounded font-sans text-[12.5px] leading-[1.55] space-y-1.5 avoid-break [break-inside:avoid] [page-break-inside:avoid]"
          >
            {items.map((item, iIdx) => (
              <div key={iIdx} className="flex gap-2">
                <span className="text-slate-400 font-bold">•</span>
                <div>{renderInlineFormatting(item.trim())}</div>
              </div>
            ))}
          </div>
        )
      }

      // Indented parties block or preamble
      if (trimmedPara.startsWith('1. ') || trimmedPara.startsWith('2. ')) {
        return (
          <div
            key={pIdx}
            className="pl-4 border-l-2 border-slate-300 leading-[1.55] avoid-break [break-inside:avoid] [page-break-inside:avoid]"
          >
            <p>{renderInlineFormatting(trimmedPara)}</p>
          </div>
        )
      }

      return (
        <p
          key={pIdx}
          className="text-justify leading-[1.55] avoid-break [break-inside:avoid] [page-break-inside:avoid]"
        >
          {renderInlineFormatting(trimmedPara)}
        </p>
      )
    })
    .filter(Boolean)

  if (rendered.length === 0) return null

  return (
    <div className="space-y-2.5 leading-[1.55] text-justify">
      {rendered}
    </div>
  )
}

function renderInlineFormatting(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={idx} className="italic text-slate-700">
          {part.slice(1, -1)}
        </em>
      )
    }
    return part
  })
}
