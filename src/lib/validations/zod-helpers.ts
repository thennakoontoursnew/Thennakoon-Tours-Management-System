import { z } from 'zod'

/**
 * Converts blank strings, null, or undefined to `null`.
 */
export function emptyToNull(val: unknown): unknown {
  if (val === undefined || val === null) return null
  if (typeof val === 'string') {
    const trimmed = val.trim()
    return trimmed.length === 0 ? null : trimmed
  }
  return val
}

/**
 * Converts blank strings, null, or undefined to `undefined` so Zod `.default(...)` applies.
 */
export function emptyToUndefined(val: unknown): unknown {
  if (val === undefined || val === null) return undefined
  if (typeof val === 'string') {
    const trimmed = val.trim()
    return trimmed.length === 0 ? undefined : trimmed
  }
  return val
}

/**
 * Normalizes an enum candidate (trimmed lowercase by default, plus optional alias mapping)
 * and coerces empty/missing inputs to `undefined` so `.default(...)` or `.optional()` works cleanly.
 */
export function preprocessEnumValue(
  val: unknown,
  aliases?: Record<string, string>,
  preserveCaseValues?: readonly string[]
): unknown {
  if (val === undefined || val === null) return undefined
  if (typeof val !== 'string') return val
  const trimmed = val.trim()
  if (trimmed.length === 0) return undefined

  if (preserveCaseValues?.includes(trimmed)) {
    return trimmed
  }

  const lower = trimmed.toLowerCase()
  if (aliases && lower in aliases) {
    return aliases[lower]
  }
  return lower
}

/**
 * Coerces numeric-like values (or `""` / null -> null or undefined).
 */
export function preprocessOptionalNumber(val: unknown): unknown {
  if (val === undefined || val === null || val === '') return null
  if (typeof val === 'number') return Number.isFinite(val) ? val : null
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (!trimmed) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : val
  }
  return val
}

/**
 * Shared optional UUID validator that safely treats `""` and whitespace as `null`.
 */
export function optionalUuidField(label: string) {
  return z.preprocess(
    emptyToNull,
    z.string().uuid(`${label}: Invalid ID format`).optional().nullable()
  )
}

/**
 * Shared required UUID validator that rejects `""` with a friendly label message.
 */
export function requiredUuidField(label: string) {
  return z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() : v),
    z.string().uuid(`${label}: Please select a valid record`)
  )
}

/**
 * Shared optional email validator that safely treats `""` and whitespace as `null`.
 */
export function optionalEmailField(label = 'Email Address') {
  return z.preprocess(
    (val) => {
      const cleaned = emptyToNull(val)
      return typeof cleaned === 'string' ? cleaned.toLowerCase() : cleaned
    },
    z.string().email(`${label}: Please enter a valid email address`).optional().nullable()
  )
}

export const COMMON_FIELD_LABELS: Record<string, string> = {
  customer_type: 'Customer Type',
  full_name: 'Full Name',
  company_name: 'Company Name',
  mobile: 'Mobile Phone',
  whatsapp: 'WhatsApp Number',
  email: 'Email Address',
  nic: 'NIC Number',
  passport_number: 'Passport Number',
  source: 'Lead Source',
  preferred_vehicle_id: 'Preferred Vehicle',
  status: 'Status',
  owner_type: 'Owner Type',
  payment_terms: 'Payment Terms',
  settlement_rule: 'Settlement Rule',
  revenue_share_pct: 'Revenue Share (%)',
  flat_rate_per_day: 'Flat Rate / Day',
  monthly_km_quota: 'Monthly KM Quota',
  owner_excess_km_rate: 'Owner Excess KM Rate',
  vehicle_name: 'Vehicle Name',
  brand: 'Brand',
  model: 'Model',
  category_id: 'Vehicle Category',
  registration_number: 'Registration Number',
  transmission: 'Transmission',
  fuel_type: 'Fuel Type',
  ownership_type: 'Ownership Type',
  vehicle_owner_id: 'Vehicle Owner',
  daily_rate: 'Daily Rate',
  license_number: 'Driving License Number',
  prospect_name: 'Prospect Name',
  priority: 'Priority Level',
  customer_id: 'Customer',
  booking_id: 'Booking',
  quotation_id: 'Quotation',
  invoice_id: 'Invoice',
  agreement_id: 'Agreement',
  extension_id: 'Extension Letter',
  vehicle_id: 'Vehicle',
  driver_id: 'Driver',
  quotation_date: 'Quotation Date',
  rental_start_date: 'Rental Start Date',
  rental_end_date: 'Rental End Date',
  discount_type: 'Discount Type',
  booking_date: 'Booking Date',
  rental_start_at: 'Rental Start Date & Time',
  rental_end_at: 'Rental End Date & Time',
  invoice_date: 'Invoice Date',
  payment_for: 'Payment Purpose',
  payment_date: 'Payment Date',
  payment_method: 'Payment Method',
  exchange_rate: 'Exchange Rate',
  amount: 'Amount',
  agreement_date: 'Agreement Date',
  terms_snapshot: 'Terms & Conditions',
  rate_type: 'Rate Type',
  items: 'Line Items',
  vehicles: 'Assigned Vehicles',
}

/**
 * Formats the first Zod validation error with a clear field label prefix when useful
 * so API clients never surface cryptic unlabelled messages like "Invalid option: ...".
 */
export function formatZodIssueError(
  error: z.ZodError,
  extraLabels?: Record<string, string>
): string {
  const issue = error.issues[0]
  if (!issue) return 'Invalid input provided.'

  const labels = extraLabels ? { ...COMMON_FIELD_LABELS, ...extraLabels } : COMMON_FIELD_LABELS
  const rawPath = issue.path
    .filter((segment) => typeof segment === 'string')
    .pop()

  const label =
    (rawPath && labels[rawPath]) ||
    (rawPath ? rawPath.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : null)

  let msg = issue.message || 'Invalid value.'
  if (/^Invalid option:/i.test(msg) && 'values' in issue && Array.isArray((issue as { values?: unknown[] }).values)) {
    const allowed = (issue as { values: unknown[] }).values.map((v) => `'${String(v)}'`).join(', ')
    msg = `Expected one of ${allowed}.`
  }

  if (!label) return msg
  if (msg.toLowerCase().startsWith(label.toLowerCase())) {
    return msg
  }
  return `${label}: ${msg}`
}

/**
 * Safely extracts an error message from an unknown caught value.
 */
export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string' && err.trim()) return err.trim()
  return fallback
}
