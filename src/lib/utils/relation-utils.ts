/**
 * Production-Hardened Relation & Data Unwrapping Utilities
 * Safely unwrap Supabase PostgREST foreign key joins (object, array, null, undefined)
 */

export function toSafeNumber(value: unknown): number {
  const num = Number(value ?? 0)
  return Number.isFinite(num) ? num : 0
}

export function toSafeString(value: unknown, fallback: string = ''): string {
  if (value === null || value === undefined) return fallback
  const str = String(value).trim()
  return str || fallback
}

export function toSafeDateString(value: unknown, fallback: string = 'N/A'): string {
  if (!value) return fallback
  const str = String(value).slice(0, 10)
  if (str.length === 10 && str.includes('-')) return str
  return fallback
}

export function unwrapSingleRelation<T extends object>(relation: unknown): T | null {
  if (!relation) return null
  if (Array.isArray(relation)) {
    const first = relation[0]
    if (first && typeof first === 'object') return first as T
    return null
  }
  if (typeof relation === 'object') return relation as T
  return null
}

export function unwrapArrayRelation<T extends object>(relation: unknown): T[] {
  if (!relation) return []
  if (Array.isArray(relation)) {
    return relation.filter((item): item is T => Boolean(item && typeof item === 'object'))
  }
  if (typeof relation === 'object') return [relation as T]
  return []
}

export function getCustomerName(customer: unknown, fallback: string = 'Customer'): string {
  const obj = unwrapSingleRelation<{ full_name?: string | null }>(customer)
  if (obj && typeof obj.full_name === 'string' && obj.full_name.trim()) {
    return obj.full_name.trim()
  }
  return fallback
}

export function getCustomerMobile(customer: unknown): string {
  const obj = unwrapSingleRelation<{ mobile?: string | null; whatsapp?: string | null }>(customer)
  if (obj) {
    if (typeof obj.mobile === 'string' && obj.mobile.trim()) return obj.mobile.trim()
    if (typeof obj.whatsapp === 'string' && obj.whatsapp.trim()) return obj.whatsapp.trim()
  }
  return ''
}

export function getInvoiceNumber(invoice: unknown, fallback: string | null = null): string | null {
  const obj = unwrapSingleRelation<{ invoice_number?: string | null }>(invoice)
  if (obj && typeof obj.invoice_number === 'string' && obj.invoice_number.trim()) {
    return obj.invoice_number.trim()
  }
  return fallback
}

export function getReceiptNumber(receipt: unknown, fallback: string | null = null): string | null {
  const list = unwrapArrayRelation<{ receipt_number?: string | null }>(receipt)
  if (list.length > 0 && typeof list[0].receipt_number === 'string' && list[0].receipt_number.trim()) {
    return list[0].receipt_number.trim()
  }
  const obj = unwrapSingleRelation<{ receipt_number?: string | null }>(receipt)
  if (obj && typeof obj.receipt_number === 'string' && obj.receipt_number.trim()) {
    return obj.receipt_number.trim()
  }
  return fallback
}

export function getReceiptId(receipt: unknown): string | null {
  const list = unwrapArrayRelation<{ id?: string | null }>(receipt)
  if (list.length > 0 && typeof list[0].id === 'string' && list[0].id.trim()) {
    return list[0].id.trim()
  }
  const obj = unwrapSingleRelation<{ id?: string | null }>(receipt)
  if (obj && typeof obj.id === 'string' && obj.id.trim()) {
    return obj.id.trim()
  }
  return null
}

export interface InvoiceDeductionItem {
  id?: string
  description: string
  amount: number
  sort_order?: number
}

export function unwrapDeductionsRelation(
  deductions: unknown,
  legacyTotalDeductions: number = 0,
  legacyDescription?: string | null
): InvoiceDeductionItem[] {
  const list = unwrapArrayRelation<InvoiceDeductionItem>(deductions)
  if (list.length > 0) {
    return list.map((item, idx) => ({
      id: item.id,
      description: toSafeString(item.description, 'Deduction'),
      amount: Math.max(0, toSafeNumber(item.amount)),
      sort_order: typeof item.sort_order === 'number' ? item.sort_order : idx,
    }))
  }

  const safeLegacyAmount = Math.max(0, toSafeNumber(legacyTotalDeductions))
  if (safeLegacyAmount > 0) {
    return [
      {
        description: toSafeString(legacyDescription, 'Deduction'),
        amount: safeLegacyAmount,
        sort_order: 0,
      },
    ]
  }

  return []
}

export interface CommercialInvoiceFinancialsInput {
  subtotal: number
  discount_amount?: number
  total_deductions?: number
  deduction_items?: InvoiceDeductionItem[]
  additional_charges?: number
  tax_rate?: number
  refundable_deposit?: number
  deposit_deductions_total?: number
  amount_paid?: number
}

export interface CommercialInvoiceFinancialsOutput {
  subtotal: number
  discountAmount: number
  deductions: number
  additionalCharges: number
  adjustedSubtotal: number
  taxRate: number
  taxAmount: number
  netAmount: number
  refundableDeposit: number
  depositDeductionsTotal: number
  deductedFromDeposit: number
  depositRefundBalance: number
  depositExcessDue: number
  amountPaid: number
  balanceDue: number
}

export function calculateCommercialInvoiceFinancials(
  input: CommercialInvoiceFinancialsInput
): CommercialInvoiceFinancialsOutput {
  const subtotal = Math.max(0, toSafeNumber(input.subtotal))
  const discountAmount = Math.max(0, toSafeNumber(input.discount_amount))

  let deductions = 0
  if (input.deduction_items && input.deduction_items.length > 0) {
    deductions = input.deduction_items.reduce((sum, item) => sum + Math.max(0, toSafeNumber(item.amount)), 0)
  } else {
    deductions = Math.max(0, toSafeNumber(input.total_deductions))
  }

  const additionalCharges = Math.max(0, toSafeNumber(input.additional_charges))
  const taxRate = Math.max(0, toSafeNumber(input.tax_rate))
  const refundableDeposit = Math.max(0, toSafeNumber(input.refundable_deposit))
  const depositDeductionsTotal = Math.max(0, toSafeNumber(input.deposit_deductions_total))
  const deductedFromDeposit = Math.min(refundableDeposit, depositDeductionsTotal)
  const depositRefundBalance = Math.max(0, refundableDeposit - depositDeductionsTotal)
  const depositExcessDue = Math.max(0, depositDeductionsTotal - refundableDeposit)
  const amountPaid = Math.max(0, toSafeNumber(input.amount_paid))

  const adjustedSubtotal = subtotal - discountAmount - deductions + additionalCharges
  const taxBase = Math.max(0, adjustedSubtotal)
  const taxAmount = (taxBase * taxRate) / 100
  const netAmount = Math.max(0, adjustedSubtotal + taxAmount + depositExcessDue)
  const balanceDue = Math.max(0, netAmount - amountPaid)

  return {
    subtotal,
    discountAmount,
    deductions,
    additionalCharges,
    adjustedSubtotal,
    taxRate,
    taxAmount,
    netAmount,
    refundableDeposit,
    depositDeductionsTotal,
    deductedFromDeposit,
    depositRefundBalance,
    depositExcessDue,
    amountPaid,
    balanceDue,
  }
}
