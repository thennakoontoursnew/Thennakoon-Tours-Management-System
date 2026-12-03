'use client'

import { useState, type ReactNode } from 'react'
import { COMPANY_CONFIG } from '@/lib/company-config'
import type { NormalizedCommercialDocument } from '@/lib/documents/commercial-letterhead-utils'

interface CommercialDocumentSheetProps {
  document: NormalizedCommercialDocument
  extraAfterSummary?: ReactNode
  sheetClassName?: string
}

function getStatusBadgeClasses(status?: string | null): string {
  const st = (status || '').toLowerCase()
  switch (st) {
    case 'paid':
    case 'accepted':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'partially_paid':
    case 'sent':
      return 'bg-amber-50 text-amber-800 border-amber-200'
    case 'issued':
      return 'bg-blue-50 text-blue-700 border-blue-200'
    case 'overdue':
    case 'rejected':
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200'
  }
}

/**
 * Shared corporate A4 HTML & Print template for both Quotations and Commercial Invoices.
 * Renders the diagonal gold & black letterhead header and footer artwork cleanly around
 * the unified title bar, 2-column metadata box, dark-header line-items table, totals,
 * Payment & Bank Details, notes/terms, and Prepared By + Company Seal block.
 */
export function CommercialDocumentSheet({
  document: doc,
  extraAfterSummary,
  sheetClassName = '',
}: CommercialDocumentSheetProps) {
  const [letterheadFailed, setLetterheadFailed] = useState(false)

  return (
    <div
      className={`print-paper-sheet commercial-document-sheet relative w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-900 shadow-lg border border-slate-200 rounded-xl overflow-hidden flex flex-col font-sans print:shadow-none print:border-0 print:rounded-none print:max-w-none print:w-full ${sheetClassName}`}
      style={{ fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif" }}
    >
      {/* Top Official Diagonal Gold & Black Letterhead Artwork */}
      {!letterheadFailed ? (
        <div className="relative w-full aspect-[1414/242] overflow-hidden bg-white shrink-0 select-none pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={doc.letterheadUrl}
            alt={`${COMPANY_CONFIG.name} Official Letterhead`}
            onError={() => setLetterheadFailed(true)}
            className="w-full h-auto block"
          />
        </div>
      ) : (
        <div className="w-full px-8 pt-6 pb-4 border-b-2 border-amber-500 flex items-center justify-between bg-white shrink-0">
          <div>
            <div className="text-lg font-black tracking-wide text-slate-900 uppercase">
              {COMPANY_CONFIG.name}
            </div>
            <div className="text-[11px] font-bold text-slate-600">
              {COMPANY_CONFIG.registrationNumber}
            </div>
          </div>
          <div className="h-2 w-24 bg-linear-to-r from-amber-500 to-slate-900 rounded-full" />
        </div>
      )}

      {/* Subtle Center Watermark (matches printed A4 letterhead backdrop) */}
      {!letterheadFailed && (
        <div className="pointer-events-none select-none absolute inset-x-0 top-[68mm] flex justify-center opacity-[0.045] z-0">
          <div className="w-[105mm] h-[105mm] rounded-full border-[6px] border-slate-500 flex items-center justify-center">
            <span className="text-xs font-black tracking-widest uppercase text-slate-600 text-center px-4">
              {COMPANY_CONFIG.name}
            </span>
          </div>
        </div>
      )}

      {/* Main Document Body */}
      <div className="relative z-10 px-6 sm:px-[15mm] py-3 space-y-4 flex-1 text-slate-800">
        {/* 1. Unified Rounded Title Banner Bar */}
        <div className="bg-slate-50/95 border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2
            className="text-[14px] sm:text-[15px] font-extrabold uppercase tracking-wide"
            style={{ color: '#997711' }}
          >
            {doc.bannerTitle}
          </h2>
          <div className="flex items-center gap-2.5">
            {doc.kind === 'invoice' && doc.statusLabel && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${getStatusBadgeClasses(
                  doc.status
                )}`}
              >
                {doc.statusLabel}
              </span>
            )}
            <span className="text-xs sm:text-[13px] font-bold text-slate-900 font-mono">
              {doc.refLabel}: {doc.refDisplay}
            </span>
          </div>
        </div>

        {/* 2. Unified 2-Column Rounded Metadata Box */}
        <div className="bg-slate-50/90 border border-slate-200 rounded-xl px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[11px] print:grid-cols-2">
          <div className="space-y-1">
            {doc.leftRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-[100px_10px_1fr] items-start leading-snug">
                <span
                  className={
                    row.label === doc.partyHeading
                      ? 'font-bold text-slate-700'
                      : 'text-slate-600'
                  }
                >
                  {row.label}
                </span>
                <span className="font-bold text-slate-500">:</span>
                <span
                  className={
                    row.boldValue !== false
                      ? 'font-bold text-slate-900 wrap-break-word'
                      : 'text-slate-700 wrap-break-word'
                  }
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-1">
            {doc.rightRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-[100px_10px_1fr] items-start leading-snug">
                <span className="text-slate-600">{row.label}</span>
                <span className="font-bold text-slate-500">:</span>
                <span
                  className={
                    row.boldValue !== false
                      ? 'font-bold text-slate-900 wrap-break-word'
                      : 'text-slate-700 wrap-break-word'
                  }
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Line Items Table (#17171A dark corporate header matching Quotation & Invoice PDFs) */}
        <div className="border border-slate-200 rounded-lg overflow-hidden avoid-break">
          <table className="w-full text-left text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#17171A] text-white font-bold uppercase text-[10px] tracking-wider">
                <th className="py-2 px-2.5 w-10 text-center">{doc.tableHeaders.index}</th>
                <th className="py-2 px-3">{doc.tableHeaders.description}</th>
                <th className="py-2 px-2.5 w-16 text-center">{doc.tableHeaders.qty}</th>
                <th className="py-2 px-3 w-32 text-right">{doc.tableHeaders.unitRate}</th>
                <th className="py-2 px-3 w-36 text-right">{doc.tableHeaders.lineTotal}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {doc.items.length > 0 ? (
                doc.items.map((item, idx) => (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/90' : 'bg-white'}>
                    <td className="py-2 px-2.5 text-center text-slate-600 font-mono">
                      {item.index}
                    </td>
                    <td className="py-2 px-3 text-slate-800 font-medium">{item.description}</td>
                    <td className="py-2 px-2.5 text-center font-mono text-slate-700">
                      {item.qtyLabel}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-700">
                      {item.unitRateFormatted}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {item.lineTotalFormatted}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-slate-400">
                    No itemized rows recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 4. Right-Aligned Financial Totals Block */}
        <div className="flex justify-end avoid-break">
          <div className="w-full sm:w-[88mm] space-y-1.5 text-[11px]">
            {doc.summaryRows.map((row, idx) => (
              <div
                key={idx}
                className={`flex items-center justify-between gap-4 ${
                  row.tone === 'discount'
                    ? 'text-rose-600'
                    : row.tone === 'addition'
                    ? 'text-emerald-700'
                    : row.tone === 'deposit'
                    ? 'text-amber-800'
                    : 'text-slate-700'
                }`}
              >
                <span>{row.label}</span>
                <span className="font-mono font-semibold">{row.valueFormatted}</span>
              </div>
            ))}

            <div className="border-t border-slate-300 pt-1.5 flex items-center justify-between gap-4">
              {doc.kind === 'quotation' ? (
                <>
                  <span
                    className="font-extrabold text-[13px] uppercase tracking-wide"
                    style={{ color: '#997711' }}
                  >
                    {doc.grandTotalLabel}:
                  </span>
                  <span
                    className="font-mono font-black text-[14px]"
                    style={{ color: '#997711' }}
                  >
                    {doc.grandTotalFormatted}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-bold text-slate-900 text-xs">{doc.grandTotalLabel}</span>
                  <span className="font-mono font-bold text-slate-900 text-xs">
                    {doc.grandTotalFormatted}
                  </span>
                </>
              )}
            </div>

            {doc.kind === 'invoice' && (
              <>
                <div className="flex items-center justify-between gap-4 text-emerald-700 font-semibold">
                  <span>Amount Paid</span>
                  <span className="font-mono">- {doc.amountPaidFormatted}</span>
                </div>
                <div className="mt-1 px-3 py-2 rounded-md bg-[#17171A] flex items-center justify-between gap-4">
                  <span
                    className="font-extrabold uppercase tracking-wider text-[11px]"
                    style={{ color: '#F59E0B' }}
                  >
                    BALANCE DUE
                  </span>
                  <span
                    className="font-mono font-black text-[13px]"
                    style={{ color: '#F59E0B' }}
                  >
                    {doc.balanceDueFormatted}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {extraAfterSummary}

        {/* 5. Special Notes & Important Terms (Corporate Bordered Headers) */}
        {doc.specialNotes.trim() && (
          <div className="space-y-1.5 avoid-break">
            <div className="border border-slate-200 bg-white/95 px-2.5 py-1">
              <h3
                className="text-[10.5px] font-extrabold uppercase tracking-wider"
                style={{ color: '#997711' }}
              >
                SPECIAL NOTES
              </h3>
            </div>
            <p className="text-[10.5px] leading-relaxed text-slate-800 whitespace-pre-line px-0.5">
              {doc.specialNotes}
            </p>
          </div>
        )}

        {doc.importantTerms.trim() && (
          <div className="space-y-1.5 avoid-break">
            <div className="border border-slate-200 bg-white/95 px-2.5 py-1">
              <h3
                className="text-[10.5px] font-extrabold uppercase tracking-wider"
                style={{ color: '#997711' }}
              >
                IMPORTANT TERMS &amp; CONDITIONS
              </h3>
            </div>
            <p className="text-[10.5px] leading-relaxed text-slate-800 whitespace-pre-line px-0.5">
              {doc.importantTerms}
            </p>
          </div>
        )}

        {/* 6. Payment & Bank Details + Prepared By & Company Seal */}
        <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-6 items-end avoid-break print:grid-cols-2">
          <div className="border border-slate-200 bg-slate-50/90 rounded-lg p-3 space-y-1 text-[10.5px]">
            <div
              className="text-[10.5px] font-extrabold uppercase tracking-wider"
              style={{ color: '#997711' }}
            >
              PAYMENT &amp; BANK DETAILS
            </div>
            <div className="text-slate-900 font-medium">{doc.bankDetails.accountName}</div>
            <div className="font-mono font-bold text-slate-950">
              Account # {doc.bankDetails.accountNumber}
            </div>
            <div className="text-slate-700">{doc.bankDetails.bankName}</div>
            <div className="text-slate-700">Swift Code : {doc.bankDetails.swiftCode}</div>
          </div>

          <div className="flex items-end justify-between gap-4 px-1 pb-0.5">
            <div className="space-y-0.5 text-[10.5px]">
              <div
                className="text-[10px] font-extrabold uppercase tracking-wider"
                style={{ color: '#997711' }}
              >
                PREPARED BY:
              </div>
              {doc.preparedBy.signatureUrl && (
                <div className="pt-1 pb-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={doc.preparedBy.signatureUrl}
                    alt={`${doc.preparedBy.name} Signature`}
                    className="h-10 max-w-[140px] object-contain object-left"
                  />
                </div>
              )}
              <div className="font-bold text-slate-900 text-xs">{doc.preparedBy.name}</div>
              <div className="text-slate-600 text-[10px]">{doc.preparedBy.designation}</div>
              <div className="text-slate-600 text-[10px]">{doc.preparedBy.companyName}</div>
            </div>

            {doc.companySealUrl && (
              <div className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={doc.companySealUrl}
                  alt="Official Company Seal"
                  className="h-16 w-16 object-contain opacity-95"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Official Contact & Diagonal Gold/Black Letterhead Footer Artwork */}
      {!letterheadFailed ? (
        <div className="relative w-full aspect-[1414/370] overflow-hidden bg-white mt-auto shrink-0 select-none pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={doc.letterheadUrl}
            alt={`${COMPANY_CONFIG.name} Contact Footer`}
            onError={() => setLetterheadFailed(true)}
            className="w-full h-auto block absolute bottom-0 left-0"
          />
        </div>
      ) : (
        <div className="w-full px-8 py-4 border-t-2 border-amber-500 bg-slate-50 text-[10px] text-slate-700 mt-auto flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Phone:</strong> {COMPANY_CONFIG.phoneFormatted} •{' '}
            <strong>Address:</strong> {COMPANY_CONFIG.address}
          </div>
          <div>
            <strong>Website:</strong> {COMPANY_CONFIG.website} • <strong>Email:</strong>{' '}
            {COMPANY_CONFIG.email}
          </div>
        </div>
      )}
    </div>
  )
}
