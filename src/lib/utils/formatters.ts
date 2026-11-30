/**
 * Central String & Date Utility Helpers
 */

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function parseDatePartsSafe(val: unknown): { day: number; monthIndex: number; year: number } | null {
  if (val === null || val === undefined || val === '') return null
  try {
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return null
      return { day: val.getDate(), monthIndex: val.getMonth(), year: val.getFullYear() }
    }

    const str = String(val).trim()
    if (!str || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') return null

    // 1. ISO date prefix YYYY-MM-DD (or YYYY-MM-DDTHH:mm...)
    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/)
    if (isoMatch) {
      const year = Number(isoMatch[1])
      const month = Number(isoMatch[2])
      const day = Number(isoMatch[3])
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { day, monthIndex: month - 1, year }
      }
    }

    // 2. Slash format DD/MM/YYYY
    const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (slashMatch) {
      const day = Number(slashMatch[1])
      const month = Number(slashMatch[2])
      const year = Number(slashMatch[3])
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { day, monthIndex: month - 1, year }
      }
    }

    // 3. Ordinal English string e.g. "25th November 2026" or "25th Nov 2026"
    const ordinalStrMatch = str.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?([A-Za-z]+),?\s+(\d{4})$/i)
    if (ordinalStrMatch) {
      const day = Number(ordinalStrMatch[1])
      const monthToken = ordinalStrMatch[2].toLowerCase()
      const year = Number(ordinalStrMatch[3])
      const monthIndex = MONTH_NAMES_FULL.findIndex(
        (m, idx) => m.toLowerCase() === monthToken || MONTH_NAMES_SHORT[idx].toLowerCase() === monthToken
      )
      if (monthIndex !== -1 && day >= 1 && day <= 31) {
        return { day, monthIndex, year }
      }
    }

    // 4. Generic JS Date fallback
    const dateObj = new Date(str)
    if (!isNaN(dateObj.getTime())) {
      return { day: dateObj.getDate(), monthIndex: dateObj.getMonth(), year: dateObj.getFullYear() }
    }
    return null
  } catch {
    return null
  }
}

/**
 * Returns standard ASCII ordinal suffix for a given day number (1..31).
 * Examples: 1 -> "st", 2 -> "nd", 3 -> "rd", 4 -> "th", 21 -> "st", 22 -> "nd", 23 -> "rd", 31 -> "st"
 */
export function getOrdinalSuffix(day: number): string {
  if (isNaN(day) || day < 1 || day > 31) return 'th'
  const j = day % 10
  const k = day % 100
  if (j === 1 && k !== 11) {
    return 'st'
  }
  if (j === 2 && k !== 12) {
    return 'nd'
  }
  if (j === 3 && k !== 13) {
    return 'rd'
  }
  return 'th'
}

/**
 * Legacy compatibility alias for getOrdinalSuffix.
 */
export function getOrdinalSuperscriptSuffix(day: number): string {
  return getOrdinalSuffix(day)
}

/**
 * Formats a day number with its ordinal suffix.
 * Example: 26 -> "26th", 1 -> "1st", 2 -> "2nd", 3 -> "3rd"
 */
export function formatDayOrdinal(day: number): string {
  return `${day}${getOrdinalSuffix(day)}`
}

/**
 * Legacy compatibility alias for formatDayOrdinal.
 */
export function formatDayOrdinalUnicode(day: number): string {
  return formatDayOrdinal(day)
}

/**
 * Formats a date input (ISO date string, DD/MM/YYYY, ordinal string, or Date)
 * to ONLY the ordinal day of the month (e.g. "1st", "2nd", "3rd", "11th", "21st", "25th").
 */
export function formatOrdinalDay(dateInput: unknown): string {
  if (typeof dateInput === 'number' && Number.isInteger(dateInput) && dateInput >= 1 && dateInput <= 31) {
    return `${dateInput}${getOrdinalSuffix(dateInput)}`
  }
  const parts = parseDatePartsSafe(dateInput)
  if (!parts) return ''
  return `${parts.day}${getOrdinalSuffix(parts.day)}`
}

/**
 * Extracts full English month name only (e.g. "November") from a date input.
 */
export function formatMonthName(dateInput: unknown): string {
  const parts = parseDatePartsSafe(dateInput)
  if (!parts) return ''
  return MONTH_NAMES_FULL[parts.monthIndex] || ''
}

/**
 * Extracts 4-digit year string only (e.g. "2026") from a date input.
 */
export function formatYearOnly(dateInput: unknown): string {
  const parts = parseDatePartsSafe(dateInput)
  if (!parts) return ''
  return String(parts.year)
}

/**
 * Standardized System-Wide Plain Text Ordinal Date Formatter
 * Output format: [D][st/nd/rd/th] [Mon] [YYYY]
 * Examples: "28th Aug 2026", "1st Sep 2026", "2nd Oct 2026", "3rd Nov 2026"
 */
export function formatDateOrdinal(val: unknown): string {
  if (val === null || val === undefined || val === '') return ''
  try {
    const str = String(val).trim()
    if (!str || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') return ''

    // If YYYY-MM-DD string without time, parse parts directly to prevent UTC timezone shifts
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [y, m, d] = str.split('-').map(Number)
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${d}${getOrdinalSuffix(d)} ${MONTH_NAMES_SHORT[m - 1]} ${y}`
      }
    }

    const dateObj = new Date(str)
    if (isNaN(dateObj.getTime())) return ''

    const day = dateObj.getDate()
    const month = MONTH_NAMES_SHORT[dateObj.getMonth()]
    const year = dateObj.getFullYear()

    return `${day}${getOrdinalSuffix(day)} ${month} ${year}`
  } catch {
    return ''
  }
}

/**
 * Legacy compatibility alias for formatDateOrdinal.
 */
export function formatDateOrdinalUnicode(val: unknown): string {
  return formatDateOrdinal(val)
}

/**
 * Formats a rental period with plain text ordinal dates and inclusive day count.
 * Example: "28th Aug 2026 to 27th Sep 2026 (30 Days)"
 */
export function formatRentalPeriodOrdinal(
  startDateStr: unknown,
  endDateStr: unknown,
  days?: number | null
): string {
  const startFmt = formatDateOrdinal(startDateStr)
  const endFmt = formatDateOrdinal(endDateStr)

  if (!startFmt && !endFmt) return ''
  if (startFmt && !endFmt) return startFmt
  if (!startFmt && endFmt) return endFmt

  const totalDays = days && days > 0 ? days : calculateRentalDays(String(startDateStr), String(endDateStr))
  return `${startFmt} to ${endFmt} (${totalDays} Days)`
}

/**
 * Legacy compatibility alias for formatRentalPeriodOrdinal.
 */
export function formatRentalPeriodOrdinalUnicode(
  startDateStr: unknown,
  endDateStr: unknown,
  days?: number | null
): string {
  return formatRentalPeriodOrdinal(startDateStr, endDateStr, days)
}

/**
 * Normalizes literal '\\n' strings into actual line break characters ('\n').
 * Ensures textareas and PDFs render proper line breaks without literal backslash-n artifacts.
 */
export function normalizeNewlines(text: string | null | undefined): string {
  if (!text) return ''
  return text.replace(/\\n/g, '\n')
}

/**
 * Calculates rental days between start and end date strings (YYYY-MM-DD).
 * Rule: Same start and end date = 1 rental day.
 * Inclusive calendar-day calculation: July 15 to July 16 = 2 days.
 */
export function calculateRentalDays(startDateStr: string | null | undefined, endDateStr: string | null | undefined): number {
  if (!startDateStr || !endDateStr) return 1
  try {
    const sClean = String(startDateStr).split('T')[0]
    const eClean = String(endDateStr).split('T')[0]
    const sParts = sClean.split('-').map(Number)
    const eParts = eClean.split('-').map(Number)
    if (sParts.length < 3 || eParts.length < 3 || sParts.some(isNaN) || eParts.some(isNaN)) return 1

    const startUtc = Date.UTC(sParts[0], sParts[1] - 1, sParts[2])
    const endUtc = Date.UTC(eParts[0], eParts[1] - 1, eParts[2])

    if (endUtc < startUtc) return 1

    const diffMs = endUtc - startUtc
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

    return diffDays + 1
  } catch {
    return 1
  }
}

/**
 * Normalizes Sri Lankan phone numbers into international country code format (94XXXXXXXXX).
 */
export function normalizeSriLankanPhone(phone: string | null | undefined): string {
  if (!phone) return ''
  let clean = String(phone).replace(/[^0-9]/g, '')
  if (!clean) return ''

  if (clean.startsWith('94') && clean.length >= 11) {
    return clean
  }

  if (clean.startsWith('0')) {
    return '94' + clean.slice(1)
  }

  if (clean.length === 9 && clean.startsWith('7')) {
    return '94' + clean
  }

  return clean
}

/**
 * Builds the standard pre-filled WhatsApp quotation message text.
 */
export function buildWhatsAppQuotationMessage(quotation: any, companyName: string = 'Thennakoon Tours'): string {
  const customerName = quotation?.customer?.full_name || 'Valued Customer'
  const quotationNumber = quotation?.quotation_number || 'N/A'
  const grandTotal = Number(quotation?.grand_total || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })
  const rentalStart = formatDateOrdinal(quotation?.rental_start_date) || 'N/A'
  const rentalEnd = formatDateOrdinal(quotation?.rental_end_date) || 'N/A'

  const currency = quotation?.currency || 'LKR'
  return `Hello ${customerName},\n\nPlease find your Quotation (${quotationNumber}) details:\n\nAmount: ${currency} ${grandTotal}\n\nRental Dates:\n${rentalStart} to ${rentalEnd}\n\nThank you,\n${companyName}`
}

export const SUPPORTED_CURRENCIES = ['LKR', 'USD', 'EUR', 'GBP', 'AUD'] as const
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number]

export const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
  LKR: 1,
  USD: 300,
  EUR: 325,
  GBP: 380,
  AUD: 195,
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  LKR: 'Rs.',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AUD: 'A$',
}

/**
 * Dynamically formats monetary amounts according to the passed currency code.
 * Defaults cleanly to LKR if not specified.
 * Examples:
 *   formatCurrency(1500) -> "LKR 1,500.00"
 *   formatCurrency(150, 'USD') -> "USD 150.00"
 *   formatCurrency(250, 'EUR') -> "EUR 250.00"
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  currency: string = 'LKR'
): string {
  const num = Number(amount ?? 0)
  const validNum = isNaN(num) ? 0 : num
  const formatted = validNum.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const cur = (currency || 'LKR').toUpperCase().trim()
  return `${cur} ${formatted}`
}

/**
 * Returns the short currency symbol if known, or the 3-letter code otherwise.
 */
export function getCurrencySymbol(currency: string = 'LKR'): string {
  const cur = (currency || 'LKR').toUpperCase().trim()
  return CURRENCY_SYMBOLS[cur] || cur
}

export function buildWhatsAppQuotationUrl(quotation: any, companyName: string = 'Thennakoon Tours'): string {
  const messageText = buildWhatsAppQuotationMessage(quotation, companyName)
  const cust = quotation?.customer || {}
  
  const rawPhone =
    cust.whatsapp ||
    quotation?.whatsapp_snapshot ||
    cust.mobile_phone ||
    cust.mobile ||
    cust.phone ||
    quotation?.customer_phone ||
    ''

  const phone = normalizeSriLankanPhone(rawPhone)
  const encodedMsg = encodeURIComponent(messageText)

  const url = phone
    ? `https://wa.me/${phone}?text=${encodedMsg}`
    : `https://wa.me/?text=${encodedMsg}`

  return url
}
