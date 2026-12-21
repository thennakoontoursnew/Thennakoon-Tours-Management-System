'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { UserAgreementFormData, validateUserAgreementData } from '@/lib/agreements/user-agreement-service'
import { USER_AGREEMENT_VERSION, USER_AGREEMENT_COMPANY_REG_NO } from '@/lib/agreements/templates/user-agreement-v1'
import {
  renderAgreementTemplate,
  DEFAULT_USER_AGREEMENT_TEMPLATE_BODY,
} from '@/lib/agreements/template-renderer'
import {
  AgreementSection,
  DEFAULT_USER_AGREEMENT_SECTIONS,
  resolveAgreementSections,
  sectionsToMarkdown,
} from '@/lib/agreements/section-template-renderer'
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
  getServerDivisionContext,
  isRecordDivisionAllowed,
} from '@/lib/divisions/division-server'
import { normalizeBusinessDivision } from '@/lib/divisions/division-config'

async function resolveUserAgreementSnapshots(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: UserAgreementFormData
) {
  let masterUserTemplateBody = DEFAULT_USER_AGREEMENT_TEMPLATE_BODY
  let masterUserSections: AgreementSection[] = DEFAULT_USER_AGREEMENT_SECTIONS
  let companySettings: { address?: string | null; default_agreement_location?: string | null } | null = null

  try {
    const [tmplRes, csRes] = await Promise.all([
      supabase
        .from('document_templates')
        .select('body_content, sections_json')
        .eq('document_type', 'user_agreement')
        .maybeSingle(),
      supabase
        .from('company_settings')
        .select('address, default_agreement_location')
        .limit(1)
        .maybeSingle(),
    ])
    const tmpl = tmplRes.data
    if (tmpl?.body_content) masterUserTemplateBody = tmpl.body_content
    if (tmpl?.sections_json && Array.isArray(tmpl.sections_json) && tmpl.sections_json.length > 0) {
      masterUserSections = tmpl.sections_json
    }
    companySettings = csRes.data || null
  } catch {
    // Fallback to default sections
  }

  const dateSource = formData.agreement_date || formData.rental_start_at
  const monthlyKmQuota = Number(formData.rental?.monthly_km_quota ?? 3000)
  const allowedKmPerDay = Number(formData.rental?.allowed_km_per_day ?? 100)
  const extraKmCharge = Number(formData.rental?.extra_km_rate ?? 75)
  const totalDays = Number(formData.rental_period_days || 1)
  const cleanDrivers = normalizePermittedDrivers(formData.nominated_drivers)
  const normalizedFormData: UserAgreementFormData = {
    ...formData,
    nominated_drivers: cleanDrivers,
  }
  const scheduleVars = buildUserScheduleTemplateVariables({
    formData: normalizedFormData,
    companySettings,
  })
  const driversBlockHtml = formatPermittedDriversBlockHtml(cleanDrivers)
  const resolvedLessorOfficerName =
    formData.lessor_representative?.name?.trim() || 'Authorized Officer'
  const resolvedLessorOfficerDesignation =
    formData.lessor_representative?.position?.trim() || 'Authorized Officer'
  const resolvedLessorOfficerNic = formData.lessor_representative?.nic?.trim() || ''
  const resolvedLessorOfficerAddress =
    formData.lessor_representative?.address?.trim() ||
    companySettings?.address ||
    companySettings?.default_agreement_location ||
    DEFAULT_LESSOR_BRANCH_ADDRESS
  const resolvedSigningLocation =
    formData.signing_location?.trim() ||
    companySettings?.address?.trim() ||
    DEFAULT_LESSOR_BRANCH_ADDRESS

  const userVariables: Record<string, string> = {
    ...scheduleVars,
    nominated_drivers_block: driversBlockHtml,
    permitted_drivers: driversBlockHtml,
    signing_location: resolvedSigningLocation,
    execution_location: resolvedSigningLocation,
    agreement_number: formData.agreement_number || '',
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
    monthly_rental: formData.rental?.monthly_rental_rate ? String(formData.rental.monthly_rental_rate) : (formData.rental?.daily_rental_rate ? String(formData.rental.daily_rental_rate) : ''),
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

  const resolvedSections = resolveAgreementSections(masterUserSections, userVariables)
  const renderedContent =
    sectionsToMarkdown(resolvedSections) || renderAgreementTemplate(masterUserTemplateBody, userVariables)

  return {
    resolvedSections,
    renderedContent,
    monthlyKmQuota,
    allowedKmPerDay,
    extraKmCharge,
    paymentDueDate: scheduleVars.payment_due_date,
    cleanDrivers,
    resolvedLessorOfficerName,
    resolvedLessorOfficerDesignation,
    resolvedLessorOfficerNic,
    resolvedLessorOfficerAddress,
    resolvedSigningLocation,
  }
}

export async function createOrUpdateUserAgreementDraft(formData: UserAgreementFormData) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    // Check if an agreement already exists for this booking
    const { data: existing } = await supabase
      .from('rental_agreements')
      .select('id, agreement_number, status')
      .eq('booking_id', formData.booking_id)
      .neq('status', 'cancelled')
      .maybeSingle()

    const snapshotRes = await resolveUserAgreementSnapshots(supabase, formData)
    const includeLessorSig = formData.lessor_representative?.include_signature !== false
    const resolvedLessorSigUrl = formData.lessor_representative?.signature_url || null
    const resolvedLessee1SigUrl =
      formData.lessee?.lessee_1_signature_url ||
      (formData.lessee?.include_signature ? formData.lessee?.saved_signature_url : null) ||
      null
    const resolvedLessee2SigUrl = formData.lessee?.lessee_2_signature_url || null

    const normalizedLesseeSnapshot = {
      ...formData.lessee,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
    }
    const normalizedLessorRepSnapshot = {
      ...formData.lessor_representative,
      id: formData.lessor_representative?.id || user.id || null,
      name: snapshotRes.resolvedLessorOfficerName,
      position: snapshotRes.resolvedLessorOfficerDesignation,
      nic: snapshotRes.resolvedLessorOfficerNic,
      address: snapshotRes.resolvedLessorOfficerAddress,
      signature_url: resolvedLessorSigUrl,
      include_signature: includeLessorSig,
    }

    const w1 = formData.witnesses?.witness_1 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
    const w2 = formData.witnesses?.witness_2 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
    const normalizedWitnesses = {
      witness_1: {
        name: w1.name?.trim() || '',
        id_no: w1.id_no?.trim() || '',
        address: w1.address?.trim() || '',
        mobile: w1.mobile?.trim() || '',
        signature_url: w1.signature_url || null,
      },
      witness_2: {
        name: w2.name?.trim() || '',
        id_no: w2.id_no?.trim() || '',
        address: w2.address?.trim() || '',
        mobile: w2.mobile?.trim() || '',
        signature_url: w2.signature_url || null,
      },
    }

    // Inherit business_division from the parent booking & enforce user division access
    let bookingDivision = normalizeBusinessDivision(
      (formData as { business_division?: string | null }).business_division
    )
    if (formData.booking_id) {
      const { data: bkMeta } = await supabase
        .from('bookings')
        .select('business_division')
        .eq('id', formData.booking_id)
        .maybeSingle()
      if (bkMeta && (bkMeta as { business_division?: string | null }).business_division) {
        bookingDivision = normalizeBusinessDivision(
          (bkMeta as { business_division?: string | null }).business_division
        )
      }
    }
    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    if (!isRecordDivisionAllowed(divCtx.divisionAccess, bookingDivision)) {
      return { success: false, error: 'Access denied: cannot create agreement for another division.' }
    }

    const payload: any = {
      business_division: bookingDivision,
      booking_id: formData.booking_id,
      customer_id: formData.customer_id,
      agreement_date: formData.agreement_date,
      rental_start_at: formData.rental_start_at,
      rental_end_at: formData.rental_end_at,
      template_version: formData.template_version || USER_AGREEMENT_VERSION,
      lessee_snapshot: normalizedLesseeSnapshot,
      vehicle_snapshot: formData.vehicle,
      rental_snapshot: formData.rental,
      agreement_variables_snapshot: {
        ...formData.variables,
        allowed_km_per_day: snapshotRes.allowedKmPerDay,
        nominated_drivers: snapshotRes.cleanDrivers,
        witness_1: normalizedWitnesses.witness_1,
        witness_2: normalizedWitnesses.witness_2,
        signing_location: snapshotRes.resolvedSigningLocation,
      },
      company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
      nominated_drivers: snapshotRes.cleanDrivers,
      nominated_drivers_snapshot: snapshotRes.cleanDrivers,
      signing_location: snapshotRes.resolvedSigningLocation,
      witnesses_snapshot: normalizedWitnesses,
      witness_1_name: normalizedWitnesses.witness_1.name || null,
      witness_1_id: normalizedWitnesses.witness_1.id_no || null,
      witness_1_address: normalizedWitnesses.witness_1.address || null,
      witness_1_mobile: normalizedWitnesses.witness_1.mobile || null,
      witness_1_signature_url: normalizedWitnesses.witness_1.signature_url,
      witness_2_name: normalizedWitnesses.witness_2.name || null,
      witness_2_id: normalizedWitnesses.witness_2.id_no || null,
      witness_2_address: normalizedWitnesses.witness_2.address || null,
      witness_2_mobile: normalizedWitnesses.witness_2.mobile || null,
      witness_2_signature_url: normalizedWitnesses.witness_2.signature_url,
      lessor_representative_snapshot: normalizedLessorRepSnapshot,
      pickup_delivery_snapshot: formData.pickup_delivery,
      customer_signature_path: resolvedLessee1SigUrl,
      company_signature_path: includeLessorSig ? resolvedLessorSigUrl : null,
      lessor_officer_id: formData.lessor_representative?.id || user.id || null,
      lessor_officer_name: snapshotRes.resolvedLessorOfficerName,
      lessor_officer_nic: snapshotRes.resolvedLessorOfficerNic || null,
      lessor_officer_designation: snapshotRes.resolvedLessorOfficerDesignation,
      lessor_officer_address: snapshotRes.resolvedLessorOfficerAddress,
      lessor_signature_url: resolvedLessorSigUrl,
      include_lessor_signature: includeLessorSig,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
      special_notes: formData.special_notes || null,
      inventory_remarks: formData.inventory_remarks || 'Refer delivery and return note',
      lessee_alt_phone: formData.lessee?.fixed_line || null,
      odometer_reading:
        formData.vehicle?.pickup_odometer !== undefined && formData.vehicle?.pickup_odometer !== null
          ? Math.round(Number(formData.vehicle.pickup_odometer))
          : null,
      payment_due_date:
        formData.rental?.payment_due_date || snapshotRes.paymentDueDate || null,
      delivery_fee: Number(formData.rental?.delivery_fee ?? 0),
      delivery_location:
        formData.pickup_delivery?.delivery_fee_to ||
        formData.pickup_delivery?.pickup_location ||
        null,
      pickup_fee: Number(formData.rental?.pickup_fee ?? 0),
      pickup_within_business_hours:
        Number(formData.rental?.pickup_fee ?? 0) > 0 &&
        formData.pickup_delivery?.pickup_within_business_hours !== false,
      advance_amount: Number(formData.rental?.advance_paid ?? 0),
      monthly_km_quota: snapshotRes.monthlyKmQuota,
      allowed_km_per_day: snapshotRes.allowedKmPerDay,
      extra_km_charge: snapshotRes.extraKmCharge,
      rendered_sections_snapshot: snapshotRes.resolvedSections,
      rendered_content_snapshot: snapshotRes.renderedContent,
      terms_snapshot: `Standard User Agreement V1 terms applied for ${formData.agreement_number}`,
      prepared_by: user.id,
      updated_at: new Date().toISOString(),
    }

    let resultRecord: any = null

    if (existing) {
      if (existing.status !== 'draft' && existing.status !== 'generated') {
        return { success: false, error: `Agreement ${existing.agreement_number} is locked in status "${existing.status}" and cannot be edited directly.` }
      }

      const { data: updated, error: uErr } = await supabase
        .from('rental_agreements')
        .update(payload)
        .eq('id', existing.id)
        .select()
        .single()

      if (uErr) return { success: false, error: uErr.message }
      resultRecord = updated
    } else {
      payload.status = 'draft'

      const { data: inserted, error: iErr } = await supabase
        .from('rental_agreements')
        .insert(payload)
        .select()
        .single()

      if (iErr) return { success: false, error: iErr.message }
      resultRecord = inserted

      // Reconcile rendered snapshots if DB allocated a sequential number different from form preview
      if (inserted && formData.agreement_number && inserted.agreement_number !== formData.agreement_number) {
        const previewNo = formData.agreement_number
        const realNo = inserted.agreement_number
        const updatedTerms = `Standard User Agreement V1 terms applied for ${realNo}`
        const updatedMarkdown =
          typeof inserted.rendered_content_snapshot === 'string'
            ? inserted.rendered_content_snapshot.split(previewNo).join(realNo)
            : inserted.rendered_content_snapshot
        const updatedSections = Array.isArray(inserted.rendered_sections_snapshot)
          ? inserted.rendered_sections_snapshot.map((sec: Record<string, unknown>) => ({
              ...sec,
              body: typeof sec.body === 'string' ? sec.body.split(previewNo).join(realNo) : sec.body,
            }))
          : inserted.rendered_sections_snapshot

        await supabase
          .from('rental_agreements')
          .update({
            terms_snapshot: updatedTerms,
            rendered_content_snapshot: updatedMarkdown,
            rendered_sections_snapshot: updatedSections,
          })
          .eq('id', inserted.id)

        resultRecord = {
          ...inserted,
          terms_snapshot: updatedTerms,
          rendered_content_snapshot: updatedMarkdown,
          rendered_sections_snapshot: updatedSections,
        }
      }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: existing ? 'USER_AGREEMENT_DETAILS_UPDATED' : 'USER_AGREEMENT_DRAFT_CREATED',
      p_entity_type: 'rental_agreement',
      p_entity_id: resultRecord.id,
      p_description: `Saved User Agreement ${resultRecord.agreement_number} draft details.`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath(`/dashboard/bookings/${formData.booking_id}`)

    return { success: true, agreement: resultRecord }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to save User Agreement draft.' }
  }
}

export async function generateAndLockUserAgreement(formData: UserAgreementFormData) {
  try {
    const validation = validateUserAgreementData(formData)
    if (!validation.isValid) {
      return {
        success: false,
        error: `Cannot generate agreement: Unresolved required tokens [${validation.missingTokens.join(', ')}]. Please complete all required fields.`,
      }
    }

    const saveRes = await createOrUpdateUserAgreementDraft(formData)
    if (!saveRes.success || !saveRes.agreement) {
      return saveRes
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // Lock snapshot & set status to 'generated'
    const { data: locked, error: lErr } = await supabase
      .from('rental_agreements')
      .update({
        status: 'generated',
        updated_at: new Date().toISOString(),
      })
      .eq('id', saveRes.agreement.id)
      .select()
      .single()

    if (lErr) return { success: false, error: lErr.message }

    // Save initial version record (Revision 1) if not existing
    try {
      await supabase.from('rental_agreement_versions').insert({
        agreement_id: locked.id,
        version_number: locked.version_number || 1,
        template_version: USER_AGREEMENT_VERSION,
        lessee_snapshot: locked.lessee_snapshot,
        vehicle_snapshot: locked.vehicle_snapshot,
        rental_snapshot: locked.rental_snapshot,
        agreement_variables_snapshot: locked.agreement_variables_snapshot,
        company_snapshot: locked.company_snapshot,
        nominated_drivers: locked.nominated_drivers || [],
        nominated_drivers_snapshot: locked.nominated_drivers_snapshot,
        witnesses_snapshot: locked.witnesses_snapshot,
        witness_1_name: locked.witness_1_name,
        witness_1_id: locked.witness_1_id,
        witness_1_address: locked.witness_1_address,
        witness_1_mobile: locked.witness_1_mobile,
        witness_1_signature_url: locked.witness_1_signature_url,
        witness_2_name: locked.witness_2_name,
        witness_2_id: locked.witness_2_id,
        witness_2_address: locked.witness_2_address,
        witness_2_mobile: locked.witness_2_mobile,
        witness_2_signature_url: locked.witness_2_signature_url,
        lessor_representative_snapshot: locked.lessor_representative_snapshot,
        pickup_delivery_snapshot: locked.pickup_delivery_snapshot,
        lessor_officer_id: locked.lessor_officer_id,
        lessor_officer_name: locked.lessor_officer_name,
        lessor_officer_nic: locked.lessor_officer_nic,
        lessor_officer_designation: locked.lessor_officer_designation,
        lessor_officer_address: locked.lessor_officer_address,
        lessor_signature_url: locked.lessor_signature_url,
        include_lessor_signature: locked.include_lessor_signature ?? true,
        lessee_1_signature_url: locked.lessee_1_signature_url,
        lessee_2_signature_url: locked.lessee_2_signature_url,
        signing_location: locked.signing_location,
        special_notes: locked.special_notes,
        inventory_remarks: locked.inventory_remarks,
        amendment_reason: 'Initial Agreement Generated (Revision 1)',
        created_by: user?.id || locked.prepared_by,
      })
    } catch (_) {}

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'USER_AGREEMENT_GENERATED',
      p_entity_type: 'rental_agreement',
      p_entity_id: locked.id,
      p_description: `Generated and locked User Agreement snapshot ${locked.agreement_number} (Revision 1)`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath(`/dashboard/bookings/${formData.booking_id}`)

    return { success: true, agreement: locked }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to generate User Agreement.' }
  }
}

export async function amendUserAgreementAction(
  agreementId: string,
  formData: UserAgreementFormData,
  amendmentReason: string
) {
  try {
    if (!amendmentReason || !amendmentReason.trim()) {
      return { success: false, error: 'An Amendment Reason is strictly required before saving a new revision.' }
    }

    const validation = validateUserAgreementData(formData)
    if (!validation.isValid) {
      return {
        success: false,
        error: `Cannot amend agreement: Missing required fields [${validation.missingTokens.join(', ')}].`,
      }
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    // Fetch existing agreement
    const { data: currentAgr, error: cErr } = await supabase
      .from('rental_agreements')
      .select('*')
      .eq('id', agreementId)
      .single()

    if (cErr || !currentAgr) return { success: false, error: 'User Agreement not found.' }

    if (['completed', 'cancelled'].includes(currentAgr.status)) {
      return { success: false, error: `Agreements in status "${currentAgr.status}" cannot be amended.` }
    }

    const currentVersionNum = currentAgr.version_number || 1
    const nextVersionNum = currentVersionNum + 1

    // 1. Ensure current version snapshot is saved in rental_agreement_versions
    try {
      await supabase.from('rental_agreement_versions').insert({
        agreement_id: currentAgr.id,
        version_number: currentVersionNum,
        template_version: currentAgr.template_version || USER_AGREEMENT_VERSION,
        lessee_snapshot: currentAgr.lessee_snapshot,
        vehicle_snapshot: currentAgr.vehicle_snapshot,
        rental_snapshot: currentAgr.rental_snapshot,
        agreement_variables_snapshot: currentAgr.agreement_variables_snapshot,
        company_snapshot: currentAgr.company_snapshot,
        nominated_drivers: currentAgr.nominated_drivers || [],
        nominated_drivers_snapshot: currentAgr.nominated_drivers_snapshot,
        witnesses_snapshot: currentAgr.witnesses_snapshot,
        witness_1_name: currentAgr.witness_1_name,
        witness_1_id: currentAgr.witness_1_id,
        witness_1_address: currentAgr.witness_1_address,
        witness_1_mobile: currentAgr.witness_1_mobile,
        witness_1_signature_url: currentAgr.witness_1_signature_url,
        witness_2_name: currentAgr.witness_2_name,
        witness_2_id: currentAgr.witness_2_id,
        witness_2_address: currentAgr.witness_2_address,
        witness_2_mobile: currentAgr.witness_2_mobile,
        witness_2_signature_url: currentAgr.witness_2_signature_url,
        lessor_representative_snapshot: currentAgr.lessor_representative_snapshot,
        pickup_delivery_snapshot: currentAgr.pickup_delivery_snapshot,
        lessor_officer_id: currentAgr.lessor_officer_id,
        lessor_officer_name: currentAgr.lessor_officer_name,
        lessor_officer_nic: currentAgr.lessor_officer_nic,
        lessor_officer_designation: currentAgr.lessor_officer_designation,
        lessor_officer_address: currentAgr.lessor_officer_address,
        lessor_signature_url: currentAgr.lessor_signature_url,
        include_lessor_signature: currentAgr.include_lessor_signature ?? true,
        lessee_1_signature_url: currentAgr.lessee_1_signature_url,
        lessee_2_signature_url: currentAgr.lessee_2_signature_url,
        signing_location: currentAgr.signing_location,
        special_notes: currentAgr.special_notes,
        inventory_remarks: currentAgr.inventory_remarks,
        amendment_reason: currentAgr.amendment_reason || `Baseline Revision ${currentVersionNum}`,
        created_by: user.id,
      })
    } catch (_) {
      // Version 1 may already be saved
    }

    // 2. Build updated snapshot payload
    const snapshotRes = await resolveUserAgreementSnapshots(supabase, {
      ...formData,
      agreement_date: currentAgr.agreement_date,
      rental_start_at: currentAgr.rental_start_at,
      rental_end_at: currentAgr.rental_end_at,
    })

    const includeLessorSig = formData.lessor_representative?.include_signature !== false
    const resolvedLessorSigUrl = formData.lessor_representative?.signature_url || null
    const resolvedLessee1SigUrl =
      formData.lessee?.lessee_1_signature_url ||
      (formData.lessee?.include_signature ? formData.lessee?.saved_signature_url : null) ||
      null
    const resolvedLessee2SigUrl = formData.lessee?.lessee_2_signature_url || null

    const normalizedLesseeSnapshot = {
      ...formData.lessee,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
    }
    const normalizedLessorRepSnapshot = {
      ...formData.lessor_representative,
      id: formData.lessor_representative?.id || currentAgr.lessor_officer_id || user.id || null,
      name: snapshotRes.resolvedLessorOfficerName,
      position: snapshotRes.resolvedLessorOfficerDesignation,
      nic: snapshotRes.resolvedLessorOfficerNic,
      address: snapshotRes.resolvedLessorOfficerAddress,
      signature_url: resolvedLessorSigUrl,
      include_signature: includeLessorSig,
    }

    const w1 = formData.witnesses?.witness_1 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
    const w2 = formData.witnesses?.witness_2 || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
    const normalizedWitnesses = {
      witness_1: {
        name: w1.name?.trim() || '',
        id_no: w1.id_no?.trim() || '',
        address: w1.address?.trim() || '',
        mobile: w1.mobile?.trim() || '',
        signature_url: w1.signature_url || null,
      },
      witness_2: {
        name: w2.name?.trim() || '',
        id_no: w2.id_no?.trim() || '',
        address: w2.address?.trim() || '',
        mobile: w2.mobile?.trim() || '',
        signature_url: w2.signature_url || null,
      },
    }

    const updatedPayload = {
      version_number: nextVersionNum,
      template_version: USER_AGREEMENT_VERSION,
      lessee_snapshot: normalizedLesseeSnapshot,
      vehicle_snapshot: formData.vehicle,
      rental_snapshot: formData.rental,
      agreement_variables_snapshot: {
        ...formData.variables,
        allowed_km_per_day: snapshotRes.allowedKmPerDay,
        nominated_drivers: snapshotRes.cleanDrivers,
        witness_1: normalizedWitnesses.witness_1,
        witness_2: normalizedWitnesses.witness_2,
        signing_location: snapshotRes.resolvedSigningLocation,
      },
      company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
      nominated_drivers: snapshotRes.cleanDrivers,
      nominated_drivers_snapshot: snapshotRes.cleanDrivers,
      signing_location: snapshotRes.resolvedSigningLocation,
      witnesses_snapshot: normalizedWitnesses,
      witness_1_name: normalizedWitnesses.witness_1.name || null,
      witness_1_id: normalizedWitnesses.witness_1.id_no || null,
      witness_1_address: normalizedWitnesses.witness_1.address || null,
      witness_1_mobile: normalizedWitnesses.witness_1.mobile || null,
      witness_1_signature_url: normalizedWitnesses.witness_1.signature_url,
      witness_2_name: normalizedWitnesses.witness_2.name || null,
      witness_2_id: normalizedWitnesses.witness_2.id_no || null,
      witness_2_address: normalizedWitnesses.witness_2.address || null,
      witness_2_mobile: normalizedWitnesses.witness_2.mobile || null,
      witness_2_signature_url: normalizedWitnesses.witness_2.signature_url,
      lessor_representative_snapshot: normalizedLessorRepSnapshot,
      pickup_delivery_snapshot: formData.pickup_delivery,
      customer_signature_path: resolvedLessee1SigUrl,
      company_signature_path: includeLessorSig ? resolvedLessorSigUrl : null,
      lessor_officer_id: normalizedLessorRepSnapshot.id,
      lessor_officer_name: snapshotRes.resolvedLessorOfficerName,
      lessor_officer_nic: snapshotRes.resolvedLessorOfficerNic || null,
      lessor_officer_designation: snapshotRes.resolvedLessorOfficerDesignation,
      lessor_officer_address: snapshotRes.resolvedLessorOfficerAddress,
      lessor_signature_url: resolvedLessorSigUrl,
      include_lessor_signature: includeLessorSig,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
      special_notes: formData.special_notes || null,
      inventory_remarks: formData.inventory_remarks || 'Refer delivery and return note',
      lessee_alt_phone: formData.lessee?.fixed_line || null,
      odometer_reading:
        formData.vehicle?.pickup_odometer !== undefined && formData.vehicle?.pickup_odometer !== null
          ? Math.round(Number(formData.vehicle.pickup_odometer))
          : null,
      payment_due_date:
        formData.rental?.payment_due_date || snapshotRes.paymentDueDate || null,
      delivery_fee: Number(formData.rental?.delivery_fee ?? 0),
      delivery_location:
        formData.pickup_delivery?.delivery_fee_to ||
        formData.pickup_delivery?.pickup_location ||
        null,
      pickup_fee: Number(formData.rental?.pickup_fee ?? 0),
      pickup_within_business_hours:
        Number(formData.rental?.pickup_fee ?? 0) > 0 &&
        formData.pickup_delivery?.pickup_within_business_hours !== false,
      advance_amount: Number(formData.rental?.advance_paid ?? 0),
      monthly_km_quota: snapshotRes.monthlyKmQuota,
      allowed_km_per_day: snapshotRes.allowedKmPerDay,
      extra_km_charge: snapshotRes.extraKmCharge,
      rendered_sections_snapshot: snapshotRes.resolvedSections,
      rendered_content_snapshot: snapshotRes.renderedContent,
      amendment_reason: amendmentReason.trim(),
      updated_at: new Date().toISOString(),
    }

    // 3. Update primary rental_agreements record
    const { data: amendedAgr, error: uErr } = await supabase
      .from('rental_agreements')
      .update(updatedPayload)
      .eq('id', agreementId)
      .select()
      .single()

    if (uErr) return { success: false, error: uErr.message }

    // 4. Insert new version record into rental_agreement_versions
    await supabase.from('rental_agreement_versions').insert({
      agreement_id: agreementId,
      version_number: nextVersionNum,
      template_version: USER_AGREEMENT_VERSION,
      lessee_snapshot: normalizedLesseeSnapshot,
      vehicle_snapshot: formData.vehicle,
      rental_snapshot: formData.rental,
      agreement_variables_snapshot: {
        ...formData.variables,
        allowed_km_per_day: snapshotRes.allowedKmPerDay,
        nominated_drivers: snapshotRes.cleanDrivers,
        witness_1: normalizedWitnesses.witness_1,
        witness_2: normalizedWitnesses.witness_2,
        signing_location: snapshotRes.resolvedSigningLocation,
      },
      company_snapshot: { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO },
      nominated_drivers: snapshotRes.cleanDrivers,
      nominated_drivers_snapshot: snapshotRes.cleanDrivers,
      signing_location: snapshotRes.resolvedSigningLocation,
      witnesses_snapshot: normalizedWitnesses,
      witness_1_name: normalizedWitnesses.witness_1.name || null,
      witness_1_id: normalizedWitnesses.witness_1.id_no || null,
      witness_1_address: normalizedWitnesses.witness_1.address || null,
      witness_1_mobile: normalizedWitnesses.witness_1.mobile || null,
      witness_1_signature_url: normalizedWitnesses.witness_1.signature_url,
      witness_2_name: normalizedWitnesses.witness_2.name || null,
      witness_2_id: normalizedWitnesses.witness_2.id_no || null,
      witness_2_address: normalizedWitnesses.witness_2.address || null,
      witness_2_mobile: normalizedWitnesses.witness_2.mobile || null,
      witness_2_signature_url: normalizedWitnesses.witness_2.signature_url,
      lessor_representative_snapshot: normalizedLessorRepSnapshot,
      pickup_delivery_snapshot: formData.pickup_delivery,
      lessor_officer_id: normalizedLessorRepSnapshot.id,
      lessor_officer_name: snapshotRes.resolvedLessorOfficerName,
      lessor_officer_nic: snapshotRes.resolvedLessorOfficerNic || null,
      lessor_officer_designation: snapshotRes.resolvedLessorOfficerDesignation,
      lessor_officer_address: snapshotRes.resolvedLessorOfficerAddress,
      lessor_signature_url: resolvedLessorSigUrl,
      include_lessor_signature: includeLessorSig,
      lessee_1_signature_url: resolvedLessee1SigUrl,
      lessee_2_signature_url: resolvedLessee2SigUrl,
      special_notes: formData.special_notes || null,
      inventory_remarks: formData.inventory_remarks || null,
      amendment_reason: amendmentReason.trim(),
      created_by: user.id,
    })

    // 5. Write audit logs
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'USER_AGREEMENT_AMENDED',
      p_entity_type: 'rental_agreement',
      p_entity_id: agreementId,
      p_description: `Amended User Agreement ${amendedAgr.agreement_number} to Revision ${nextVersionNum}. Reason: ${amendmentReason}`,
    })

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'USER_AGREEMENT_VERSION_CREATED',
      p_entity_type: 'rental_agreement',
      p_entity_id: agreementId,
      p_description: `Created Revision ${nextVersionNum} snapshot for ${amendedAgr.agreement_number}`,
    })

    revalidatePath('/dashboard/agreements')
    revalidatePath(`/dashboard/agreements/${agreementId}/preview`)

    return { success: true, agreement: amendedAgr, versionNumber: nextVersionNum }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to amend User Agreement.' }
  }
}

export async function markUserAgreementSigned(agreementId: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('rental_agreements')
      .update({
        status: 'signed',
        signed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', agreementId)

    if (error) return { success: false, error: error.message }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'USER_AGREEMENT_SIGNED',
      p_entity_type: 'rental_agreement',
      p_entity_id: agreementId,
      p_description: `Marked User Agreement signed.`,
    })

    revalidatePath('/dashboard/agreements')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
