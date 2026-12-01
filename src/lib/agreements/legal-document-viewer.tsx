'use client'

import React from 'react'
import { AgreementSection } from './section-template-renderer'
import { containsHtmlFormatting, sanitizeRichHtml } from './rich-text-utils'
import {
  ScheduleTableRow,
  PermittedDriver,
  isScheduleSectionTitle,
  extractScheduleTableRows,
  isPermittedDriversSection,
  extractPermittedDriversContent,
} from './schedule-utils'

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

  if (sections && Array.isArray(sections) && sections.length > 0) {
    const sorted = [...sections].sort((a, b) => (a.order || 0) - (b.order || 0))
    return (
      <div className="space-y-5 text-justify leading-[1.6] font-serif text-[14.5px] text-slate-900">
        {sorted.map((sec, sIdx) => {
          const isSignatories =
            sec.is_signatories ||
            (sec.title && (sec.title.toUpperCase().includes('SIGNATOR') || sec.title.toUpperCase().includes('WITNESS')))
          const isSchedule = isScheduleSectionTitle(sec.title, sec.is_schedule)
          const isDrivers = !isSchedule && isPermittedDriversSection(sec.title, sec.body)

          return (
            <div
              key={sec.id || sIdx}
              className={`space-y-2 text-justify ${
                isSignatories
                  ? 'pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isSchedule || isDrivers
                  ? 'pt-3'
                  : ''
              }`}
            >
              {sec.title && (
                <h2 className="font-sans font-bold text-slate-900 uppercase tracking-wide text-[13px] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
                  {sec.title}
                </h2>
              )}
              {isSignatories && renderSignatoriesVisualStrip()}
              {renderSectionBody(
                sec.body,
                Boolean(isSchedule),
                scheduleFallbackVars,
                isDrivers,
                permittedDrivers
              )}
            </div>
          )
        })}
      </div>
    )
  }

  if (!content) return null

  // Split content into major sections by "### "
  const rawSections = content.split(/\n(?=###\s+)/)

  return (
    <div className="space-y-5 text-justify leading-[1.6] font-serif text-[14.5px] text-slate-900">
      {rawSections.map((section, sIdx) => {
        const trimmed = section.trim()
        if (!trimmed) return null

        // If section starts with ###, it's a legal clause or schedule
        if (trimmed.startsWith('### ')) {
          const firstLineEnd = trimmed.indexOf('\n')
          const heading = firstLineEnd !== -1 ? trimmed.slice(4, firstLineEnd).trim() : trimmed.slice(4).trim()
          const body = firstLineEnd !== -1 ? trimmed.slice(firstLineEnd).trim() : ''

          const isSignatories = heading.toUpperCase().includes('SIGNATOR') || heading.toUpperCase().includes('WITNESS')
          const isSchedule = isScheduleSectionTitle(heading)
          const isDrivers = !isSchedule && isPermittedDriversSection(heading, body)

          return (
            <div
              key={sIdx}
              className={`space-y-2 text-justify ${
                isSignatories
                  ? 'pt-3 avoid-break [break-inside:avoid] [page-break-inside:avoid]'
                  : isSchedule || isDrivers
                  ? 'pt-3'
                  : ''
              }`}
            >
              <h2 className="font-sans font-bold text-slate-900 uppercase tracking-wide text-[13px] border-b border-slate-300 pb-1 mt-4 [break-after:avoid] [page-break-after:avoid]">
                {heading}
              </h2>
              {isSignatories && renderSignatoriesVisualStrip()}
              {renderSectionBody(body, isSchedule, scheduleFallbackVars, isDrivers, permittedDrivers)}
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
    </div>
  )
}

function renderScheduleTable(rows: ScheduleTableRow[]) {
  return (
    <div className="my-2 overflow-hidden rounded border border-slate-300 [break-inside:auto]">
      <table className="w-full border-collapse font-sans text-[12.5px] leading-snug text-slate-900">
        <thead>
          <tr className="bg-slate-100 border-b border-slate-300 text-[11px] uppercase tracking-wider text-slate-700">
            <th className="w-[38%] px-3 py-1.5 text-left font-bold border-r border-slate-300">
              Field / Particular
            </th>
            <th className="px-3 py-1.5 text-left font-bold">Details / Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="border-b border-slate-200 last:border-b-0 [break-inside:avoid] [page-break-inside:avoid]"
            >
              <td className="w-[38%] bg-slate-50 px-3 py-1.5 font-bold text-slate-800 border-r border-slate-200 align-top">
                {row.label}
              </td>
              <td className="bg-white px-3 py-1.5 text-slate-900 align-top text-left">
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
    <div className="my-2 space-y-2.5 font-sans text-[12.5px] text-slate-900">
      <p className="font-bold text-slate-900 leading-snug">{introText}</p>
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
                <span className="font-mono text-slate-900">{d.license_number || '—'}</span>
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
        className={`rich-legal-content space-y-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ol]:pl-6 [&_ol]:my-2 [&_ol_ol]:pl-6 [&_ul_ul]:pl-6 [&_ol_ol_ol]:pl-6 [&_li]:my-1 [&_p]:my-2 [&_b]:font-bold [&_strong]:font-bold ${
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

  return paragraphs.map((para, pIdx) => {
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
          className="my-2 p-3 bg-slate-50 border border-slate-300 rounded font-sans text-[12.5px] space-y-1 avoid-break [break-inside:avoid] [page-break-inside:avoid]"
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
        <div key={pIdx} className="pl-4 border-l-2 border-slate-300 my-2">
          <p>{renderInlineFormatting(trimmedPara)}</p>
        </div>
      )
    }

    return (
      <p key={pIdx} className="text-justify my-2">
        {renderInlineFormatting(trimmedPara)}
      </p>
    )
  })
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
