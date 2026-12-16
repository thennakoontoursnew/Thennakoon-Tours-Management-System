import type { SupabaseClient } from '@supabase/supabase-js'

export interface DocumentNumberPreviews {
  colomboYear: number
  quotationNumber: string
  bookingNumber: string
  invoiceNumber: string
  receiptNumber: string
  paymentNumber: string
  agreementNumber: string
  ownerAgreementNumber: string
  extensionNumber: string
  expenseNumber: string
  leadNumber: string
  maintenanceNumber: string
  inspectionNumber: string
  damageNumber: string
  customerCode: string
  vehicleCode: string
  driverCode: string
  ownerCode: string
}

/**
 * Returns the authoritative Sri Lanka (Asia/Colombo) calendar year (YYYY).
 */
export function getColomboYear(date: Date = new Date()): number {
  const isoColombo = date.toLocaleString('en-CA', { timeZone: 'Asia/Colombo' })
  const parsed = Number(isoColombo.slice(0, 4))
  return Number.isFinite(parsed) && parsed >= 2020 ? parsed : date.getUTCFullYear()
}

/**
 * Normalizes a configurable prefix by trimming whitespace and trailing dashes.
 */
export function normalizeNumberPrefix(prefix: string | null | undefined, fallback: string): string {
  const clean = String(prefix || '')
    .trim()
    .toUpperCase()
    .replace(/-+$/, '')
  if (!clean || clean === 'TT-IN') return fallback
  return clean
}

/**
 * Builds deterministic year-aware numbering strings (starting at 000001) without mutating DB counters.
 */
export function buildFallbackNumberPreviews(
  year: number = getColomboYear(),
  prefixes?: {
    quotation?: string | null
    booking?: string | null
    invoice?: string | null
    receipt?: string | null
    agreement?: string | null
  }
): DocumentNumberPreviews {
  const qt = normalizeNumberPrefix(prefixes?.quotation, 'QT')
  const bk = normalizeNumberPrefix(prefixes?.booking, 'BK')
  const inv = normalizeNumberPrefix(prefixes?.invoice, 'INV')
  const rcpt = normalizeNumberPrefix(prefixes?.receipt, 'RCPT')
  const agr = normalizeNumberPrefix(prefixes?.agreement, 'AGR')

  return {
    colomboYear: year,
    quotationNumber: `${qt}-${year}-000001`,
    bookingNumber: `${bk}-${year}-000001`,
    invoiceNumber: `${inv}-${year}-000001`,
    receiptNumber: `${rcpt}-${year}-000001`,
    paymentNumber: `PAY-${year}-000001`,
    agreementNumber: `${agr}-${year}-000001`,
    ownerAgreementNumber: `OWN-AGR-${year}-000001`,
    extensionNumber: `EXT-${year}-000001`,
    expenseNumber: `EXP-${year}-000001`,
    leadNumber: `LD-${year}-000001`,
    maintenanceNumber: `MNT-${year}-000001`,
    inspectionNumber: `INS-${year}-000001`,
    damageNumber: `DMG-${year}-000001`,
    customerCode: 'CUS-000001',
    vehicleCode: 'VEH-000001',
    driverCode: 'DRV-000001',
    ownerCode: 'OWN-000001',
  }
}

/**
 * Fetches live non-consuming previews of the next sequential number for every entity & document.
 */
export async function fetchDocumentNumberPreviews(
  supabase: SupabaseClient,
  targetYear?: number
): Promise<DocumentNumberPreviews> {
  const year = targetYear ?? getColomboYear()
  const fallback = buildFallbackNumberPreviews(year)
  try {
    const { data, error } = await supabase.rpc('preview_all_document_numbers', {
      p_target_year: targetYear ?? null,
    })
    if (error || !data || typeof data !== 'object') {
      return fallback
    }
    const row = data as Partial<DocumentNumberPreviews>
    return {
      colomboYear: typeof row.colomboYear === 'number' ? row.colomboYear : year,
      quotationNumber: row.quotationNumber || fallback.quotationNumber,
      bookingNumber: row.bookingNumber || fallback.bookingNumber,
      invoiceNumber: row.invoiceNumber || fallback.invoiceNumber,
      receiptNumber: row.receiptNumber || fallback.receiptNumber,
      paymentNumber: row.paymentNumber || fallback.paymentNumber,
      agreementNumber: row.agreementNumber || fallback.agreementNumber,
      ownerAgreementNumber: row.ownerAgreementNumber || fallback.ownerAgreementNumber,
      extensionNumber: row.extensionNumber || fallback.extensionNumber,
      expenseNumber: row.expenseNumber || fallback.expenseNumber,
      leadNumber: row.leadNumber || fallback.leadNumber,
      maintenanceNumber: row.maintenanceNumber || fallback.maintenanceNumber,
      inspectionNumber: row.inspectionNumber || fallback.inspectionNumber,
      damageNumber: row.damageNumber || fallback.damageNumber,
      customerCode: row.customerCode || fallback.customerCode,
      vehicleCode: row.vehicleCode || fallback.vehicleCode,
      driverCode: row.driverCode || fallback.driverCode,
      ownerCode: row.ownerCode || fallback.ownerCode,
    }
  } catch {
    return fallback
  }
}

/**
 * Non-consuming preview for a single entity/document number (for UI forms & drafts).
 */
export async function previewNextDocumentNumber(
  supabase: SupabaseClient,
  entityKey: string,
  fallbackValue: string
): Promise<string> {
  try {
    const { data, error } = await supabase.rpc('preview_next_document_number', {
      p_entity_key: entityKey,
    })
    if (!error && typeof data === 'string' && data.trim()) {
      return data.trim()
    }
  } catch {
    // fallback below
  }
  return fallbackValue
}

/**
 * Reconciles a counter back to committed table MAX if a multi-step JS action had to delete a newly created parent row.
 */
export async function resyncDocumentCounterSafe(
  supabase: SupabaseClient,
  entityKey: string
): Promise<void> {
  try {
    await supabase.rpc('resync_document_counter', { p_entity_key: entityKey })
  } catch {
    // non-fatal
  }
}
