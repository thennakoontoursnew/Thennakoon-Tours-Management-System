/**
 * Standardized Rental Duration & Billing Calculator
 *
 * Canonical Business Rules (Thennakoon Tours):
 *  - 1 Day   = 24 Hours (timestamps use Math.ceil(elapsedHours / 24), min 1 day;
 *                        date-only inputs use UTC day difference, min 1 day)
 *  - 1 Month = 30 Days
 *  - 1 Year  = 365 Days
 */

export const HOURS_PER_DAY = 24
export const DAYS_PER_MONTH = 30
export const DAYS_PER_YEAR = 365

const MS_PER_HOUR = 1000 * 60 * 60
const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR

export type RentalRateType = 'daily' | 'monthly' | 'yearly' | 'hourly' | 'package'

export interface RentalDurationResult {
  isValid: boolean
  hasExplicitTime: boolean
  elapsedHours: number
  totalHours: number
  totalDays: number
  monthsExact: number
  wholeMonths: number
  remainingDaysAfterMonths: number
  yearsExact: number
  wholeYears: number
  remainingDaysAfterYears: number
  formattedSummary: string
  formattedBreakdown: string
}

interface ParsedInput {
  hasExplicitTime: boolean
  hasOffset: boolean
  utcEpochMs: number
  dateOnlyUtcMs: number
}

const DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(.*))?$/

function parseDateOrTimestamp(raw: string | null | undefined, explicitTime?: string | null): ParsedInput | null {
  if (!raw) return null
  const trimmed = String(raw).trim()
  if (!trimmed) return null

  const cleanTime = (explicitTime || '').trim()
  const m = trimmed.match(DATE_PREFIX_RE)

  if (m) {
    const year = Number(m[1])
    const month = Number(m[2]) - 1
    const day = Number(m[3])
    const dateOnlyUtcMs = Date.UTC(year, month, day)

    const embeddedHour = m[4]
    const embeddedMin = m[5]
    const embeddedSec = m[6]
    const tzPart = (m[7] || '').trim()

    if (cleanTime) {
      const tm = cleanTime.match(/^(\d{2}):(\d{2})(?::(\d{2}))?/)
      if (tm) {
        const hh = Number(tm[1])
        const mm = Number(tm[2])
        const ss = tm[3] ? Number(tm[3]) : 0
        return {
          hasExplicitTime: true,
          hasOffset: false,
          utcEpochMs: Date.UTC(year, month, day, hh, mm, ss),
          dateOnlyUtcMs,
        }
      }
    }

    if (embeddedHour !== undefined && embeddedMin !== undefined) {
      const hasOffset = /^(Z|[+-]\d{2}:?\d{2})$/i.test(tzPart)
      if (hasOffset) {
        const parsedMs = Date.parse(trimmed.replace(' ', 'T'))
        if (Number.isFinite(parsedMs)) {
          return {
            hasExplicitTime: true,
            hasOffset: true,
            utcEpochMs: parsedMs,
            dateOnlyUtcMs,
          }
        }
      }
      const hh = Number(embeddedHour)
      const mm = Number(embeddedMin)
      const ss = embeddedSec ? Number(embeddedSec) : 0
      return {
        hasExplicitTime: true,
        hasOffset: false,
        utcEpochMs: Date.UTC(year, month, day, hh, mm, ss),
        dateOnlyUtcMs,
      }
    }

    return {
      hasExplicitTime: false,
      hasOffset: false,
      utcEpochMs: dateOnlyUtcMs,
      dateOnlyUtcMs,
    }
  }

  // Fallback for full Date.toString() or alternate ISO strings
  const ms = Date.parse(trimmed)
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  return {
    hasExplicitTime: true,
    hasOffset: true,
    utcEpochMs: ms,
    dateOnlyUtcMs: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  }
}

function buildResult(
  totalDays: number,
  totalHours: number,
  elapsedHours: number,
  isValid: boolean,
  hasExplicitTime: boolean
): RentalDurationResult {
  const safeDays = Math.max(1, totalDays)
  const safeHours = totalHours > 0 ? totalHours : safeDays * HOURS_PER_DAY

  const monthsExact = Number((safeDays / DAYS_PER_MONTH).toFixed(2))
  const wholeMonths = Math.floor(safeDays / DAYS_PER_MONTH)
  const remainingDaysAfterMonths = safeDays % DAYS_PER_MONTH

  const yearsExact = Number((safeDays / DAYS_PER_YEAR).toFixed(2))
  const wholeYears = Math.floor(safeDays / DAYS_PER_YEAR)
  const remainingDaysAfterYears = safeDays % DAYS_PER_YEAR

  const dayLabel = safeDays === 1 ? '1 Day' : `${safeDays} Days`
  const hrsRounded = Number.isInteger(safeHours) ? String(safeHours) : safeHours.toFixed(1)

  let formattedSummary = `${dayLabel} (${hrsRounded} Hours)`
  if (wholeYears >= 1) {
    const remMonths = Math.floor(remainingDaysAfterYears / DAYS_PER_MONTH)
    const remDays = remainingDaysAfterYears % DAYS_PER_MONTH
    const parts: string[] = [`${wholeYears} ${wholeYears === 1 ? 'Year' : 'Years'}`]
    if (remMonths > 0) parts.push(`${remMonths} ${remMonths === 1 ? 'Month' : 'Months'}`)
    if (remDays > 0) parts.push(`${remDays} ${remDays === 1 ? 'Day' : 'Days'}`)
    formattedSummary = `${parts.join(' ')} (${dayLabel})`
  } else if (wholeMonths >= 1) {
    const parts: string[] = [`${wholeMonths} ${wholeMonths === 1 ? 'Month' : 'Months'}`]
    if (remainingDaysAfterMonths > 0) {
      parts.push(`${remainingDaysAfterMonths} ${remainingDaysAfterMonths === 1 ? 'Day' : 'Days'}`)
    }
    formattedSummary = `${parts.join(' ')} (${dayLabel})`
  }

  const breakdownParts = [`${hrsRounded} hrs`]
  if (safeDays >= DAYS_PER_MONTH) {
    breakdownParts.push(`${monthsExact} mo`)
  }
  if (safeDays >= DAYS_PER_YEAR) {
    breakdownParts.push(`${yearsExact} yr`)
  }

  return {
    isValid,
    hasExplicitTime,
    elapsedHours,
    totalHours: safeHours,
    totalDays: safeDays,
    monthsExact,
    wholeMonths,
    remainingDaysAfterMonths,
    yearsExact,
    wholeYears,
    remainingDaysAfterYears,
    formattedSummary,
    formattedBreakdown: breakdownParts.join(' • '),
  }
}

/**
 * Calculates standardized rental duration using:
 *  - 1 Day = 24 Hours
 *  - 1 Month = 30 Days
 *  - 1 Year = 365 Days
 */
export function calculateRentalDuration(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  startTime?: string | null,
  endTime?: string | null
): RentalDurationResult {
  const parsedStart = parseDateOrTimestamp(startDate, startTime)
  const parsedEnd = parseDateOrTimestamp(endDate, endTime)

  if (!parsedStart || !parsedEnd) {
    return buildResult(1, HOURS_PER_DAY, HOURS_PER_DAY, false, false)
  }

  const useTimeDiff = parsedStart.hasExplicitTime && parsedEnd.hasExplicitTime

  if (useTimeDiff) {
    const diffMs = parsedEnd.utcEpochMs - parsedStart.utcEpochMs
    if (diffMs < 0) {
      return buildResult(1, HOURS_PER_DAY, 0, false, true)
    }
    const rawHours = diffMs / MS_PER_HOUR
    const totalDays = Math.max(1, Math.ceil(rawHours / HOURS_PER_DAY))
    const elapsedHours = rawHours > 0 ? Number(rawHours.toFixed(2)) : HOURS_PER_DAY
    return buildResult(totalDays, elapsedHours, Number(rawHours.toFixed(2)), true, true)
  }

  const diffMs = parsedEnd.dateOnlyUtcMs - parsedStart.dateOnlyUtcMs
  if (diffMs < 0) {
    return buildResult(1, HOURS_PER_DAY, 0, false, false)
  }

  const diffDays = Math.round(diffMs / MS_PER_DAY)
  const totalDays = Math.max(1, diffDays)
  const totalHours = totalDays * HOURS_PER_DAY

  return buildResult(totalDays, totalHours, totalHours, true, false)
}

/**
 * Converts a duration into billable units matching the chosen rate type.
 */
export function getBillableUnitsForRateType(
  duration: RentalDurationResult,
  rateType: RentalRateType = 'daily'
): number {
  switch (rateType) {
    case 'package':
      return 1
    case 'hourly':
      return Math.max(1, duration.totalHours)
    case 'monthly':
      return Math.max(0.01, duration.monthsExact)
    case 'yearly':
      return Math.max(0.01, duration.yearsExact)
    case 'daily':
    default:
      return Math.max(1, duration.totalDays)
  }
}

/**
 * Computes unit rate in target currency when switching between Daily / Monthly / Yearly / Hourly / Package rates.
 */
export function deriveUnitRateForRateType(
  baseDailyRate: number,
  rateType: RentalRateType,
  explicitMonthlyRate?: number | null
): number {
  const daily = Math.max(0, Number(baseDailyRate || 0))
  switch (rateType) {
    case 'package':
      return daily
    case 'hourly':
      return Math.round((daily / HOURS_PER_DAY) * 100) / 100
    case 'monthly':
      if (explicitMonthlyRate && Number(explicitMonthlyRate) > 0) {
        return Number(explicitMonthlyRate)
      }
      return Math.round(daily * DAYS_PER_MONTH * 100) / 100
    case 'yearly':
      if (explicitMonthlyRate && Number(explicitMonthlyRate) > 0) {
        return Math.round(Number(explicitMonthlyRate) * 12 * 100) / 100
      }
      return Math.round(daily * DAYS_PER_YEAR * 100) / 100
    case 'daily':
    default:
      return daily
  }
}

/**
 * Formats a compact UI badge summary showing 24h / 30d / 365d equivalence.
 */
export function formatDurationBreakdownBadge(duration: RentalDurationResult): string {
  const hrsStr = Number.isInteger(duration.totalHours)
    ? `${duration.totalHours}`
    : duration.totalHours.toFixed(1)
  const dayStr = `${duration.totalDays} ${duration.totalDays === 1 ? 'Day' : 'Days'}`

  const extras: string[] = []
  if (duration.totalDays >= DAYS_PER_MONTH) {
    extras.push(`${duration.monthsExact} Month${duration.monthsExact === 1 ? '' : 's'} (30d/mo)`)
  }
  if (duration.totalDays >= DAYS_PER_YEAR) {
    extras.push(`${duration.yearsExact} Year${duration.yearsExact === 1 ? '' : 's'} (365d/yr)`)
  }

  const base = `${dayStr} (${hrsStr} Hours)`
  return extras.length > 0 ? `${base} • ${extras.join(' • ')}` : base
}
