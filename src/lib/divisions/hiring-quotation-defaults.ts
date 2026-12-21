import type { BusinessDivision } from './division-config'

export interface HiringBankDetails {
  accountName: string
  accountNumber: string
  bankName: string
  branch: string
  swiftCode: string
  whatsappNumber: string
}

export const DEFAULT_HIRING_BANK_DETAILS: HiringBankDetails = {
  accountName: 'Thennakoon Tours (Pvt) Ltd',
  accountNumber: '100530013843',
  bankName: 'Nations Trust Bank',
  branch: 'Nugegoda',
  swiftCode: 'NTBCLKLX',
  whatsappNumber: '+94 777273820',
}

export const DEFAULT_HIRING_QUOTATION_TERMS: string[] = [
  'Above rates are With Driver & Fuel.',
  'Rate given to the itinerary given. If changing the itinerary prices subjected to change.',
  'Kilometers will be calculated garage to garage basis. (Nugegoda)',
  'All Vehicles are fully insured.',
  'In case of a break-down a substitute vehicle will be provided Island-Wide 24 Hours.',
  'Above rates are excluding Tax, Highway, Paging, parking and entrance fee.',
  'Above rates subject to change prevailing fuel fluctuations.',
  'Responsible, Professional & well-mannered English speaking Drivers.',
  'This quotation valid 24 hours only',
  'Extra mileage and extra hours should be settled at the end of the hire.',
  'Full payment required to settle before the hire',
  'WhatsApp the payment slip to +94 777273820 as the reference.',
]

export const HIRING_YELLOW_HIGHLIGHT_TERM_PREFIX =
  'Above rates are excluding Tax, Highway, Paging, parking and entrance fee.'

export function resolveHiringBankDetails(companySettings?: {
  hiring_bank_account_name?: string | null
  hiring_bank_name?: string | null
  hiring_bank_branch?: string | null
  hiring_bank_account_number?: string | null
  hiring_bank_swift_code?: string | null
  hiring_whatsapp_number?: string | null
} | null): HiringBankDetails {
  return {
    accountName:
      companySettings?.hiring_bank_account_name?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.accountName,
    accountNumber:
      companySettings?.hiring_bank_account_number?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.accountNumber,
    bankName:
      companySettings?.hiring_bank_name?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.bankName,
    branch:
      companySettings?.hiring_bank_branch?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.branch,
    swiftCode:
      companySettings?.hiring_bank_swift_code?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.swiftCode,
    whatsappNumber:
      companySettings?.hiring_whatsapp_number?.trim() ||
      DEFAULT_HIRING_BANK_DETAILS.whatsappNumber,
  }
}

export function resolveHiringTermsList(
  rawTerms?: string | null,
  whatsappNumber?: string | null
): string[] {
  const wa = whatsappNumber?.trim() || DEFAULT_HIRING_BANK_DETAILS.whatsappNumber
  const lines = (rawTerms || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length > 0) {
    return lines
  }

  return DEFAULT_HIRING_QUOTATION_TERMS.map((line) =>
    line.includes('+94 777273820') ? `WhatsApp the payment slip to ${wa} as the reference.` : line
  )
}

export function buildHiringExtraKmNoteLine(
  items: Array<{
    vehicle_name?: string | null
    description?: string | null
    extra_km_rate?: number | null
  }>,
  currency: string = 'LKR'
): string {
  const cur = (currency || 'LKR').toUpperCase()
  const parts: string[] = []

  for (const item of items) {
    const exKm = Number(item.extra_km_rate ?? 0)
    if (!Number.isFinite(exKm) || exKm <= 0) continue
    const label =
      item.vehicle_name?.trim() ||
      item.description?.split('\n')[0]?.trim() ||
      'Vehicle'
    const formattedRate = Number.isInteger(exKm)
      ? `${exKm.toLocaleString('en-US')}/-`
      : exKm.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    parts.push(`${label} Ex km ${cur} ${formattedRate}`)
  }

  return parts.join('   ')
}

export function formatDeliveryDateLabel(
  startDate?: string | null,
  endDate?: string | null
): string {
  const s = (startDate || '').trim().slice(0, 10)
  const e = (endDate || '').trim().slice(0, 10)
  if (!s && !e) return ''
  const parseIso = (iso: string) => {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!m) return null
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  }

  const sd = s ? parseIso(s) : null
  const ed = e ? parseIso(e) : null
  if (!sd && !ed) return s || e

  const fmtMonthDay = (d: Date, fullMonth: boolean) =>
    d.toLocaleDateString('en-US', {
      month: fullMonth ? 'long' : 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })

  if (sd && ed) {
    const sameYear = sd.getUTCFullYear() === ed.getUTCFullYear()
    const sameMonth = sameYear && sd.getUTCMonth() === ed.getUTCMonth()
    const sameDay = sameMonth && sd.getUTCDate() === ed.getUTCDate()
    if (sameDay) {
      return `${fmtMonthDay(sd, true)}, ${sd.getUTCFullYear()}`
    }
    if (sameMonth) {
      const monthName = sd.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
      return `${monthName} ${sd.getUTCDate()} - ${ed.getUTCDate()}`
    }
    if (sameYear) {
      return `${fmtMonthDay(sd, true)} - ${fmtMonthDay(ed, true)}`
    }
    return `${fmtMonthDay(sd, false)} ${sd.getUTCFullYear()} - ${fmtMonthDay(ed, false)} ${ed.getUTCFullYear()}`
  }

  const single = sd || ed
  return single ? `${fmtMonthDay(single, true)}, ${single.getUTCFullYear()}` : ''
}

export function isHiringQuotationDocument(params: {
  businessDivision?: BusinessDivision | string | null
  quotationNumber?: string | null
  configuredHiringPrefix?: string | null
}): boolean {
  if (params.businessDivision === 'hiring') return true
  const qNo = (params.quotationNumber || '').trim().toUpperCase()
  if (!qNo) return false
  const cfg = (params.configuredHiringPrefix || 'W/D').trim().toUpperCase().replace(/-+$/, '')
  return (
    qNo.startsWith(`${cfg}-`) ||
    qNo.startsWith('W/D-') ||
    qNo.startsWith('W-D-') ||
    /^WD[- ]?\d/.test(qNo)
  )
}
