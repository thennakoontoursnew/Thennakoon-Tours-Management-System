import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  isExtensionTemplateType,
  isOwnerTemplateType,
  resolveSampleTemplateSections,
  type CompanySettingsPreview,
  type SampleTemplateBranding,
} from '@/lib/agreements/template-sample-data'
import { generateAgreementPDF } from './agreement-pdf'
import { generateExtensionLetterPDF } from './extension-letter-pdf'

export interface DownloadSampleTemplatePdfOptions {
  documentType: string
  sections: AgreementSection[]
  branding?: SampleTemplateBranding
  companySettings?: CompanySettingsPreview | null
}

/**
 * Generates and downloads a realistic sample PDF for any Agreement or Extension Letter template
 * using the production jsPDF engines.
 */
export async function downloadSampleTemplatePdf({
  documentType,
  sections,
  branding,
  companySettings,
}: DownloadSampleTemplatePdfOptions): Promise<void> {
  const normalizedType = documentType === 'rental_agreement' ? 'user_agreement' : documentType
  const isOwner = isOwnerTemplateType(normalizedType)
  const isExtension = isExtensionTemplateType(normalizedType)
  const resolvedSections = resolveSampleTemplateSections(normalizedType, sections, branding)

  const mergedCompanySettings = {
    ...(companySettings || {}),
    company_name: companySettings?.company_name || branding?.companyName || 'Thennakoon Tours (Pvt) Ltd',
    company_seal_url: companySettings?.company_seal_url ?? branding?.companySealUrl ?? null,
    letterhead_url:
      companySettings?.letterhead_url ?? branding?.letterheadUrl ?? '/documents/thennakoon-tours-letterhead.png',
  }

  const filename = `Sample_${normalizedType}_Preview.pdf`

  if (isExtension) {
    const sampleExtension = {
      is_sample_preview: true,
      agreement_type: isOwner ? 'owner' : 'user',
      extension_number: 'EXT-2026-00004',
      recipient_name: isOwner ? 'Nimal Jayawardena' : 'Kamal Perera',
      vehicle_reg_no: 'WP CAB-4589',
      original_agreement_ref: 'AGR-2026-00018 dated 25th November 2026',
      extension_period_type: 'fixed',
      extension_duration_label: '01 Month',
      new_end_date: '2027-01-25',
      renewal_amount: 350000,
      currency: 'LKR',
      issued_by_name: branding?.officerName || 'Authorized Officer',
      issued_by_designation: branding?.officerDesignation || 'Operations Manager',
      issued_by_signature_url: branding?.officerSignatureUrl || null,
      rendered_sections_snapshot: resolvedSections,
    }

    const sampleParent = {
      monthly_km_quota: 3000,
      allowed_km_per_day: 100,
      extra_km_charge: 120,
      vehicle: {
        monthly_km_quota: 3000,
        allowed_km_per_day: 100,
        extra_km_charge: 120,
        owner_excess_km_rate: 120,
      },
    }

    const doc = await generateExtensionLetterPDF(
      sampleExtension,
      mergedCompanySettings,
      sampleParent
    )
    doc.save(filename)
    return
  }

  const sampleAgreement = {
    is_sample_preview: true,
    agreement_number: 'AGR-2026-00018',
    agreement_date: '2026-11-25',
    rental_start_at: '2026-11-25',
    rental_end_at: '2026-12-25',
    vehicle_owner_id: isOwner ? 'sample-owner' : null,
    monthly_km_quota: 3000,
    allowed_km_per_day: 100,
    extra_km_charge: 120,
    prepared_by_profile: {
      signature_url: branding?.officerSignatureUrl || null,
    },
    lessee_snapshot: isOwner
      ? {
          full_name: 'Nimal Jayawardena',
          identifier_no: '198523401122',
          mobile: '+94 77 123 4567',
          address: 'No. 18, Kandy Road, Kadawatha',
        }
      : {
          full_name: 'Kamal Perera',
          identifier_no: '199214502345',
          mobile: '+94 77 123 4567',
          address: 'No. 45, Galle Road, Colombo 03',
        },
    vehicle_snapshot: {
      registration_number: 'WP CAB-4589',
      make: 'Toyota',
      model: 'Land Cruiser Prado',
      fuel_type: 'Diesel',
      color: 'Pearl White',
      monthly_km_quota: 3000,
      allowed_km_per_day: 100,
      extra_km_charge: 120,
      owner_excess_km_rate: 120,
    },
    rental_snapshot: {
      daily_rate: 15000,
      total_amount: 350000,
      refundable_deposit: 100000,
      monthly_km_quota: 3000,
      allowed_km_per_day: 100,
      extra_km_rate: 120,
    },
    rendered_sections_snapshot: resolvedSections,
  }

  const doc = await generateAgreementPDF(sampleAgreement, mergedCompanySettings)
  doc.save(filename)
}
