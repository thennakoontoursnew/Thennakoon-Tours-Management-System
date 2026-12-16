'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { getErrorMessage } from '@/lib/validations/zod-helpers'
import { getInitialUserAgreementFormData } from '@/lib/agreements/user-agreement-service'
import { USER_AGREEMENT_VERSION, USER_AGREEMENT_COMPANY_REG_NO } from '@/lib/agreements/templates/user-agreement-v1'
import {
  formatMonthName,
  formatOrdinalDay,
  formatYearOnly,
} from '@/lib/utils/formatters'
import {
  DEFAULT_LESSOR_BRANCH_ADDRESS,
  buildUserScheduleTemplateVariables,
  formatPermittedDriversBlockHtml,
  normalizePermittedDrivers,
} from '@/lib/agreements/schedule-utils'
import {
  renderAgreementTemplate,
  DEFAULT_OWNER_AGREEMENT_TEMPLATE_BODY,
  DEFAULT_USER_AGREEMENT_TEMPLATE_BODY,
} from '@/lib/agreements/template-renderer'
import {
  AgreementSection,
  DEFAULT_OWNER_AGREEMENT_SECTIONS,
  DEFAULT_USER_AGREEMENT_SECTIONS,
  resolveAgreementSections,
  sectionsToMarkdown,
} from '@/lib/agreements/section-template-renderer'

export async function createAgreementFromBooking(bookingId: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    // 1. Verify booking exists
    const { data: b, error: bErr } = await supabase
      .from('bookings')
      .select('*, customer:customers(*)')
      .eq('id', bookingId)
      .single()

    if (bErr || !b) return { success: false, error: 'Booking not found.' }

    // 2. Search for existing ACTIVE agreement for the booking
    const { data: existingAgr } = await supabase
      .from('rental_agreements')
      .select('id, agreement_number, status, template_version, lessee_snapshot')
      .eq('booking_id', bookingId)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()

    if (existingAgr) {
      // If existing agreement has NULL template_version, upgrade it to USER_AGREEMENT_V1
      if (!existingAgr.template_version || !existingAgr.lessee_snapshot) {
        try {
          const initialForm = await getInitialUserAgreementFormData(supabase, bookingId)
          await supabase
            .from('rental_agreements')
            .update({
              template_version: USER_AGREEMENT_VERSION,
              lessee_snapshot: initialForm.lessee,
              vehicle_snapshot: initialForm.vehicle,
              rental_snapshot: initialForm.rental,
              agreement_variables_snapshot: initialForm.variables,
              company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
              nominated_drivers_snapshot: initialForm.nominated_drivers,
              witnesses_snapshot: initialForm.witnesses,
              lessor_representative_snapshot: initialForm.lessor_representative,
              pickup_delivery_snapshot: initialForm.pickup_delivery,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingAgr.id)
        } catch { /* ignore */ }
      }

      return {
        success: true,
        existing: true,
        agreementId: existingAgr.id,
        agreementNumber: existingAgr.agreement_number,
      }
    }

    // 3. Verify at least one vehicle allocation row exists
    const { data: bvs } = await supabase
      .from('booking_vehicles')
      .select('id')
      .eq('booking_id', bookingId)

    if (!bvs || bvs.length === 0) {
      return { success: false, error: 'Cannot generate agreement: No vehicles allocated to this booking.' }
    }

    // 4. Generate complete USER_AGREEMENT_V1 Form Data & Snapshots
    const initialForm = await getInitialUserAgreementFormData(supabase, bookingId)

    // Fetch active user_agreement master template from document_templates
    let masterUserTemplateBody = DEFAULT_USER_AGREEMENT_TEMPLATE_BODY
    let masterUserSections: AgreementSection[] = DEFAULT_USER_AGREEMENT_SECTIONS
    try {
      const { data: tmpl } = await supabase
        .from('document_templates')
        .select('body_content, sections_json')
        .eq('document_type', 'user_agreement')
        .maybeSingle()
      if (tmpl?.body_content) {
        masterUserTemplateBody = tmpl.body_content
      }
      if (tmpl?.sections_json && Array.isArray(tmpl.sections_json) && tmpl.sections_json.length > 0) {
        masterUserSections = tmpl.sections_json
      }
    } catch { /* ignore */ }

    const { data: userProfile } = await supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('id', user.id)
      .maybeSingle()

    const defaultRoleTitle = userProfile?.role
      ? userProfile.role.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())
      : 'Authorized Officer'
    const { data: companySettings } = await supabase
      .from('company_settings')
      .select('address, default_agreement_location')
      .limit(1)
      .maybeSingle()

    const userDateSource = initialForm.agreement_date || b.rental_start_at
    const cleanDrivers = normalizePermittedDrivers(initialForm.nominated_drivers)
    const driversBlockHtml = formatPermittedDriversBlockHtml(cleanDrivers)
    const scheduleVars = buildUserScheduleTemplateVariables({
      formData: initialForm,
      customer: b.customer,
      booking: b,
      companySettings,
    })
    const resolvedOfficerName =
      initialForm.lessor_representative?.name || userProfile?.full_name || 'Authorized Officer'
    const resolvedOfficerDesignation =
      initialForm.lessor_representative?.position || userProfile?.designation || defaultRoleTitle
    const resolvedOfficerNic =
      initialForm.lessor_representative?.nic || userProfile?.nic || ''
    const resolvedOfficerAddress =
      initialForm.lessor_representative?.address ||
      userProfile?.address ||
      companySettings?.address ||
      companySettings?.default_agreement_location ||
      DEFAULT_LESSOR_BRANCH_ADDRESS
    const resolvedLessorSigUrl =
      initialForm.lessor_representative?.signature_url || userProfile?.signature_url || null
    const includeLessorSig = initialForm.lessor_representative?.include_signature !== false
    const resolvedLessee1SigUrl =
      initialForm.lessee?.lessee_1_signature_url ||
      (initialForm.lessee?.include_signature ? initialForm.lessee?.saved_signature_url : null) ||
      null
    const resolvedLessee2SigUrl = initialForm.lessee?.lessee_2_signature_url || null

    const userVariables: Record<string, string> = {
      ...scheduleVars,
      nominated_drivers_block: driversBlockHtml,
      permitted_drivers: driversBlockHtml,
      agreement_number: initialForm.agreement_number,
      agreement_date: initialForm.agreement_date,
      agreement_day: formatOrdinalDay(userDateSource),
      agreement_date_day: formatOrdinalDay(userDateSource),
      agreement_month: formatMonthName(userDateSource),
      agreement_year: formatYearOnly(userDateSource),
      end_day: formatOrdinalDay(b.rental_end_at),
      rental_start: b.rental_start_at,
      rental_end: b.rental_end_at,
      lessee_name: initialForm.lessee?.full_name || scheduleVars.lessee_name,
      lessee_nic: initialForm.lessee?.identifier_no || initialForm.lessee?.nic || scheduleVars.lessee_nic,
      lessee_address: initialForm.lessee?.address || scheduleVars.lessee_address,
      lessee_phone: initialForm.lessee?.mobile || scheduleVars.lessee_phone,
      vehicle_model: initialForm.vehicle?.make_model || initialForm.vehicle?.vehicle_name || scheduleVars.vehicle_make_model,
      vehicle_reg_no: initialForm.vehicle?.registration_number || scheduleVars.vehicle_reg_no,
      monthly_rental: initialForm.rental?.monthly_rental_rate ? String(initialForm.rental.monthly_rental_rate) : (initialForm.rental?.daily_rental_rate ? String(initialForm.rental.daily_rental_rate) : ''),
      total_rental: initialForm.rental?.daily_rental_rate ? String(initialForm.rental.daily_rental_rate * initialForm.rental_period_days) : '',
      deposit_amount: initialForm.rental?.security_deposit ? String(initialForm.rental.security_deposit) : '',
      monthly_km_quota: Number(initialForm.rental?.monthly_km_quota ?? 3000).toLocaleString(),
      allowed_km_per_day: Number(initialForm.rental?.allowed_km_per_day ?? 100).toLocaleString(),
      km_limit: initialForm.rental?.allowed_km_per_day ? String(initialForm.rental.allowed_km_per_day * initialForm.rental_period_days) : '',
      excess_km_rate: String(initialForm.rental?.extra_km_rate ?? 75),
      lessor_officer_nic: resolvedOfficerNic || '........................',
      lessor_officer_designation: resolvedOfficerDesignation,
      lessor_officer_name: resolvedOfficerName,
      lessor_officer_address: resolvedOfficerAddress,
      signing_location:
        initialForm.signing_location ||
        companySettings?.address ||
        DEFAULT_LESSOR_BRANCH_ADDRESS,
      execution_location:
        initialForm.signing_location ||
        companySettings?.address ||
        DEFAULT_LESSOR_BRANCH_ADDRESS,
      company_rep_name: resolvedOfficerName,
      company_rep_designation: resolvedOfficerDesignation,
      company_rep_nic: resolvedOfficerNic || '........................',
      special_notes: initialForm.special_notes || '',
    }

    const resolvedUserSections = resolveAgreementSections(masterUserSections, userVariables)
    const renderedUserSnapshot = sectionsToMarkdown(resolvedUserSections) || renderAgreementTemplate(masterUserTemplateBody, userVariables)

    const payload: Record<string, unknown> = {
      booking_id: b.id,
      customer_id: b.customer_id,
      agreement_date: initialForm.agreement_date,
      rental_start_at: b.rental_start_at,
      rental_end_at: b.rental_end_at,
      template_version: USER_AGREEMENT_VERSION,
      lessee_snapshot: {
        ...initialForm.lessee,
        lessee_1_signature_url: resolvedLessee1SigUrl,
        lessee_2_signature_url: resolvedLessee2SigUrl,
      },
      vehicle_snapshot: initialForm.vehicle,
      rental_snapshot: initialForm.rental,
      agreement_variables_snapshot: {
        ...initialForm.variables,
        nominated_drivers: cleanDrivers,
        witness_1: initialForm.witnesses?.witness_1 || { name: '', id_no: '', address: '', mobile: '', signature_url: null },
        witness_2: initialForm.witnesses?.witness_2 || { name: '', id_no: '', address: '', mobile: '', signature_url: null },
        signing_location:
          initialForm.signing_location ||
          companySettings?.address ||
          DEFAULT_LESSOR_BRANCH_ADDRESS,
      },
      company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
      nominated_drivers: cleanDrivers,
      nominated_drivers_snapshot: cleanDrivers,
      signing_location:
        initialForm.signing_location ||
        companySettings?.address ||
        DEFAULT_LESSOR_BRANCH_ADDRESS,
      witnesses_snapshot: initialForm.witnesses,
      witness_1_name: initialForm.witnesses?.witness_1?.name?.trim() || null,
      witness_1_id: initialForm.witnesses?.witness_1?.id_no?.trim() || null,
      witness_1_address: initialForm.witnesses?.witness_1?.address?.trim() || null,
      witness_1_mobile: initialForm.witnesses?.witness_1?.mobile?.trim() || null,
      witness_1_signature_url: initialForm.witnesses?.witness_1?.signature_url || null,
      witness_2_name: initialForm.witnesses?.witness_2?.name?.trim() || null,
      witness_2_id: initialForm.witnesses?.witness_2?.id_no?.trim() || null,
      witness_2_address: initialForm.witnesses?.witness_2?.address?.trim() || null,
      witness_2_mobile: initialForm.witnesses?.witness_2?.mobile?.trim() || null,
      witness_2_signature_url: initialForm.witnesses?.witness_2?.signature_url || null,
      lessor_representative_snapshot: {
        ...initialForm.lessor_representative,
        id: initialForm.lessor_representative?.id || user.id,
        name: resolvedOfficerName,
        position: resolvedOfficerDesignation,
        nic: resolvedOfficerNic,
        address: resolvedOfficerAddress,
        signature_url: resolvedLessorSigUrl,
        include_signature: includeLessorSig,
      },
      pickup_delivery_snapshot: initialForm.pickup_delivery,
      customer_signature_path: resolvedLessee1SigUrl,
      company_signature_path: includeLessorSig ? resolvedLessorSigUrl : null,
      lessor_officer_id: initialForm.lessor_representative?.id || user.id,
      lessor_officer_name: resolvedOfficerName,
      lessor_officer_nic: resolvedOfficerNic || null,
      lessor_officer_designation: resolvedOfficerDesignation,
      lessor_officer_address: resolvedOfficerAddress,
      lessor_signature_url: resolvedLessorSigUrl,
      include_lessor_signature: includeLessorSig,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
      special_notes: initialForm.special_notes || null,
      inventory_remarks: initialForm.inventory_remarks || 'Refer delivery and return note',
      lessee_alt_phone: initialForm.lessee?.fixed_line || null,
      odometer_reading:
        initialForm.vehicle?.pickup_odometer !== undefined && initialForm.vehicle?.pickup_odometer !== null
          ? Math.round(Number(initialForm.vehicle.pickup_odometer))
          : null,
      payment_due_date:
        initialForm.rental?.payment_due_date || scheduleVars.payment_due_date || null,
      delivery_fee: Number(initialForm.rental?.delivery_fee ?? 0),
      delivery_location:
        initialForm.pickup_delivery?.delivery_fee_to ||
        initialForm.pickup_delivery?.pickup_location ||
        null,
      pickup_fee: Number(initialForm.rental?.pickup_fee ?? 0),
      pickup_within_business_hours:
        Number(initialForm.rental?.pickup_fee ?? 0) > 0 &&
        initialForm.pickup_delivery?.pickup_within_business_hours !== false,
      advance_amount: Number(initialForm.rental?.advance_paid ?? 0),
      terms_snapshot: `Standard User Agreement V1 terms applied for ${initialForm.agreement_number}`,
      monthly_km_quota: Number(initialForm.rental?.monthly_km_quota ?? 3000),
      allowed_km_per_day: Number(initialForm.rental?.allowed_km_per_day ?? 100),
      extra_km_charge: Number(initialForm.rental?.extra_km_rate ?? 75),
      rendered_sections_snapshot: resolvedUserSections,
      rendered_content_snapshot: renderedUserSnapshot,
      status: 'generated',
      prepared_by: user.id,
    }

    // 5. Generate agreement record with race-condition safety
    const { data: agr, error: aErr } = await supabase
      .from('rental_agreements')
      .insert(payload)
      .select()
      .single()

    if (!aErr && agr && initialForm.agreement_number && agr.agreement_number && agr.agreement_number !== initialForm.agreement_number) {
      const updatedUserVars = { ...userVariables, agreement_number: agr.agreement_number }
      const refreshedSections = resolveAgreementSections(masterUserSections, updatedUserVars)
      const refreshedMarkdown =
        sectionsToMarkdown(refreshedSections) || renderAgreementTemplate(masterUserTemplateBody, updatedUserVars)
      await supabase
        .from('rental_agreements')
        .update({
          terms_snapshot: `Standard User Agreement V1 terms applied for ${agr.agreement_number}`,
          rendered_sections_snapshot: refreshedSections,
          rendered_content_snapshot: refreshedMarkdown,
        })
        .eq('id', agr.id)
    }

    if (aErr) {
      if (aErr.code === '23505' || aErr.message.includes('unique_active_agreement_per_booking')) {
        const { data: reQueried } = await supabase
          .from('rental_agreements')
          .select('id, agreement_number')
          .eq('booking_id', bookingId)
          .neq('status', 'cancelled')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()

        if (reQueried) {
          return {
            success: true,
            existing: true,
            agreementId: reQueried.id,
            agreementNumber: reQueried.agreement_number,
          }
        }
      }
      return { success: false, error: aErr.message || 'Failed to create agreement.' }
    }

    if (!agr) return { success: false, error: 'Failed to create agreement record.' }

    // 6. Write document activity log
    await supabase.from('document_activity_logs').insert({
      document_type: 'booking',
      document_id: bookingId,
      action: 'GENERATE_RENTAL_AGREEMENT',
      change_summary: `Generated rental agreement ${agr.agreement_number} (USER_AGREEMENT_V1)`,
      metadata: { agreement_id: agr.id, agreement_number: agr.agreement_number, template_version: USER_AGREEMENT_VERSION },
      user_id: user.id,
    })

    // 7. Write system audit log
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CREATE_RENTAL_AGREEMENT',
      p_entity_type: 'rental_agreement',
      p_entity_id: agr.id,
      p_description: `Generated USER_AGREEMENT_V1 rental agreement ${agr.agreement_number} from booking ${b.booking_number}`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath(`/dashboard/bookings/${bookingId}`)
    return { success: true, agreementId: agr.id, agreementNumber: agr.agreement_number }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Agreement generation failed.') }
  }
}

interface OwnerAgreementSignatoryData {
  signature_mode?: string
  company_rep_id?: string
  company_rep_name?: string
  company_rep_designation?: string
  company_rep_nic?: string
  company_rep_address?: string
  company_rep_signature_url?: string | null
  custom_signature_url?: string | null
  saved_signature_url?: string | null
  signing_location?: string
  company_witness_name?: string
  company_witness_nic?: string
  owner_witness_name?: string
  owner_witness_nic?: string
  owner_witness_address?: string
  owner_witness_contact?: string
  [key: string]: unknown
}

interface OwnerAgreementJsonData {
  signing_location?: string
  execution_date?: string
  execution_date_formatted?: string
  start_date_formatted?: string
  end_date_formatted?: string
  handover_date?: string
  handover_date_formatted?: string
  term_duration?: string
  special_remarks?: string
  signatories?: OwnerAgreementSignatoryData
  financials?: {
    monthly_mileage_quota_km?: number
    allowed_km_per_day?: number
    extra_km_charge?: number
    excess_mileage_rate_per_km?: number
    monthly_rental?: number
    payment_day_of_month?: string
    service_interval_km?: number
    renewal_charge?: number
    [key: string]: unknown
  }
  owner?: {
    full_name?: string
    national_id?: string
    address?: string
    phone?: string
    email?: string
    [key: string]: unknown
  }
  vehicle?: {
    make_model?: string
    registration_number?: string
    chassis_number?: string
    engine_number?: string
    [key: string]: unknown
  }
  bank_details?: {
    account_holder_name?: string
    bank_name?: string
    bank_branch?: string
    bank_account_number?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

// =============================================
// CREATE OWNER AGREEMENT (OAG-YYYY-XXXXXX) WITH OVERLAP CHECK
// =============================================
export async function createOwnerAgreementAction(data: {
  vehicle_owner_id: string
  vehicle_ids: string[]
  agreement_start_date: string
  agreement_end_date?: string
  settlement_rule: string
  revenue_share_pct?: number
  flat_rate_per_day?: number
  fixed_monthly_amount?: number
  per_booking_amount?: number
  security_deposit?: number
  advance_amount?: number
  monthly_km_quota?: number
  allowed_km_per_day?: number
  extra_km_charge?: number
  maintenance_responsibility?: string
  insurance_responsibility?: string
  repair_responsibility?: string
  termination_notice_days?: number
  terms_and_conditions?: string
  special_conditions?: string
  agreement_data?: Record<string, unknown>
}) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const validSettlementRules = new Set(['fixed_daily', 'percentage', 'fixed_monthly', 'per_booking', 'manual'])
    const normalizedSettlement = (data.settlement_rule || '').trim().toLowerCase() || 'fixed_monthly'
    if (!validSettlementRules.has(normalizedSettlement)) {
      return {
        success: false,
        error: `Settlement Rule: expected one of fixed_daily, percentage, fixed_monthly, per_booking, or manual.`,
      }
    }
    if (!data.vehicle_owner_id?.trim()) {
      return { success: false, error: 'Vehicle Owner: please select a vehicle owner.' }
    }
    if (!data.agreement_start_date?.trim()) {
      return { success: false, error: 'Agreement Start Date is required.' }
    }

    // Overlap validation: Check if selected vehicle(s) already have an active Owner Agreement
    if (data.vehicle_ids && data.vehicle_ids.length > 0) {
      const { data: overlappingVehicles } = await supabase
        .from('owner_agreement_vehicles')
        .select('vehicle_id, agreement:owner_agreements!inner(id, agreement_number, status, vehicle_owner:vehicle_owners(full_name))')
        .in('vehicle_id', data.vehicle_ids)

      if (overlappingVehicles && overlappingVehicles.length > 0) {
        type OverlapAgr = {
          agreement_number?: string | null
          status?: string | null
          vehicle_owner?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
        }
        const activeOverlap = overlappingVehicles.find((ov: { agreement?: OverlapAgr | OverlapAgr[] | null }) => {
          const agr = Array.isArray(ov.agreement) ? ov.agreement[0] : ov.agreement
          return agr?.status === 'active'
        })

        if (activeOverlap) {
          const agrObj: OverlapAgr | null | undefined = Array.isArray(activeOverlap.agreement)
            ? activeOverlap.agreement[0]
            : activeOverlap.agreement
          const ownerObj = Array.isArray(agrObj?.vehicle_owner)
            ? agrObj?.vehicle_owner[0]
            : agrObj?.vehicle_owner
          const agrNum = agrObj?.agreement_number || 'OAG-XXXX'
          const ownerName = ownerObj?.full_name || 'Owner'
          return {
            success: false,
            error: `Selected vehicle already has an active Owner Agreement (${agrNum} — ${ownerName}). Overlapping active agreements are not allowed.`,
          }
        }
      }
    }

    // Fetch active owner_agreement master template from document_templates (agreement_number assigned atomically on INSERT)
    let masterOwnerTemplateBody = DEFAULT_OWNER_AGREEMENT_TEMPLATE_BODY
    let masterOwnerSections: AgreementSection[] = DEFAULT_OWNER_AGREEMENT_SECTIONS
    try {
      const { data: tmpl } = await supabase
        .from('document_templates')
        .select('body_content, sections_json')
        .eq('document_type', 'owner_agreement')
        .maybeSingle()
      if (tmpl?.body_content) {
        masterOwnerTemplateBody = tmpl.body_content
      }
      if (tmpl?.sections_json && Array.isArray(tmpl.sections_json) && tmpl.sections_json.length > 0) {
        masterOwnerSections = tmpl.sections_json
      }
    } catch { /* ignore */ }

    const [{ data: callerProfile }, { data: companySettingsRow }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, role, designation, nic, address, signature_url')
        .eq('id', user.id)
        .maybeSingle(),
      supabase.from('company_settings').select('address, default_agreement_location').limit(1).maybeSingle(),
    ])

    const callerRoleTitle = callerProfile?.role
      ? callerProfile.role.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())
      : 'Authorized Officer'

    const agrData = (data.agreement_data || {}) as OwnerAgreementJsonData
    const rawSig: OwnerAgreementSignatoryData = agrData.signatories || {}
    const defaultOfficeAddress =
      companySettingsRow?.address || 'No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala.'
    const resolvedSignatureMode: 'auto' | 'manual' | 'custom' =
      rawSig.signature_mode === 'auto' || rawSig.signature_mode === 'manual' || rawSig.signature_mode === 'custom'
        ? rawSig.signature_mode
        : rawSig.company_rep_signature_url || callerProfile?.signature_url
        ? 'auto'
        : 'manual'
    const resolvedRepSignatureUrl =
      resolvedSignatureMode === 'manual'
        ? null
        : resolvedSignatureMode === 'custom'
        ? rawSig.custom_signature_url || rawSig.company_rep_signature_url || null
        : rawSig.saved_signature_url || rawSig.company_rep_signature_url || callerProfile?.signature_url || null
    const resolvedRepName = rawSig.company_rep_name || callerProfile?.full_name || 'Authorized Officer'
    const resolvedRepDesignation = rawSig.company_rep_designation || callerProfile?.designation || callerRoleTitle
    const resolvedRepNic = rawSig.company_rep_nic ?? callerProfile?.nic ?? ''
    const resolvedRepAddress = rawSig.company_rep_address || callerProfile?.address || defaultOfficeAddress
    const resolvedSigningLocation = rawSig.signing_location || agrData.signing_location || defaultOfficeAddress

    const normalizedAgreementData = {
      ...agrData,
      signing_location: resolvedSigningLocation,
      signatories: {
        ...rawSig,
        company_rep_id: rawSig.company_rep_id || callerProfile?.id || user.id,
        company_rep_name: resolvedRepName,
        company_rep_designation: resolvedRepDesignation,
        company_rep_nic: resolvedRepNic,
        company_rep_address: resolvedRepAddress,
        signature_mode: resolvedSignatureMode,
        include_company_signature: resolvedSignatureMode !== 'manual' && Boolean(resolvedRepSignatureUrl),
        company_rep_signature_url: resolvedRepSignatureUrl,
        signing_location: resolvedSigningLocation,
      },
    }
    let linkedVehicle: {
      monthly_km_quota?: number | null
      allowed_km_per_day?: number | null
      owner_excess_km_rate?: number | null
      extra_km_charge?: number | null
    } | null = null
    if (data.vehicle_ids && data.vehicle_ids.length > 0) {
      const { data: vRow } = await supabase
        .from('vehicles')
        .select('monthly_km_quota, allowed_km_per_day, owner_excess_km_rate, extra_km_charge')
        .eq('id', data.vehicle_ids[0])
        .maybeSingle()
      linkedVehicle = vRow
    }

    const resolvedMonthlyKmQuota = Number(
      data.monthly_km_quota ??
        agrData.financials?.monthly_mileage_quota_km ??
        linkedVehicle?.monthly_km_quota ??
        3000
    )
    const resolvedAllowedKmPerDay = Number(
      data.allowed_km_per_day ??
        agrData.financials?.allowed_km_per_day ??
        linkedVehicle?.allowed_km_per_day ??
        100
    )
    const resolvedExtraKmCharge = Number(
      data.extra_km_charge ??
        agrData.financials?.extra_km_charge ??
        agrData.financials?.excess_mileage_rate_per_km ??
        linkedVehicle?.owner_excess_km_rate ??
        linkedVehicle?.extra_km_charge ??
        0
    )

    const ownerPrimaryDate = agrData.execution_date || data.agreement_start_date || agrData.execution_date_formatted
    const ownerEndDate = data.agreement_end_date || agrData.end_date_formatted
    const ownerTemplateVariables: Record<string, string | number | null | undefined> = {
      agreement_date: agrData.execution_date_formatted || agrData.execution_date || data.agreement_start_date,
      agreement_day: formatOrdinalDay(ownerPrimaryDate),
      agreement_date_day: formatOrdinalDay(ownerPrimaryDate),
      agreement_month: formatMonthName(ownerPrimaryDate),
      agreement_year: formatYearOnly(ownerPrimaryDate),
      end_day: formatOrdinalDay(ownerEndDate),
      term_duration: agrData.term_duration || '01 MONTH',
      start_date: agrData.start_date_formatted || data.agreement_start_date,
      end_date: agrData.end_date_formatted || data.agreement_end_date || 'Open-ended',
      handover_date: agrData.handover_date_formatted || agrData.handover_date || data.agreement_start_date,
      owner_name: agrData.owner?.full_name || '',
      owner_nic: agrData.owner?.national_id || '',
      owner_address: agrData.owner?.address || '',
      owner_phone: agrData.owner?.phone || '',
      owner_email: agrData.owner?.email || '',
      vehicle_model: agrData.vehicle?.make_model || '',
      vehicle_reg_no: agrData.vehicle?.registration_number || '',
      chassis_no: agrData.vehicle?.chassis_number || '',
      engine_no: agrData.vehicle?.engine_number || '',
      monthly_rental: (agrData.financials?.monthly_rental ?? data.fixed_monthly_amount ?? 350000).toLocaleString(),
      payment_day: agrData.financials?.payment_day_of_month || '30th',
      monthly_km_quota: resolvedMonthlyKmQuota.toLocaleString(),
      allowed_km_per_day: resolvedAllowedKmPerDay.toLocaleString(),
      extra_km_charge: resolvedExtraKmCharge.toLocaleString(),
      excess_km_rate: resolvedExtraKmCharge.toLocaleString(),
      service_km: (agrData.financials?.service_interval_km ?? 5000).toLocaleString(),
      renewal_charge: (agrData.financials?.renewal_charge ?? 3000).toLocaleString(),
      bank_account_name: agrData.bank_details?.account_holder_name || agrData.owner?.full_name || '',
      bank_name: agrData.bank_details?.bank_name || '',
      bank_branch: agrData.bank_details?.bank_branch || '',
      bank_account_no: agrData.bank_details?.bank_account_number || '',
      company_rep_name: resolvedRepName,
      company_rep_designation: resolvedRepDesignation,
      company_rep_nic: resolvedRepNic,
      company_rep_address: resolvedRepAddress,
      signing_location: resolvedSigningLocation,
      execution_location: resolvedSigningLocation,
      company_witness_name: rawSig.company_witness_name || '',
      company_witness_nic: rawSig.company_witness_nic || '',
      owner_witness_name: rawSig.owner_witness_name || '',
      owner_witness_nic: rawSig.owner_witness_nic || '',
      owner_witness_address: rawSig.owner_witness_address || '',
      owner_witness_phone: rawSig.owner_witness_contact || '',
      special_remarks: agrData.special_remarks || data.special_conditions || '',
    }

    const resolvedOwnerSections = resolveAgreementSections(masterOwnerSections, ownerTemplateVariables)
    const renderedOwnerSnapshot = sectionsToMarkdown(resolvedOwnerSections) || renderAgreementTemplate(masterOwnerTemplateBody, ownerTemplateVariables)

    // Insert Owner Agreement (DB DEFAULT assigns OWN-AGR-YYYY-NNNNNN atomically)
    const { data: agreement, error: aErr } = await supabase
      .from('owner_agreements')
      .insert({
        vehicle_owner_id: data.vehicle_owner_id,
        agreement_start_date: data.agreement_start_date,
        agreement_end_date: data.agreement_end_date?.trim() || null,
        settlement_rule: (data.settlement_rule || '').trim().toLowerCase() || 'fixed_monthly',
        revenue_share_pct: data.revenue_share_pct || null,
        flat_rate_per_day: data.flat_rate_per_day || null,
        fixed_monthly_amount: data.fixed_monthly_amount || null,
        per_booking_amount: data.per_booking_amount || null,
        security_deposit: data.security_deposit || 0,
        advance_amount: data.advance_amount || 0,
        maintenance_responsibility: data.maintenance_responsibility || 'owner',
        insurance_responsibility: data.insurance_responsibility || 'owner',
        repair_responsibility: data.repair_responsibility || 'owner',
        termination_notice_days: data.termination_notice_days || 30,
        terms_and_conditions: data.terms_and_conditions || null,
        special_conditions: data.special_conditions || null,
        monthly_km_quota: resolvedMonthlyKmQuota,
        allowed_km_per_day: resolvedAllowedKmPerDay,
        extra_km_charge: resolvedExtraKmCharge,
        company_signed_by: normalizedAgreementData.signatories.company_rep_id,
        agreement_data: normalizedAgreementData,
        rendered_sections_snapshot: resolvedOwnerSections,
        rendered_content_snapshot: renderedOwnerSnapshot,
        status: 'active',
        activated_at: new Date().toISOString(),
        created_by: user.id,
      })
      .select()
      .single()

    if (aErr || !agreement) {
      return { success: false, error: aErr?.message || 'Failed to create Owner Agreement.' }
    }

    // Insert covered vehicles in junction table
    if (data.vehicle_ids && data.vehicle_ids.length > 0) {
      const vehicleRows = data.vehicle_ids.map((vid) => ({
        owner_agreement_id: agreement.id,
        vehicle_id: vid,
        revenue_share_pct: data.revenue_share_pct || null,
        flat_rate_per_day: data.flat_rate_per_day || null,
      }))

      await supabase.from('owner_agreement_vehicles').insert(vehicleRows)
    }

    // Write audit log
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'OWNER_AGREEMENT_CREATED',
      p_entity_type: 'owner_agreement',
      p_entity_id: agreement.id,
      p_description: `Created Owner Agreement ${agreement.agreement_number}`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath('/dashboard/fleet/owners')
    revalidatePath('/dashboard/vehicles')
    return { success: true, agreement }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Owner Agreement creation failed.') }
  }
}

// =============================================
// UPDATE OWNER AGREEMENT STATUS
// =============================================
export async function updateOwnerAgreementStatusAction(id: string, status: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const updatePayload: Record<string, unknown> = { status, updated_at: new Date().toISOString() }

    if (status === 'active') updatePayload.activated_at = new Date().toISOString()
    if (status === 'completed') updatePayload.completed_at = new Date().toISOString()
    if (status === 'cancelled') updatePayload.cancelled_at = new Date().toISOString()
    if (status === 'archived') updatePayload.is_archived = true

    const { error } = await supabase
      .from('owner_agreements')
      .update(updatePayload)
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    const actionText = `OWNER_AGREEMENT_${status.toUpperCase()}`
    await supabase.rpc('log_audit_action_internal', {
      p_action: actionText,
      p_entity_type: 'owner_agreement',
      p_entity_id: id,
      p_description: `Updated Owner Agreement status to ${status}`,
    })

    revalidatePath('/dashboard/agreements')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Status update failed.') }
  }
}

// =============================================
// UPDATE OWNER AGREEMENT DETAILS
// =============================================
export async function updateOwnerAgreementDetailsAction(
  id: string,
  data: {
    agreement_start_date?: string
    agreement_end_date?: string
    settlement_rule?: string
    fixed_monthly_amount?: number
    agreement_data?: Record<string, unknown>
    rendered_sections_snapshot?: unknown
    rendered_content_snapshot?: string
    special_conditions?: string
    terms_and_conditions?: string
  }
) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    if (data.agreement_start_date !== undefined) updatePayload.agreement_start_date = data.agreement_start_date
    if (data.agreement_end_date !== undefined) updatePayload.agreement_end_date = data.agreement_end_date
    if (data.settlement_rule !== undefined) updatePayload.settlement_rule = data.settlement_rule
    if (data.fixed_monthly_amount !== undefined) updatePayload.fixed_monthly_amount = data.fixed_monthly_amount
    if (data.special_conditions !== undefined) updatePayload.special_conditions = data.special_conditions
    if (data.terms_and_conditions !== undefined) updatePayload.terms_and_conditions = data.terms_and_conditions
    if (data.agreement_data !== undefined) updatePayload.agreement_data = data.agreement_data
    if (data.rendered_sections_snapshot !== undefined) updatePayload.rendered_sections_snapshot = data.rendered_sections_snapshot
    if (data.rendered_content_snapshot !== undefined) updatePayload.rendered_content_snapshot = data.rendered_content_snapshot

    const { error } = await supabase
      .from('owner_agreements')
      .update(updatePayload)
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'OWNER_AGREEMENT_UPDATED',
      p_entity_type: 'owner_agreement',
      p_entity_id: id,
      p_description: `Updated details for Owner Agreement`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath(`/dashboard/agreements/owner/${id}`)
    revalidatePath(`/dashboard/agreements/owner/${id}/preview`)
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Details update failed.') }
  }
}
