import { normalizeCommercialDocument } from './commercial-letterhead-utils'
import { generateUnifiedCommercialPDF } from './commercial-letterhead-pdf'
import { generateHiringQuotationPDF } from './hiring-quotation-pdf'
import { isHiringQuotationDocument } from '@/lib/divisions/hiring-quotation-defaults'

export async function generateQuotationPDF(
  quotation: Record<string, unknown>,
  companySettings?: Record<string, unknown> | null
) {
  if (!quotation) {
    throw new Error('Quotation data missing')
  }

  if (
    isHiringQuotationDocument({
      businessDivision:
        typeof quotation.business_division === 'string' ? quotation.business_division : null,
      quotationNumber:
        typeof quotation.quotation_number === 'string' ? quotation.quotation_number : null,
      configuredHiringPrefix:
        typeof companySettings?.hiring_quotation_prefix === 'string'
          ? companySettings.hiring_quotation_prefix
          : null,
    })
  ) {
    return generateHiringQuotationPDF(quotation, companySettings)
  }

  const normalized = normalizeCommercialDocument({
    kind: 'quotation',
    record: quotation,
    companySettings,
  })
  return generateUnifiedCommercialPDF(normalized, companySettings)
}
