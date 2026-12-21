'use client'

import { useState } from 'react'
import { COMPANY_CONFIG } from '@/lib/company-config'
import { normalizeNewlines } from '@/lib/utils/formatters'
import {
  HIRING_YELLOW_HIGHLIGHT_TERM_PREFIX,
  buildHiringExtraKmNoteLine,
  formatDeliveryDateLabel,
  resolveHiringBankDetails,
  resolveHiringTermsList,
} from '@/lib/divisions/hiring-quotation-defaults'

interface HiringQuotationSheetProps {
  quotation: Record<string, unknown>
  companySettings?: Record<string, unknown> | null
}

function formatHiringDate(raw?: string | null): string {
  if (!raw) return '—'
  const clean = String(raw).trim().slice(0, 10)
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return clean
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMoney(amount: unknown, currency: string = 'LKR'): string {
  const num = Number(amount ?? 0)
  const safe = Number.isFinite(num) ? num : 0
  return `${(currency || 'LKR').toUpperCase()} ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function HiringQuotationSheet({
  quotation,
  companySettings,
}: HiringQuotationSheetProps) {
  const [letterheadFailed, setLetterheadFailed] = useState(false)
  const cs = (companySettings || {}) as Record<string, unknown>
  const letterheadUrl =
    (typeof cs.letterhead_url === 'string' && cs.letterhead_url.trim()) ||
    '/documents/thennakoon-tours-letterhead.png'

  const currency = String(quotation.currency || 'LKR').toUpperCase()
  const quotationNumber = String(quotation.quotation_number || 'W/D-PREVIEW')
  const customerObj = (quotation.customer || quotation.customer_snapshot || {}) as Record<string, unknown>
  const customerName = String(
    customerObj.full_name || customerObj.company_name || 'Valued Client'
  ).trim()
  const customerSub = [
    typeof customerObj.mobile === 'string' ? customerObj.mobile : null,
    typeof customerObj.email === 'string' ? customerObj.email : null,
  ]
    .filter(Boolean)
    .join(' • ')

  const natureText = String(quotation.nature_of_quotation || 'Hiring').trim() || 'Hiring'
  const deliveryLabel =
    String(quotation.delivery_date_label || '').trim() ||
    formatDeliveryDateLabel(
      typeof quotation.rental_start_date === 'string' ? quotation.rental_start_date : null,
      typeof quotation.rental_end_date === 'string' ? quotation.rental_end_date : null
    ) ||
    'As Scheduled'
  const paymentTermsText = String(quotation.payment_terms || 'ON DELIVERY').trim() || 'ON DELIVERY'
  const dueDateText = quotation.due_date ? formatHiringDate(String(quotation.due_date)) : '—'

  const rawItems = Array.isArray(quotation.items)
    ? (quotation.items as Array<Record<string, unknown>>)
    : []

  const subtotal = Number(quotation.subtotal ?? 0)
  const discountAmt = Number(quotation.discount_amount ?? 0)
  const addCharges = Number(quotation.additional_charges ?? 0)
  const taxAmt = Number(quotation.tax_amount ?? 0)
  const depositAmt = Number(quotation.refundable_deposit ?? 0)
  const grandTotal = Number(
    quotation.grand_total ?? Math.max(0, subtotal - discountAmt + addCharges + taxAmt + depositAmt)
  )

  const hiringBank = resolveHiringBankDetails({
    hiring_bank_account_name:
      (quotation.bank_account_name_snapshot as string | null | undefined) ||
      (cs.hiring_bank_account_name as string | null | undefined),
    hiring_bank_name:
      (quotation.bank_name_snapshot as string | null | undefined) ||
      (cs.hiring_bank_name as string | null | undefined),
    hiring_bank_branch:
      (quotation.bank_branch_snapshot as string | null | undefined) ||
      (cs.hiring_bank_branch as string | null | undefined),
    hiring_bank_account_number:
      (quotation.bank_account_number_snapshot as string | null | undefined) ||
      (cs.hiring_bank_account_number as string | null | undefined),
    hiring_bank_swift_code:
      (quotation.bank_swift_code_snapshot as string | null | undefined) ||
      (cs.hiring_bank_swift_code as string | null | undefined),
    hiring_whatsapp_number: cs.hiring_whatsapp_number as string | null | undefined,
  })

  const extraKmItems = rawItems.map((it) => {
    const vehRel = (it.vehicle || {}) as Record<string, unknown>
    return {
      vehicle_name:
        (typeof it.vehicle_name_snapshot === 'string' && it.vehicle_name_snapshot) ||
        (typeof vehRel.vehicle_name === 'string' && vehRel.vehicle_name) ||
        null,
      description: typeof it.description === 'string' ? it.description : null,
      extra_km_rate: Number(it.extra_km_charge ?? 0),
    }
  })
  const autoExtraKmLine = buildHiringExtraKmNoteLine(extraKmItems, currency)

  const customSpecial = normalizeNewlines(
    typeof quotation.special_notes === 'string' ? quotation.special_notes : ''
  )
  const rawTermsList = resolveHiringTermsList(
    customSpecial ||
      (typeof cs.hiring_default_quotation_terms === 'string' ? cs.hiring_default_quotation_terms : null),
    hiringBank.whatsappNumber
  )

  const fullPaymentLines = rawTermsList.filter((l) => l.toLowerCase().includes('full payment required'))
  const whatsappLines = rawTermsList.filter((l) => l.toLowerCase().includes('whatsapp the payment slip'))
  const middleClauseLines = rawTermsList.filter(
    (l) =>
      !l.toLowerCase().includes('full payment required') &&
      !l.toLowerCase().includes('whatsapp the payment slip')
  )

  const preparedProfile = (quotation.prepared_by_profile || {}) as Record<string, unknown>
  const preparedName = String(
    quotation.prepared_by_name_snapshot || preparedProfile.full_name || 'Authorized Officer'
  )
  const preparedDesig = String(
    quotation.prepared_by_designation_snapshot || preparedProfile.designation || COMPANY_CONFIG.name
  )

  return (
    <div
      className="print-paper-sheet commercial-document-sheet relative w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-950 shadow-lg border border-slate-200 rounded-xl overflow-hidden flex flex-col font-sans print:shadow-none print:border-0 print:rounded-none print:max-w-none print:w-full"
      style={{ fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif" }}
    >
      {/* Official Letterhead Artwork */}
      {!letterheadFailed ? (
        <div className="relative w-full aspect-[1414/242] overflow-hidden bg-white shrink-0 select-none pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={letterheadUrl}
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
            <div className="text-[11px] font-bold text-slate-600">{COMPANY_CONFIG.registrationNumber}</div>
          </div>
          <div className="h-2 w-24 bg-linear-to-r from-amber-500 to-slate-900 rounded-full" />
        </div>
      )}

      {/* Body matching WD8119.pdf */}
      <div className="relative z-10 px-6 sm:px-[15mm] py-3 space-y-3 flex-1 text-slate-950 text-xs">
        {/* Title Row */}
        <div className="flex items-baseline justify-between gap-4 pb-1">
          <h2 className="text-xl font-black tracking-tight uppercase text-slate-950">QUOTATION</h2>
          <div className="text-sm font-black tracking-wide text-slate-950 font-mono">
            QUOTATION # &nbsp;{quotationNumber}
          </div>
        </div>

        {/* To & Date Boxed Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-[1.85fr_1fr] border border-slate-900">
          <div className="px-3 py-2 sm:border-r border-b sm:border-b-0 border-slate-900">
            <div className="font-bold text-slate-950 text-[12px]">
              <span className="mr-2">To:</span>
              <span>{customerName}</span>
            </div>
            {customerSub && <div className="text-[10px] text-slate-600 mt-0.5 pl-6">{customerSub}</div>}
          </div>
          <div className="px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-slate-600">Date</div>
            <div className="font-bold text-slate-950 text-[12px] mt-0.5">
              {formatHiringDate(typeof quotation.quotation_date === 'string' ? quotation.quotation_date : null)}
            </div>
          </div>
        </div>

        {/* 4-Column Nature / Delivery / Payment Terms / Due Date */}
        <table className="w-full border-collapse border border-slate-900 text-center text-[11px]">
          <thead>
            <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-wide">
              <th className="border border-slate-900 px-2 py-1.5">NATURE OF THE QUOTATION</th>
              <th className="border border-slate-900 px-2 py-1.5">DELIVERY DATE</th>
              <th className="border border-slate-900 px-2 py-1.5">PAYMENT TERMS</th>
              <th className="border border-slate-900 px-2 py-1.5">DUE DATE</th>
            </tr>
          </thead>
          <tbody>
            <tr className="font-bold text-slate-950">
              <td className="border border-slate-900 px-2 py-1.5">{natureText}</td>
              <td className="border border-slate-900 px-2 py-1.5">{deliveryLabel}</td>
              <td className="border border-slate-900 px-2 py-1.5">{paymentTermsText}</td>
              <td className="border border-slate-900 px-2 py-1.5">{dueDateText}</td>
            </tr>
          </tbody>
        </table>

        {/* 3-Column Items Table */}
        <table className="w-full border-collapse border border-slate-900 text-[11.5px]">
          <thead>
            <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-wide">
              <th className="border border-slate-900 px-3 py-1.5 text-left">DESCRIPTION</th>
              <th className="border border-slate-900 px-3 py-1.5 text-center w-32">Allowed KM</th>
              <th className="border border-slate-900 px-3 py-1.5 text-right w-40">LINE TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {rawItems.map((it, idx) => {
              const vehRel = (it.vehicle || {}) as Record<string, unknown>
              const descRaw = String(
                it.description || it.vehicle_name_snapshot || vehRel.vehicle_name || 'Hiring Vehicle'
              ).trim()
              const allowedKm = Number(it.allowed_km ?? 0)
              const allowedKmLabel =
                Number.isFinite(allowedKm) && allowedKm > 0
                  ? `${allowedKm.toLocaleString('en-US')} KM`
                  : 'As Agreed'
              const lineTotal =
                Number(it.line_total ?? 0) ||
                Number(it.number_of_days || 1) * Number(it.unit_rate || 0) * Number(it.quantity || 1) +
                  Number(it.driver_charge || 0) +
                  Number(it.additional_charge || 0)

              return (
                <tr key={idx}>
                  <td className="border border-slate-900 px-3 py-2 font-semibold text-slate-950">{descRaw}</td>
                  <td className="border border-slate-900 px-3 py-2 text-center font-mono">
                    {allowedKmLabel}
                  </td>
                  <td className="border border-slate-900 px-3 py-2 text-right font-mono font-bold">
                    {formatMoney(lineTotal, currency)}
                  </td>
                </tr>
              )
            })}
            {discountAmt > 0 && (
              <tr>
                <td colSpan={2} className="border border-slate-900 px-3 py-1.5 text-right font-bold text-rose-700">
                  Discount
                </td>
                <td className="border border-slate-900 px-3 py-1.5 text-right font-mono font-bold text-rose-700">
                  - {formatMoney(discountAmt, currency)}
                </td>
              </tr>
            )}
            {addCharges > 0 && (
              <tr>
                <td colSpan={2} className="border border-slate-900 px-3 py-1.5 text-right font-bold">
                  Additional Charges
                </td>
                <td className="border border-slate-900 px-3 py-1.5 text-right font-mono font-bold">
                  {formatMoney(addCharges, currency)}
                </td>
              </tr>
            )}
            {taxAmt > 0 && (
              <tr>
                <td colSpan={2} className="border border-slate-900 px-3 py-1.5 text-right font-bold">
                  Tax / VAT
                </td>
                <td className="border border-slate-900 px-3 py-1.5 text-right font-mono font-bold">
                  {formatMoney(taxAmt, currency)}
                </td>
              </tr>
            )}
            {depositAmt > 0 && (
              <tr>
                <td colSpan={2} className="border border-slate-900 px-3 py-1.5 text-right font-bold">
                  Refundable Deposit
                </td>
                <td className="border border-slate-900 px-3 py-1.5 text-right font-mono font-bold">
                  {formatMoney(depositAmt, currency)}
                </td>
              </tr>
            )}
            <tr className="bg-slate-50 font-black">
              <td colSpan={2} className="border border-slate-900 px-3 py-2 text-right uppercase">
                GRAND TOTAL
              </td>
              <td className="border border-slate-900 px-3 py-2 text-right font-mono">
                {formatMoney(grandTotal, currency)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Boxed Special Note */}
        <div className="border border-slate-900 avoid-break">
          <div className="bg-slate-50 border-b border-slate-900 px-3 py-1.5 font-bold text-[11px]">
            Special Note
          </div>
          <div className="px-3 py-2.5 space-y-1 text-[11px] leading-snug">
            {autoExtraKmLine && <p className="font-bold text-slate-950 pb-1">{autoExtraKmLine}</p>}
            {middleClauseLines.map((line, i) => {
              const isHighlight =
                line.toLowerCase().includes(HIRING_YELLOW_HIGHLIGHT_TERM_PREFIX.slice(0, 28).toLowerCase()) ||
                (line.toLowerCase().includes('excluding tax') && line.toLowerCase().includes('highway'))
              return (
                <p key={i}>
                  {isHighlight ? (
                    <span className="bg-yellow-200 px-1 py-0.5 font-bold text-slate-950">{line}</span>
                  ) : (
                    line
                  )}
                </p>
              )
            })}
          </div>
          {fullPaymentLines.length > 0 && (
            <div className="border-t border-slate-900 px-3 py-1.5 font-bold text-[11px]">
              {fullPaymentLines.join(' ')}
            </div>
          )}
          {whatsappLines.length > 0 && (
            <div className="border-t border-slate-900 px-3 py-1.5 font-bold text-[11px]">
              {whatsappLines.join(' ')}
            </div>
          )}
        </div>

        {/* Bank Details Box + Prepared By */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 avoid-break">
          <div className="w-full sm:w-[94mm] border border-slate-900">
            <div className="bg-slate-50 border-b border-slate-900 px-3 py-1.5 font-bold text-[11px]">
              Bank Details
            </div>
            <div className="px-3 py-2 space-y-0.5 text-[11px]">
              <div className="font-semibold">{hiringBank.accountName}</div>
              <div className="font-bold">Account # {hiringBank.accountNumber}</div>
              <div>
                {hiringBank.branch ? `${hiringBank.bankName} - ${hiringBank.branch}` : hiringBank.bankName}
              </div>
              <div>Swift Code : {hiringBank.swiftCode}</div>
            </div>
          </div>

          <div className="text-right space-y-0.5 text-[11px] shrink-0">
            <div className="font-bold text-slate-900">{preparedName}</div>
            <div className="text-[10px] text-slate-600">{preparedDesig}</div>
          </div>
        </div>
      </div>

      {/* Bottom Accent Footer Strip */}
      <div className="mt-auto px-6 sm:px-[15mm] py-2 border-t border-slate-200 text-[9px] text-slate-500 flex items-center justify-between">
        <span>{COMPANY_CONFIG.name} • {COMPANY_CONFIG.registrationNumber}</span>
        <span>Hiring Division Official Quotation • {quotationNumber}</span>
      </div>
    </div>
  )
}
