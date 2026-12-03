import { normalizeCommercialDocument } from './commercial-letterhead-utils'
import { generateUnifiedCommercialPDF } from './commercial-letterhead-pdf'

export async function generateQuotationPDF(
  quotation: Record<string, unknown>,
  companySettings?: Record<string, unknown> | null
) {
  if (!quotation) {
    throw new Error('Quotation data missing')
  }
  const normalized = normalizeCommercialDocument({
    kind: 'quotation',
    record: quotation,
    companySettings,
  })
  return generateUnifiedCommercialPDF(normalized, companySettings)
}
