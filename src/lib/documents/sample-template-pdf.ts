import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  SAMPLE_PERMITTED_DRIVERS,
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
    start_date: '2026-11-25',
    end_date: '2026-12-25',
    total_days: 30,
    rental_start_at: '2026-11-25',
    rental_end_at: '2026-12-25',
    vehicle_owner_id: isOwner ? 'sample-owner' : null,
    monthly_km_quota: 3000,
    allowed_km_per_day: 100,
    extra_km_charge: 120,
    lessee_name: isOwner ? 'Nimal Jayawardena' : 'Kamal Perera',
    lessee_nic: isOwner ? '198523401122' : '199214502345',
    lessee_dl_number: isOwner ? undefined : 'B2481920',
    lessee_phone: '+94 77 123 4567',
    lessee_alt_phone: '+94 11 285 4321',
    lessee_email: isOwner ? 'nimal.jayawardena@example.com' : 'kamal.perera@example.com',
    lessee_address: isOwner ? 'No. 18, Kandy Road, Kadawatha' : 'No. 45, Galle Road, Colombo 03',
    vehicle_make: 'Toyota',
    vehicle_model: 'Land Cruiser Prado',
    vehicle_year: 2023,
    vehicle_reg_no: 'WP CAB-4589',
    vehicle_color: 'Pearl White',
    vehicle_fuel_type: 'Diesel',
    odometer_reading: 45200,
    daily_rate: 15000,
    monthly_rate: 350000,
    payment_due_date: '25th of every month',
    security_deposit: 100000,
    advance_amount: 150000,
    delivery_fee: 2500,
    delivery_location: 'BIA Airport',
    pickup_fee: 0,
    pickup_within_business_hours: false,
    inventory_remarks: 'Refer delivery and return note',
    nominated_drivers: isOwner ? [] : SAMPLE_PERMITTED_DRIVERS,
    nominated_drivers_snapshot: isOwner ? [] : SAMPLE_PERMITTED_DRIVERS,
    lessor_officer_name: branding?.officerName || 'H B N K Dissanayaka',
    lessor_officer_nic: branding?.officerNic || '881843935V',
    lessor_officer_designation: branding?.officerDesignation || 'Technical Officer',
    lessor_officer_address:
      branding?.officerAddress ||
      companySettings?.address ||
      '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
    lessor_signature_url: branding?.officerSignatureUrl || null,
    include_lessor_signature: Boolean(branding?.officerSignatureUrl),
    lessee_1_signature_url: null,
    lessee_2_signature_url: null,
    signing_location:
      companySettings?.address ||
      '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
    witness_1_name: null,
    witness_1_id: null,
    witness_1_address: null,
    witness_1_mobile: null,
    witness_1_signature_url: null,
    witness_2_name: null,
    witness_2_id: null,
    witness_2_address: null,
    witness_2_mobile: null,
    witness_2_signature_url: null,
    lessor_representative_snapshot: {
      name: branding?.officerName || 'H B N K Dissanayaka',
      position: branding?.officerDesignation || 'Technical Officer',
      nic: branding?.officerNic || '881843935V',
      address:
        branding?.officerAddress ||
        companySettings?.address ||
        '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
      signature_url: branding?.officerSignatureUrl || null,
      include_signature: Boolean(branding?.officerSignatureUrl),
    },
    prepared_by_profile: {
      full_name: branding?.officerName || 'H B N K Dissanayaka',
      designation: branding?.officerDesignation || 'Technical Officer',
      nic: branding?.officerNic || '881843935V',
      address:
        branding?.officerAddress ||
        companySettings?.address ||
        '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
      signature_url: branding?.officerSignatureUrl || null,
    },
    lessee_snapshot: isOwner
      ? {
          full_name: 'Nimal Jayawardena',
          identifier_no: '198523401122',
          mobile: '+94 77 123 4567',
          email: 'nimal.jayawardena@example.com',
          address: 'No. 18, Kandy Road, Kadawatha',
        }
      : {
          full_name: 'Kamal Perera',
          identifier_no: '199214502345',
          driving_license_number: 'B2481920',
          mobile: '+94 77 123 4567',
          fixed_line: '+94 11 285 4321',
          email: 'kamal.perera@example.com',
          address: 'No. 45, Galle Road, Colombo 03',
        },
    vehicle_snapshot: {
      registration_number: 'WP CAB-4589',
      make: 'Toyota',
      model: 'Land Cruiser Prado',
      year: 2023,
      fuel_type: 'Diesel',
      color: 'Pearl White',
      pickup_odometer: 45200,
      monthly_km_quota: 3000,
      allowed_km_per_day: 100,
      extra_km_charge: 120,
      owner_excess_km_rate: 120,
    },
    rental_snapshot: {
      daily_rate: 15000,
      monthly_rental_rate: 350000,
      payment_due_date: '25th of every month',
      total_amount: 350000,
      refundable_deposit: 100000,
      advance_paid: 150000,
      delivery_fee: 2500,
      pickup_fee: 0,
      monthly_km_quota: 3000,
      allowed_km_per_day: 100,
      extra_km_rate: 120,
    },
    rendered_sections_snapshot: resolvedSections,
  }

  const doc = await generateAgreementPDF(sampleAgreement, mergedCompanySettings)
  doc.save(filename)
}
