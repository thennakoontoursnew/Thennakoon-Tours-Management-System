import { normalizeCommercialDocument } from './commercial-letterhead-utils'
import { generateUnifiedCommercialPDF } from './commercial-letterhead-pdf'

export async function generateCommercialInvoicePDF(
  invoice: Record<string, unknown>,
  companySettings?: Record<string, unknown> | null
) {
  if (!invoice) {
    throw new Error('Invoice data missing')
  }
  const normalized = normalizeCommercialDocument({
    kind: 'invoice',
    record: invoice,
    companySettings,
  })
  return generateUnifiedCommercialPDF(normalized, companySettings)
}
