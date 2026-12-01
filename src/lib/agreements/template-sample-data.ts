import {
  resolveAgreementSections,
  type AgreementSection,
} from './section-template-renderer'
import {
  formatPermittedDriversBlockHtml,
  type PermittedDriver,
} from './schedule-utils'

export const SAMPLE_PERMITTED_DRIVERS: PermittedDriver[] = [
  { name: 'Sandun Janaka Dissanayaka', license_number: 'B1237740' },
  { name: 'Jayathu Pathmasha Hewage', license_number: 'B5087391' },
]

export interface SampleTemplateBranding {
  officerName?: string
  officerDesignation?: string
  officerNic?: string | null
  officerAddress?: string | null
  officerSignatureUrl?: string | null
  companySealUrl?: string | null
  letterheadUrl?: string | null
  companyName?: string | null
}

export interface CompanySettingsPreview {
  company_name?: string | null
  address?: string | null
  company_seal_url?: string | null
  letterhead_url?: string | null
  signature_url?: string | null
}

/**
 * Returns realistic Sri Lankan fleet rental sample values for every supported merge tag
 * across User Agreements, Owner Agreements, User Extension Letters, and Owner Extension Letters.
 */
export function getSampleTemplateVariables(
  templateType: string,
  branding?: SampleTemplateBranding
): Record<string, string> {
  const normalizedType = templateType === 'rental_agreement' ? 'user_agreement' : templateType
  const isOwner =
    normalizedType === 'owner_agreement' || normalizedType === 'owner_extension_letter'

  return {
    // Reference numbers
    agreement_number: 'AGR-2026-00018',
    extension_number: 'EXT-2026-00004',
    original_agreement_ref: 'AGR-2026-00018 dated 25th November 2026',

    // Dates & ordinals
    agreement_date: '25th November 2026',
    agreement_day: '25th',
    agreement_date_day: '25th',
    agreement_month: 'November',
    agreement_year: '2026',
    start_date: '25th November 2026',
    end_date: '25th December 2026',
    handover_date: '25th November 2026',
    rental_start: '25th November 2026',
    rental_end: '25th December 2026',
    new_end_date: '25th January 2027',
    issue_date: '30th November 2026',
    issue_day: '30th',
    end_day: '25th',
    payment_day: '25th',
    term_duration: '01 MONTH',
    rental_period: '30 Days (25th November 2026 to 25th December 2026)',
    extension_duration_label: '01 Month',

    // Customer / Lessee
    lessee_name: 'Kamal Perera',
    lessee_nic: '199214502345',
    lessee_dl_number: 'B2481920',
    lessee_address: 'No. 45, Galle Road, Colombo 03',
    lessee_phone: '+94 77 123 4567',
    lessee_alt_phone: '+94 11 285 4321',
    lessee_email: 'kamal.perera@example.com',

    // Owner / Lessor
    owner_name: 'Nimal Jayawardena',
    owner_nic: '198523401122',
    owner_address: 'No. 18, Kandy Road, Kadawatha',
    owner_phone: '+94 77 123 4567',
    owner_email: 'nimal.jayawardena@example.com',

    // Recipient (context-aware for extension letters)
    recipient_name: isOwner ? 'Nimal Jayawardena' : 'Kamal Perera',

    // Vehicle
    vehicle_make_model: 'Toyota Land Cruiser Prado (2023)',
    vehicle_model: 'Toyota Land Cruiser Prado (2023)',
    vehicle_reg_no: 'WP CAB-4589',
    vehicle_name: 'Toyota Land Cruiser Prado (WP CAB-4589)',
    chassis_no: 'KDJ150-0084521',
    engine_no: '1GD-FTV-49102',
    vehicle_fuel_type: 'Diesel',
    fuel_type: 'Diesel',
    vehicle_color: 'Pearl White',
    color: 'Pearl White',
    odometer_reading: '45,200 KM',

    // Rates & mileage
    monthly_rate: 'LKR 350,000.00',
    monthly_rental: '350,000',
    payment_due_date: '25th of every month',
    total_rental: '350,000',
    daily_rate: 'LKR 15,000.00',
    security_deposit: 'LKR 100,000.00',
    deposit_amount: '100,000',
    advance_paid: 'LKR 150,000.00',
    delivery_fee: 'LKR 2,500.00',
    delivery_location: 'BIA Airport',
    pickup_fee: 'LKR 0.00',
    pickup_window: '☐ From (8.am to 6.P.M)',
    pickup_within_business_hours: 'false',
    monthly_km_quota: '3,000',
    km_limit: '3,000',
    allowed_km_per_day: '100',
    extra_km_charge: 'LKR 120.00',
    excess_km_rate: '120',
    service_km: '5,000',
    renewal_charge: '3,000',
    renewal_amount: '350,000.00',
    currency: 'LKR',

    // Bank details
    bank_account_name: 'Nimal Jayawardena',
    bank_name: 'Commercial Bank of Ceylon',
    bank_branch: 'Kadawatha Branch',
    bank_account_no: '800492018402',

    // Signatories & witnesses
    lessor_officer_nic: branding?.officerNic || '881843935V',
    lessor_officer_designation: branding?.officerDesignation || 'Technical Officer',
    lessor_officer_name: branding?.officerName || 'H B N K Dissanayaka',
    lessor_officer_address:
      branding?.officerAddress ||
      '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
    signing_location: '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
    execution_location: '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka',
    company_rep_name: branding?.officerName || 'H B N K Dissanayaka',
    company_rep_designation: branding?.officerDesignation || 'Technical Officer',
    company_rep_nic: branding?.officerNic || '881843935V',
    witness_1_name: '………………………………',
    witness_1_id: '………………………………',
    witness_1_address: '………………………………',
    witness_1_mobile: '………………………………',
    witness_2_name: '………………………………',
    witness_2_id: '………………………………',
    witness_2_address: '………………………………',
    witness_2_mobile: '………………………………',
    company_witness_name: 'Kavindu Senanayake',
    company_witness_nic: '199610294820',
    owner_witness_name: 'Dinesh Perera',
    owner_witness_nic: '198520391820',
    owner_witness_address: 'No. 12, Park Road, Nugegoda',
    owner_witness_phone: '+94 77 443 2211',

    // Notes
    inventory_remarks: 'Refer delivery and return note',
    nominated_drivers_block: formatPermittedDriversBlockHtml(SAMPLE_PERMITTED_DRIVERS),
    permitted_drivers: formatPermittedDriversBlockHtml(SAMPLE_PERMITTED_DRIVERS),
    special_remarks: 'Routine maintenance and inspection scheduled every 5,000 Km.',
    special_notes: 'Vehicle must be returned with a full tank of Diesel.',
    custom_notes:
      'All routine servicing intervals remain every 5,000 Km. Excess mileage beyond 3,000 Km/month is billed at LKR 120.00 per Km.',
  }
}

export function isExtensionTemplateType(templateType: string): boolean {
  return (
    templateType === 'user_extension_letter' || templateType === 'owner_extension_letter'
  )
}

export function isOwnerTemplateType(templateType: string): boolean {
  return (
    templateType === 'owner_agreement' || templateType === 'owner_extension_letter'
  )
}

export function resolveSampleTemplateSections(
  templateType: string,
  sections: AgreementSection[],
  branding?: SampleTemplateBranding
): AgreementSection[] {
  const vars = getSampleTemplateVariables(templateType, branding)
  return resolveAgreementSections(sections, vars)
}
