import type { SupabaseClient } from '@supabase/supabase-js'

export interface DocumentNumberPreviews {
  colomboYear: number
  quotationNumber: string
  bookingNumber: string
  invoiceNumber: string
  receiptNumber: string
  paymentNumber: string
  agreementNumber: string
  hiringQuotationNumber: string
  hiringBookingNumber: string
  hiringInvoiceNumber: string
  hiringReceiptNumber: string
  hiringPaymentNumber: string
  hiringAgreementNumber: string
  hiringExpenseNumber: string
  hiringLeadNumber: string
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
    hiringQuotation?: string | null
    hiringQuotationStartNumber?: number | null
    hiringBooking?: string | null
    hiringInvoice?: string | null
    hiringReceipt?: string | null
    hiringAgreement?: string | null
    hiringExpense?: string | null
  }
): DocumentNumberPreviews {
  const qt = normalizeNumberPrefix(prefixes?.quotation, 'QT')
  const bk = normalizeNumberPrefix(prefixes?.booking, 'BK')
  const inv = normalizeNumberPrefix(prefixes?.invoice, 'INV')
  const rcpt = normalizeNumberPrefix(prefixes?.receipt, 'RCPT')
  const agr = normalizeNumberPrefix(prefixes?.agreement, 'AGR')

  const hQt = normalizeNumberPrefix(prefixes?.hiringQuotation, 'W/D')
  const hQtStart =
    typeof prefixes?.hiringQuotationStartNumber === 'number' &&
    Number.isFinite(prefixes.hiringQuotationStartNumber) &&
    prefixes.hiringQuotationStartNumber >= 1
      ? Math.floor(prefixes.hiringQuotationStartNumber)
      : 8120
  const hBk = normalizeNumberPrefix(prefixes?.hiringBooking, 'HBK')
  const hInv = normalizeNumberPrefix(prefixes?.hiringInvoice, 'HINV')
  const hRcpt = normalizeNumberPrefix(prefixes?.hiringReceipt, 'HRCPT')
  const hAgr = normalizeNumberPrefix(prefixes?.hiringAgreement, 'HAGR')
  const hExp = normalizeNumberPrefix(prefixes?.hiringExpense, 'HEXP')

  return {
    colomboYear: year,
    quotationNumber: `${qt}-${year}-000001`,
    bookingNumber: `${bk}-${year}-000001`,
    invoiceNumber: `${inv}-${year}-000001`,
    receiptNumber: `${rcpt}-${year}-000001`,
    paymentNumber: `PAY-${year}-000001`,
    agreementNumber: `${agr}-${year}-000001`,
    hiringQuotationNumber: `${hQt}-${String(hQtStart).padStart(4, '0')}`,
    hiringBookingNumber: `${hBk}-${year}-000001`,
    hiringInvoiceNumber: `${hInv}-${year}-000001`,
    hiringReceiptNumber: `${hRcpt}-${year}-000001`,
    hiringPaymentNumber: `HPAY-${year}-000001`,
    hiringAgreementNumber: `${hAgr}-${year}-000001`,
    hiringExpenseNumber: `${hExp}-${year}-000001`,
    hiringLeadNumber: `HLD-${year}-000001`,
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
      hiringQuotationNumber: row.hiringQuotationNumber || fallback.hiringQuotationNumber,
      hiringBookingNumber: row.hiringBookingNumber || fallback.hiringBookingNumber,
      hiringInvoiceNumber: row.hiringInvoiceNumber || fallback.hiringInvoiceNumber,
      hiringReceiptNumber: row.hiringReceiptNumber || fallback.hiringReceiptNumber,
      hiringPaymentNumber: row.hiringPaymentNumber || fallback.hiringPaymentNumber,
      hiringAgreementNumber: row.hiringAgreementNumber || fallback.hiringAgreementNumber,
      hiringExpenseNumber: row.hiringExpenseNumber || fallback.hiringExpenseNumber,
      hiringLeadNumber: row.hiringLeadNumber || fallback.hiringLeadNumber,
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

export function getDivisionSequenceEntityKey(
  baseKey:
    | 'quotation'
    | 'booking'
    | 'invoice'
    | 'receipt'
    | 'payment'
    | 'rental_agreement'
    | 'expense'
    | 'lead',
  division: 'rent_a_car' | 'hiring'
): string {
  if (division !== 'hiring') return baseKey
  switch (baseKey) {
    case 'quotation':
      return 'hiring_quotation'
    case 'booking':
      return 'hiring_booking'
    case 'invoice':
      return 'hiring_invoice'
    case 'receipt':
      return 'hiring_receipt'
    case 'payment':
      return 'hiring_payment'
    case 'rental_agreement':
      return 'hiring_agreement'
    case 'expense':
      return 'hiring_expense'
    case 'lead':
      return 'hiring_lead'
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
 * Non-consuming division-aware preview for quotations, bookings, invoices, receipts, agreements, expenses & leads.
 */
export async function previewNextDivisionNumber(
  supabase: SupabaseClient,
  baseKey:
    | 'quotation'
    | 'booking'
    | 'invoice'
    | 'receipt'
    | 'payment'
    | 'rental_agreement'
    | 'expense'
    | 'lead',
  division: 'rent_a_car' | 'hiring',
  fallbackValue?: string
): Promise<string> {
  const year = getColomboYear()
  const fbMap = buildFallbackNumberPreviews(year)
  const defaultFallback =
    division === 'hiring'
      ? {
          quotation: fbMap.hiringQuotationNumber,
          booking: fbMap.hiringBookingNumber,
          invoice: fbMap.hiringInvoiceNumber,
          receipt: fbMap.hiringReceiptNumber,
          payment: fbMap.hiringPaymentNumber,
          rental_agreement: fbMap.hiringAgreementNumber,
          expense: fbMap.hiringExpenseNumber,
          lead: fbMap.hiringLeadNumber,
        }[baseKey]
      : {
          quotation: fbMap.quotationNumber,
          booking: fbMap.bookingNumber,
          invoice: fbMap.invoiceNumber,
          receipt: fbMap.receiptNumber,
          payment: fbMap.paymentNumber,
          rental_agreement: fbMap.agreementNumber,
          expense: fbMap.expenseNumber,
          lead: fbMap.leadNumber,
        }[baseKey]
  const entityKey = getDivisionSequenceEntityKey(baseKey, division)
  return previewNextDocumentNumber(supabase, entityKey, fallbackValue || defaultFallback)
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
