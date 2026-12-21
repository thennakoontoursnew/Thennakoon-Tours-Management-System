import { createClient } from '@/lib/supabase/client'
import type { UserAgreementFormData } from '@/lib/agreements/user-agreement-service'
import {
  DEFAULT_OWNER_AGREEMENT_SECTIONS,
  DEFAULT_USER_AGREEMENT_SECTIONS,
  resolveAgreementSections,
  sectionsToMarkdown,
} from '@/lib/agreements/section-template-renderer'
import {
  DEFAULT_LESSOR_BRANCH_ADDRESS,
  buildUserScheduleTemplateVariables,
  formatPermittedDriversBlockHtml,
  normalizePermittedDrivers,
} from '@/lib/agreements/schedule-utils'
import { USER_AGREEMENT_COMPANY_REG_NO, USER_AGREEMENT_VERSION } from '@/lib/agreements/templates/user-agreement-v1'
import { formatMonthName, formatOrdinalDay, formatYearOnly, normalizeNewlines } from '@/lib/utils/formatters'
import type { ExpenseVoucherBreakdownItem, ExpenseVoucherData } from './expense-voucher-pdf'

let cachedCompanySettings: Record<string, unknown> | null | undefined

/**
 * Lazily fetches company_settings once in client components when SSR props didn't supply it.
 */
export async function fetchClientCompanySettingsCached(): Promise<Record<string, unknown> | null> {
  if (cachedCompanySettings !== undefined) {
    return cachedCompanySettings
  }
  try {
    const supabase = createClient()
    const { data } = await supabase.from('company_settings').select('*').limit(1).maybeSingle()
    cachedCompanySettings = (data as Record<string, unknown> | null) || null
    return cachedCompanySettings
  } catch {
    return null
  }
}

export interface QuotationPreviewFormState {
  business_division?: 'rent_a_car' | 'hiring' | string
  nature_of_quotation?: string
  delivery_date_label?: string
  payment_terms?: string
  due_date?: string
  quotation_number?: string
  status?: string
  quotation_date: string
  rental_start_date: string
  rental_end_date: string
  pickup_location?: string
  dropoff_location?: string
  destination?: string
  passenger_count?: number
  purpose?: string
  currency: string
  exchange_rate: number
  discount_type: string
  discount_value: number
  tax_rate: number
  refundable_deposit: number
  additional_charges: number
  notes?: string
  special_notes?: string
  important_message?: string
  bank_account_name_snapshot?: string
  bank_name_snapshot?: string
  bank_branch_snapshot?: string
  bank_account_number_snapshot?: string
  bank_swift_code_snapshot?: string
  payment_instructions_snapshot?: string
  prepared_by_name_snapshot?: string
  prepared_by_designation_snapshot?: string
  company_name_snapshot?: string
  terms_and_conditions_snapshot?: string
}

export interface QuotationPreviewLineItem {
  vehicle_id?: string | null
  description?: string
  quantity?: number
  number_of_days?: number
  unit_rate?: number
  driver_charge?: number
  additional_charge?: number
  allowed_km?: number | null
  extra_km_charge?: number | null
}

export interface QuotationPreviewVehicleRef {
  id: string
  vehicle_name?: string | null
  registration_number?: string | null
  manufacture_year?: number | null
}

/**
 * Builds a complete unsaved quotation snapshot compatible with generateQuotationPDF.
 */
export function buildQuotationPreviewPayload(params: {
  formData: QuotationPreviewFormState
  customer?: Record<string, unknown> | null
  vehicles: QuotationPreviewVehicleRef[]
  items: QuotationPreviewLineItem[]
  subtotal: number
  discountAmount: number
  taxAmount: number
  grandTotal: number
}): Record<string, unknown> {
  const { formData, customer, vehicles, items, subtotal, discountAmount, taxAmount, grandTotal } = params
  const vehicleMap = new Map(vehicles.map((v) => [v.id, v]))

  const normalizedItems = items.map((it, idx) => {
    const veh = it.vehicle_id ? vehicleMap.get(it.vehicle_id) : null
    const numDays = Math.max(0.01, Number(it.number_of_days || 1))
    const qty = Math.max(1, Number(it.quantity || 1))
    const unitRate = Math.max(0, Number(it.unit_rate || 0))
    const driverCharge = Math.max(0, Number(it.driver_charge || 0))
    const additionalCharge = Math.max(0, Number(it.additional_charge || 0))
    const lineTotal = numDays * unitRate * qty + driverCharge + additionalCharge

    return {
      id: `preview-item-${idx}`,
      vehicle_id: it.vehicle_id || null,
      description: it.description || 'Vehicle Rental Service',
      vehicle_name_snapshot: veh?.vehicle_name || null,
      vehicle_registration_snapshot: veh?.registration_number || null,
      vehicle_year_snapshot: veh?.manufacture_year || null,
      quantity: qty,
      number_of_days: numDays,
      unit_rate: unitRate,
      driver_charge: driverCharge,
      additional_charge: additionalCharge,
      allowed_km: it.allowed_km !== undefined && it.allowed_km !== null ? Number(it.allowed_km) : null,
      extra_km_charge:
        it.extra_km_charge !== undefined && it.extra_km_charge !== null ? Number(it.extra_km_charge) : null,
      line_total: lineTotal,
    }
  })

  return {
    id: 'draft-preview',
    business_division: formData.business_division === 'hiring' ? 'hiring' : 'rent_a_car',
    nature_of_quotation: formData.nature_of_quotation || '',
    delivery_date_label: formData.delivery_date_label || '',
    payment_terms: formData.payment_terms || '',
    due_date: formData.due_date || '',
    quotation_number:
      formData.quotation_number ||
      (formData.business_division === 'hiring' ? 'W/D-PREVIEW' : 'DRAFT PREVIEW'),
    status: formData.status || 'draft',
    quotation_date: formData.quotation_date,
    rental_start_date: formData.rental_start_date,
    rental_end_date: formData.rental_end_date,
    pickup_location: formData.pickup_location || '',
    dropoff_location: formData.dropoff_location || '',
    destination: formData.destination || '',
    passenger_count: Number(formData.passenger_count || 1),
    purpose: formData.purpose || '',
    currency: formData.currency || 'LKR',
    exchange_rate: Number(formData.exchange_rate || 1.0),
    subtotal,
    discount_type: formData.discount_type,
    discount_value: Number(formData.discount_value || 0),
    discount_amount: discountAmount,
    tax_rate: Number(formData.tax_rate || 0),
    tax_amount: taxAmount,
    refundable_deposit: Number(formData.refundable_deposit || 0),
    additional_charges: Number(formData.additional_charges || 0),
    grand_total: grandTotal,
    notes: formData.notes || '',
    special_notes: normalizeNewlines(formData.special_notes),
    important_message: normalizeNewlines(formData.important_message),
    terms_and_conditions: normalizeNewlines(formData.terms_and_conditions_snapshot),
    terms_and_conditions_snapshot: normalizeNewlines(formData.terms_and_conditions_snapshot),
    bank_account_name_snapshot: formData.bank_account_name_snapshot || '',
    bank_name_snapshot: formData.bank_name_snapshot || '',
    bank_branch_snapshot: formData.bank_branch_snapshot || '',
    bank_account_number_snapshot: formData.bank_account_number_snapshot || '',
    bank_swift_code_snapshot: formData.bank_swift_code_snapshot || '',
    payment_instructions_snapshot: normalizeNewlines(formData.payment_instructions_snapshot),
    prepared_by_name_snapshot: formData.prepared_by_name_snapshot || '',
    prepared_by_designation_snapshot: formData.prepared_by_designation_snapshot || '',
    company_name_snapshot: formData.company_name_snapshot || '',
    customer: customer || null,
    items: normalizedItems,
  }
}

/**
 * Builds an unsaved User Rental Agreement snapshot compatible with generateAgreementPDF.
 */
export function buildUserAgreementPreviewPayload(
  formData: UserAgreementFormData,
  companySettings?: Record<string, unknown> | null
): Record<string, unknown> {
  const csAddress =
    typeof companySettings?.address === 'string' && companySettings.address.trim()
      ? companySettings.address.trim()
      : null
  const csDefaultLoc =
    typeof companySettings?.default_agreement_location === 'string' &&
    companySettings.default_agreement_location.trim()
      ? companySettings.default_agreement_location.trim()
      : null

  const cleanDrivers = normalizePermittedDrivers(formData.nominated_drivers)
  const normalizedForm: UserAgreementFormData = {
    ...formData,
    nominated_drivers: cleanDrivers,
  }
  const scheduleVars = buildUserScheduleTemplateVariables({
    formData: normalizedForm,
    companySettings: { address: csAddress, default_agreement_location: csDefaultLoc },
  })
  const driversBlockHtml = formatPermittedDriversBlockHtml(cleanDrivers)
  const totalDays = Math.max(1, Number(formData.rental_period_days || 1))
  const monthlyKmQuota = Number(formData.rental?.monthly_km_quota ?? 3000)
  const allowedKmPerDay = Number(formData.rental?.allowed_km_per_day ?? 100)
  const extraKmCharge = Number(formData.rental?.extra_km_rate ?? 75)
  const dateSource = formData.agreement_date || formData.rental_start_at

  const resolvedLessorOfficerName =
    formData.lessor_representative?.name?.trim() || 'Authorized Officer'
  const resolvedLessorOfficerDesignation =
    formData.lessor_representative?.position?.trim() || 'Authorized Officer'
  const resolvedLessorOfficerNic = formData.lessor_representative?.nic?.trim() || ''
  const resolvedLessorOfficerAddress =
    formData.lessor_representative?.address?.trim() ||
    csAddress ||
    csDefaultLoc ||
    DEFAULT_LESSOR_BRANCH_ADDRESS
  const resolvedSigningLocation =
    formData.signing_location?.trim() || csAddress || DEFAULT_LESSOR_BRANCH_ADDRESS

  const userVariables: Record<string, string> = {
    ...scheduleVars,
    nominated_drivers_block: driversBlockHtml,
    permitted_drivers: driversBlockHtml,
    signing_location: resolvedSigningLocation,
    execution_location: resolvedSigningLocation,
    agreement_number: formData.agreement_number || 'DRAFT PREVIEW',
    agreement_date: formData.agreement_date || '',
    agreement_day: formatOrdinalDay(dateSource),
    agreement_date_day: formatOrdinalDay(dateSource),
    agreement_month: formatMonthName(dateSource),
    agreement_year: formatYearOnly(dateSource),
    end_day: formatOrdinalDay(formData.rental_end_at),
    rental_start: formData.rental_start_at || '',
    rental_end: formData.rental_end_at || '',
    lessee_name: formData.lessee?.company_name || formData.lessee?.full_name || scheduleVars.lessee_name,
    lessee_nic: formData.lessee?.identifier_no || formData.lessee?.nic || scheduleVars.lessee_nic,
    lessee_address: formData.lessee?.address || scheduleVars.lessee_address,
    lessee_phone: formData.lessee?.mobile || scheduleVars.lessee_phone,
    vehicle_model: formData.vehicle?.make_model || formData.vehicle?.vehicle_name || scheduleVars.vehicle_make_model,
    vehicle_reg_no: formData.vehicle?.registration_number || scheduleVars.vehicle_reg_no,
    monthly_rental: formData.rental?.monthly_rental_rate
      ? String(formData.rental.monthly_rental_rate)
      : formData.rental?.daily_rental_rate
      ? String(formData.rental.daily_rental_rate)
      : '',
    total_rental: formData.rental?.daily_rental_rate
      ? String(formData.rental.daily_rental_rate * totalDays)
      : '',
    deposit_amount:
      formData.rental?.security_deposit !== undefined && formData.rental?.security_deposit !== null
        ? String(formData.rental.security_deposit)
        : '',
    monthly_km_quota: monthlyKmQuota.toLocaleString(),
    allowed_km_per_day: allowedKmPerDay.toLocaleString(),
    excess_km_rate: extraKmCharge.toLocaleString(),
    km_limit: String(allowedKmPerDay * totalDays),
    lessor_officer_nic: resolvedLessorOfficerNic || '........................',
    lessor_officer_designation: resolvedLessorOfficerDesignation,
    lessor_officer_name: resolvedLessorOfficerName,
    lessor_officer_address: resolvedLessorOfficerAddress,
    company_rep_name: resolvedLessorOfficerName,
    company_rep_designation: resolvedLessorOfficerDesignation,
    company_rep_nic: resolvedLessorOfficerNic || '........................',
    special_notes: formData.special_notes || '',
  }

  const resolvedSections = resolveAgreementSections(DEFAULT_USER_AGREEMENT_SECTIONS, userVariables)
  const includeLessorSig = formData.lessor_representative?.include_signature !== false
  const resolvedLessorSigUrl = formData.lessor_representative?.signature_url || null
  const resolvedLessee1SigUrl =
    formData.lessee?.lessee_1_signature_url ||
    (formData.lessee?.include_signature ? formData.lessee?.saved_signature_url : null) ||
    null

  const w1 = formData.witnesses?.witness_1 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
  const w2 = formData.witnesses?.witness_2 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }

  return {
    agreement_number: formData.agreement_number || 'DRAFT PREVIEW',
    agreement_date: formData.agreement_date,
    rental_start_at: formData.rental_start_at,
    rental_end_at: formData.rental_end_at,
    template_version: formData.template_version || USER_AGREEMENT_VERSION,
    isOwner: false,
    lessee_snapshot: {
      ...formData.lessee,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: formData.lessee?.lessee_2_signature_url || null,
    },
    vehicle_snapshot: formData.vehicle,
    rental_snapshot: formData.rental,
    agreement_variables_snapshot: {
      ...formData.variables,
      allowed_km_per_day: allowedKmPerDay,
      nominated_drivers: cleanDrivers,
      witness_1: w1,
      witness_2: w2,
      signing_location: resolvedSigningLocation,
    },
    company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
    nominated_drivers: cleanDrivers,
    nominated_drivers_snapshot: cleanDrivers,
    signing_location: resolvedSigningLocation,
    witnesses_snapshot: { witness_1: w1, witness_2: w2 },
    witness_1_name: w1.name || null,
    witness_1_id: w1.id_no || null,
    witness_1_address: w1.address || null,
    witness_1_mobile: w1.mobile || null,
    witness_1_signature_url: w1.signature_url || null,
    witness_2_name: w2.name || null,
    witness_2_id: w2.id_no || null,
    witness_2_address: w2.address || null,
    witness_2_mobile: w2.mobile || null,
    witness_2_signature_url: w2.signature_url || null,
    lessor_representative_snapshot: {
      ...formData.lessor_representative,
      name: resolvedLessorOfficerName,
      position: resolvedLessorOfficerDesignation,
      nic: resolvedLessorOfficerNic,
      address: resolvedLessorOfficerAddress,
      signature_url: resolvedLessorSigUrl,
      include_signature: includeLessorSig,
    },
    pickup_delivery_snapshot: formData.pickup_delivery,
    lessor_signature_url: resolvedLessorSigUrl,
    include_lessor_signature: includeLessorSig,
    lessee_1_signature_url: resolvedLessee1SigUrl,
    lessee_2_signature_url: formData.lessee?.lessee_2_signature_url || null,
    special_notes: formData.special_notes || null,
    inventory_remarks: formData.inventory_remarks || 'Refer delivery and return note',
    odometer_reading: formData.vehicle?.pickup_odometer ?? null,
    payment_due_date: formData.rental?.payment_due_date || scheduleVars.payment_due_date || null,
    delivery_fee: Number(formData.rental?.delivery_fee ?? 0),
    pickup_fee: Number(formData.rental?.pickup_fee ?? 0),
    advance_amount: Number(formData.rental?.advance_paid ?? 0),
    monthly_km_quota: monthlyKmQuota,
    allowed_km_per_day: allowedKmPerDay,
    extra_km_charge: extraKmCharge,
    rendered_sections_snapshot: resolvedSections,
    rendered_content_snapshot: sectionsToMarkdown(resolvedSections),
  }
}

export interface OwnerAgreementPreviewInput {
  vehicle_owner_id: string
  agreement_start_date: string
  agreement_end_date: string
  settlement_rule: string
  monthly_km_quota: number
  allowed_km_per_day: number
  extra_km_charge: number
  agreement_data: {
    execution_date: string
    execution_date_formatted: string
    term_duration: string
    start_date_formatted: string
    end_date_formatted: string
    handover_date_formatted: string
    owner: {
      full_name: string
      national_id: string
      address: string
      phone: string
      email: string
    }
    vehicle: {
      make_model: string
      registration_number: string
      chassis_number: string
      engine_number: string
      current_mileage: string
    }
    financials: {
      monthly_rental: number
      monthly_mileage_quota_km: number
      allowed_km_per_day: number
      excess_mileage_rate_per_km: number
      service_interval_km: number
      payment_day_of_month: string
      renewal_charge: number
      termination_notice_days: number
    }
    bank_details: {
      account_holder_name: string
      bank_name: string
      bank_branch: string
      bank_account_number: string
    }
    signatories: Record<string, unknown>
    special_remarks?: string | null
  }
}

/**
 * Builds an unsaved Owner Supply Agreement snapshot compatible with generateAgreementPDF.
 */
export function buildOwnerAgreementPreviewPayload(
  input: OwnerAgreementPreviewInput
): Record<string, unknown> {
  const agrData = input.agreement_data
  const rawSig = (agrData.signatories || {}) as Record<string, unknown>
  const ownerPrimaryDate = agrData.execution_date || input.agreement_start_date
  const ownerEndDate = input.agreement_end_date || agrData.end_date_formatted

  const vars: Record<string, string> = {
    agreement_date: agrData.execution_date_formatted || agrData.execution_date || input.agreement_start_date,
    agreement_day: formatOrdinalDay(ownerPrimaryDate),
    agreement_date_day: formatOrdinalDay(ownerPrimaryDate),
    agreement_month: formatMonthName(ownerPrimaryDate),
    agreement_year: formatYearOnly(ownerPrimaryDate),
    end_day: formatOrdinalDay(ownerEndDate),
    term_duration: agrData.term_duration || '01 MONTH',
    start_date: agrData.start_date_formatted || input.agreement_start_date,
    end_date: agrData.end_date_formatted || input.agreement_end_date || 'Open-ended',
    handover_date: agrData.handover_date_formatted || input.agreement_start_date,
    owner_name: agrData.owner.full_name || 'Vehicle Owner',
    owner_nic: agrData.owner.national_id || '........................',
    owner_address: agrData.owner.address || '........................',
    owner_phone: agrData.owner.phone || '',
    owner_email: agrData.owner.email || '',
    vehicle_model: agrData.vehicle.make_model || '',
    vehicle_reg_no: agrData.vehicle.registration_number || '',
    chassis_no: agrData.vehicle.chassis_number || '',
    engine_no: agrData.vehicle.engine_number || '',
    monthly_rental: Number(agrData.financials.monthly_rental || 350000).toLocaleString(),
    payment_day: agrData.financials.payment_day_of_month || '30th',
    monthly_km_quota: Number(input.monthly_km_quota || 3000).toLocaleString(),
    allowed_km_per_day: Number(input.allowed_km_per_day || 100).toLocaleString(),
    extra_km_charge: Number(input.extra_km_charge || 0).toLocaleString(),
    excess_km_rate: Number(input.extra_km_charge || 0).toLocaleString(),
    service_km: Number(agrData.financials.service_interval_km || 5000).toLocaleString(),
    renewal_charge: Number(agrData.financials.renewal_charge || 3000).toLocaleString(),
    bank_account_name: agrData.bank_details.account_holder_name || agrData.owner.full_name || '',
    bank_name: agrData.bank_details.bank_name || '',
    bank_branch: agrData.bank_details.bank_branch || '',
    bank_account_no: agrData.bank_details.bank_account_number || '',
    company_rep_name: String(rawSig.company_rep_name || 'Authorized Officer'),
    company_rep_designation: String(rawSig.company_rep_designation || 'Authorized Officer'),
    company_rep_nic: String(rawSig.company_rep_nic || '........................'),
    company_rep_address: String(rawSig.company_rep_address || ''),
    signing_location: String(rawSig.signing_location || rawSig.company_rep_address || ''),
    execution_location: String(rawSig.signing_location || rawSig.company_rep_address || ''),
    company_witness_name: String(rawSig.company_witness_name || ''),
    company_witness_nic: String(rawSig.company_witness_nic || ''),
    owner_witness_name: String(rawSig.owner_witness_name || ''),
    owner_witness_nic: String(rawSig.owner_witness_nic || ''),
    owner_witness_address: String(rawSig.owner_witness_address || ''),
    owner_witness_phone: String(rawSig.owner_witness_contact || ''),
    special_remarks: agrData.special_remarks || '',
  }

  const resolvedSections = resolveAgreementSections(DEFAULT_OWNER_AGREEMENT_SECTIONS, vars)

  return {
    agreement_number: 'OAG-DRAFT-PREVIEW',
    isOwner: true,
    vehicle_owner_id: input.vehicle_owner_id || 'preview-owner',
    settlement_rule: input.settlement_rule || 'fixed_monthly',
    agreement_start_date: input.agreement_start_date,
    agreement_end_date: input.agreement_end_date,
    monthly_km_quota: input.monthly_km_quota,
    allowed_km_per_day: input.allowed_km_per_day,
    extra_km_charge: input.extra_km_charge,
    agreement_data: agrData,
    vehicle: agrData.vehicle,
    rendered_sections_snapshot: resolvedSections,
    rendered_content_snapshot: sectionsToMarkdown(resolvedSections),
  }
}

export interface ExpenseVoucherPreviewInput {
  voucher_number?: string
  expense_date: string
  category: string
  description: string
  payment_method: string
  supplier_name?: string
  reference_number?: string
  bill_name?: string
  customer_name?: string
  customer_phone?: string
  owner_address?: string
  account_name?: string
  account_number?: string
  bank_name?: string
  branch_name?: string
  vehicle_name?: string
  vehicle_reg_no?: string
  rental_period?: string
  additions: ExpenseVoucherBreakdownItem[]
  deductions: ExpenseVoucherBreakdownItem[]
  amount: number
  net_balance: number
  remark?: string
  special_notice?: string
  prepared_by?: string
  approved_by?: string
}

/**
 * Builds an unsaved Expense / Owner Payout Voucher payload compatible with generateExpenseVoucherPDF.
 */
export function buildExpenseVoucherPreviewPayload(
  input: ExpenseVoucherPreviewInput
): ExpenseVoucherData {
  return {
    voucher_number: input.voucher_number?.trim() || 'VN-DRAFT-PREVIEW',
    expense_date: input.expense_date,
    category: input.category,
    description: input.description.trim() || 'Owner Payout & Statement Voucher',
    payment_method: input.payment_method,
    supplier_name: input.supplier_name?.trim() || input.customer_name?.trim() || undefined,
    reference_number: input.reference_number?.trim() || undefined,
    bill_name: input.bill_name?.trim() || 'Owner Statement & Monthly Settlement',
    customer_name: input.customer_name?.trim() || undefined,
    customer_phone: input.customer_phone?.trim() || undefined,
    owner_address: input.owner_address?.trim() || undefined,
    account_name: input.account_name?.trim() || undefined,
    account_number: input.account_number?.trim() || undefined,
    bank_name: input.bank_name?.trim() || undefined,
    branch_name: input.branch_name?.trim() || undefined,
    vehicle_name: input.vehicle_name?.trim() || undefined,
    vehicle_reg_no: input.vehicle_reg_no?.trim() || undefined,
    rental_period: input.rental_period?.trim() || undefined,
    add_payments_breakdown: input.additions.length > 0 ? input.additions : null,
    deduction_breakdown: input.deductions.length > 0 ? input.deductions : null,
    amount: input.amount,
    net_balance: input.net_balance,
    remark: input.remark?.trim() || undefined,
    special_notice: input.special_notice?.trim() || undefined,
    prepared_by: input.prepared_by?.trim() || undefined,
    approved_by: input.approved_by?.trim() || undefined,
  }
}
