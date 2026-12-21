'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { formatZodIssueError, quotationSchema } from '@/lib/validations/sales-documents'
import { getErrorMessage } from '@/lib/validations/zod-helpers'
import { normalizeNewlines } from '@/lib/utils/formatters'
import { calculateRentalDuration, getBillableUnitsForRateType, type RentalRateType } from '@/lib/utils/rental-duration'
import { getDivisionSequenceEntityKey, resyncDocumentCounterSafe } from '@/lib/utils/document-numbering'
import {
  getServerDivisionContext,
  isRecordDivisionAllowed,
  resolveDivisionForMutation,
} from '@/lib/divisions/division-server'
import { validateVehiclesAvailabilityForDateRange } from '@/lib/fleet/vehicle-availability-server'
import { computeFieldDiff, recordAuditEvent } from '@/lib/audit/audit-service'
import { z } from 'zod'

type QuotationInput = z.infer<typeof quotationSchema>

function sanitizePayload(obj: Record<string, unknown>, options?: { omitId?: boolean }) {
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (options?.omitId && key === 'id') continue
    if (value === undefined || value === '') {
      clean[key] = null
    } else if (typeof value === 'string') {
      clean[key] = normalizeNewlines(value.trim()) || null
    } else {
      clean[key] = value
    }
  }
  return clean
}

export async function createQuotation(values: QuotationInput) {
  try {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const parsed = quotationSchema.safeParse(values)
    if (!parsed.success) {
      return { success: false, error: formatZodIssueError(parsed.error) }
    }

    const { items, ...headerData } = parsed.data

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: headerData.business_division,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const resolvedDivision = divRes.division

    const availCheck = await validateVehiclesAvailabilityForDateRange(supabase, {
      vehicleIds: items.map((it) => it.vehicle_id),
      startDate: headerData.rental_start_date,
      endDate: headerData.rental_end_date,
    })
    if (!availCheck.ok) {
      return { success: false, error: availCheck.error }
    }

    const duration = calculateRentalDuration(headerData.rental_start_date, headerData.rental_end_date)
    let subtotal = 0
    const processedItems = items.map((item) => {
      const { rate_type: rawRateType, ...dbItemFields } = item
      const rateType = (rawRateType as RentalRateType | undefined) || 'daily'
      const defaultUnits = getBillableUnitsForRateType(duration, rateType)
      const numDays = Number(dbItemFields.number_of_days) > 0 ? Number(dbItemFields.number_of_days) : defaultUnits
      const baseLineTotal = Number(numDays) * Number(dbItemFields.unit_rate) * Number(dbItemFields.quantity || 1)
      const lineTotal = baseLineTotal + Number(dbItemFields.driver_charge || 0) + Number(dbItemFields.additional_charge || 0)
      subtotal += lineTotal
      return {
        ...dbItemFields,
        number_of_days: numDays,
        line_total: lineTotal,
      }
    })

    let discountAmount = 0
    if (headerData.discount_type === 'percentage') {
      discountAmount = (subtotal * Number(headerData.discount_value || 0)) / 100
    } else if (headerData.discount_type === 'fixed') {
      discountAmount = Number(headerData.discount_value || 0)
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount + Number(headerData.additional_charges || 0))
    const taxAmount = (taxableAmount * Number(headerData.tax_rate || 0)) / 100
    const grandTotal = taxableAmount + taxAmount + Number(headerData.refundable_deposit || 0)

    const sanitizedHeader = sanitizePayload(headerData, { omitId: true })
    const payload = {
      ...sanitizedHeader,
      business_division: resolvedDivision,
      subtotal,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      grand_total: grandTotal,
      prepared_by: user.id,
      created_by: user.id,
      updated_by: user.id,
      special_notes: normalizeNewlines(headerData.special_notes),
      important_message: normalizeNewlines(headerData.important_message),
      bank_account_name_snapshot: headerData.bank_account_name_snapshot,
      bank_name_snapshot: headerData.bank_name_snapshot,
      bank_branch_snapshot: headerData.bank_branch_snapshot,
      bank_account_number_snapshot: headerData.bank_account_number_snapshot,
      bank_swift_code_snapshot: headerData.bank_swift_code_snapshot,
      payment_instructions_snapshot: normalizeNewlines(headerData.payment_instructions_snapshot),
      prepared_by_name_snapshot: headerData.prepared_by_name_snapshot,
      prepared_by_designation_snapshot: headerData.prepared_by_designation_snapshot,
      company_name_snapshot: headerData.company_name_snapshot,
      terms_and_conditions_snapshot: normalizeNewlines(headerData.terms_and_conditions_snapshot),
    }

    const { data: quotation, error: insertError } = await supabase
      .from('quotations')
      .insert(payload)
      .select()
      .single()

    if (insertError || !quotation) {
      return { success: false, error: insertError?.message || 'Failed to create quotation record.' }
    }

    const itemRows = processedItems.map((it) => ({
      quotation_id: quotation.id,
      ...sanitizePayload(it, { omitId: true }),
    }))

    const { error: itemsError } = await supabase.from('quotation_items').insert(itemRows)
    if (itemsError) {
      await supabase.from('quotations').delete().eq('id', quotation.id)
      await resyncDocumentCounterSafe(
        supabase,
        getDivisionSequenceEntityKey('quotation', resolvedDivision)
      )
      return { success: false, error: `Failed to insert quotation line items: ${itemsError.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CREATE_QUOTATION',
      p_entity_type: 'quotation',
      p_entity_id: quotation.id,
      p_description: `Created quotation ${quotation.quotation_number}`,
    })

    revalidatePath('/dashboard/quotations')
    revalidatePath('/dashboard')
    return { success: true, quotationId: quotation.id }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to create quotation.') }
  }
}

export async function updateQuotation(id: string, values: QuotationInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: existing } = await supabase
      .from('quotations')
      .select('*, items:quotation_items(vehicle_id)')
      .eq('id', id)
      .single()

    if (!existing) {
      return { success: false, error: 'Quotation not found.' }
    }

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    if (!isRecordDivisionAllowed(divCtx.divisionAccess, existing.business_division)) {
      return { success: false, error: 'Access denied: you cannot edit quotations from another division.' }
    }

    if (existing?.status === 'accepted') {
      return { success: false, error: 'Accepted quotations are locked from editing.' }
    }

    const parsed = quotationSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const { items, ...headerData } = parsed.data

    const allowedVehicleIds = Array.isArray(existing?.items)
      ? (existing.items as Array<{ vehicle_id?: string | null }>)
          .map((it) => it.vehicle_id)
          .filter((vid): vid is string => Boolean(vid))
      : []

    const availCheck = await validateVehiclesAvailabilityForDateRange(supabase, {
      vehicleIds: items.map((it) => it.vehicle_id),
      startDate: headerData.rental_start_date,
      endDate: headerData.rental_end_date,
      excludeQuotationId: id,
      allowedVehicleIds,
    })
    if (!availCheck.ok) {
      return { success: false, error: availCheck.error }
    }

    const duration = calculateRentalDuration(headerData.rental_start_date, headerData.rental_end_date)
    let subtotal = 0
    const processedItems = items.map((item) => {
      const { rate_type: rawRateType, ...dbItemFields } = item
      const rateType = (rawRateType as RentalRateType | undefined) || 'daily'
      const defaultUnits = getBillableUnitsForRateType(duration, rateType)
      const numDays = Number(dbItemFields.number_of_days) > 0 ? Number(dbItemFields.number_of_days) : defaultUnits
      const baseLineTotal = Number(numDays) * Number(dbItemFields.unit_rate) * Number(dbItemFields.quantity || 1)
      const lineTotal = baseLineTotal + Number(dbItemFields.driver_charge || 0) + Number(dbItemFields.additional_charge || 0)
      subtotal += lineTotal
      return {
        ...dbItemFields,
        number_of_days: numDays,
        line_total: lineTotal,
      }
    })

    let discountAmount = 0
    if (headerData.discount_type === 'percentage') {
      discountAmount = (subtotal * Number(headerData.discount_value || 0)) / 100
    } else if (headerData.discount_type === 'fixed') {
      discountAmount = Number(headerData.discount_value || 0)
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount + Number(headerData.additional_charges || 0))
    const taxAmount = (taxableAmount * Number(headerData.tax_rate || 0)) / 100
    const grandTotal = taxableAmount + taxAmount + Number(headerData.refundable_deposit || 0)

    const sanitizedHeader = sanitizePayload(headerData)
    const payload = {
      ...sanitizedHeader,
      business_division: existing.business_division || sanitizedHeader.business_division || 'rent_a_car',
      subtotal,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      grand_total: grandTotal,
      updated_by: user.id,
      special_notes: normalizeNewlines(headerData.special_notes),
      important_message: normalizeNewlines(headerData.important_message),
      bank_account_name_snapshot: headerData.bank_account_name_snapshot,
      bank_name_snapshot: headerData.bank_name_snapshot,
      bank_branch_snapshot: headerData.bank_branch_snapshot,
      bank_account_number_snapshot: headerData.bank_account_number_snapshot,
      bank_swift_code_snapshot: headerData.bank_swift_code_snapshot,
      payment_instructions_snapshot: normalizeNewlines(headerData.payment_instructions_snapshot),
      prepared_by_name_snapshot: headerData.prepared_by_name_snapshot,
      prepared_by_designation_snapshot: headerData.prepared_by_designation_snapshot,
      company_name_snapshot: headerData.company_name_snapshot,
      terms_and_conditions_snapshot: normalizeNewlines(headerData.terms_and_conditions_snapshot),
    }

    const { error: updateError } = await supabase
      .from('quotations')
      .update(payload)
      .eq('id', id)

    if (updateError) return { success: false, error: updateError.message }

    const { error: delItemsError } = await supabase.from('quotation_items').delete().eq('quotation_id', id)
    if (delItemsError) return { success: false, error: delItemsError.message }
    const itemRows = processedItems.map((it) => ({
      quotation_id: id,
      ...sanitizePayload(it, { omitId: true }),
    }))
    const { error: insItemsError } = await supabase.from('quotation_items').insert(itemRows)
    if (insItemsError) {
      return { success: false, error: `Failed to save quotation line items: ${insItemsError.message}` }
    }

    const qtDiff = computeFieldDiff(existing as Record<string, unknown>, payload, [
      'customer_id',
      'rental_start_date',
      'rental_end_date',
      'pickup_location',
      'return_location',
      'grand_total',
      'status',
      'special_notes',
    ])

    await recordAuditEvent(supabase, {
      action: 'UPDATE_QUOTATION',
      entityType: 'quotation',
      entityId: id,
      referenceCode: existing?.quotation_number || null,
      description: `Updated quotation ${existing?.quotation_number || id} (Grand Total: LKR ${grandTotal.toLocaleString()})`,
      oldValues: qtDiff.oldValues,
      newValues: qtDiff.newValues,
    })

    revalidatePath('/dashboard/quotations')
    revalidatePath(`/dashboard/quotations/${id}`)
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update quotation.') }
  }
}

export async function changeQuotationStatus(id: string, newStatus: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: prev } = await supabase
      .from('quotations')
      .select('quotation_number, status')
      .eq('id', id)
      .maybeSingle()

    const { error } = await supabase
      .from('quotations')
      .update({ status: newStatus, updated_by: user.id })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await recordAuditEvent(supabase, {
      action: 'STATUS_CHANGE',
      entityType: 'quotation',
      entityId: id,
      referenceCode: prev?.quotation_number || null,
      description: `Changed quotation ${prev?.quotation_number || id} status from "${prev?.status || 'unknown'}" to "${newStatus}"`,
      oldValues: { status: prev?.status || null },
      newValues: { status: newStatus },
    })

    revalidatePath(`/dashboard/quotations/${id}`)
    revalidatePath('/dashboard/quotations')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to change quotation status.') }
  }
}

export async function duplicateQuotation(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: orig, error: fetchErr } = await supabase
      .from('quotations')
      .select('*, items:quotation_items(*)')
      .eq('id', id)
      .single()

    if (fetchErr || !orig) return { success: false, error: 'Original quotation not found.' }

    const { items: origItems, ...restOrig } = orig as Record<string, unknown> & {
      items?: Array<Record<string, unknown>>
    }
    const headerCopy = Object.fromEntries(
      Object.entries(restOrig).filter(
        ([k]) => !['id', 'created_at', 'updated_at', 'quotation_number'].includes(k)
      )
    )

    const payload = {
      ...headerCopy,
      status: 'draft',
      created_by: user.id,
      updated_by: user.id,
      prepared_by: user.id,
    }

    const { data: newQt, error: insErr } = await supabase
      .from('quotations')
      .insert(payload)
      .select()
      .single()

    if (insErr || !newQt) return { success: false, error: insErr?.message || 'Failed to duplicate quotation.' }

    if (origItems && origItems.length > 0) {
      const itemRows = origItems.map((it) =>
        Object.fromEntries([
          ['quotation_id', newQt.id],
          ...Object.entries(it).filter(
            ([k]) => !['id', 'quotation_id', 'created_at', 'updated_at'].includes(k)
          ),
        ])
      )
      await supabase.from('quotation_items').insert(itemRows)
    }

    await recordAuditEvent(supabase, {
      action: 'DUPLICATE_QUOTATION',
      entityType: 'quotation',
      entityId: newQt.id,
      referenceCode: newQt.quotation_number,
      description: `Duplicated quotation ${orig.quotation_number || id} into ${newQt.quotation_number}`,
      newValues: { quotation_number: newQt.quotation_number, source_quotation_id: id },
    })

    revalidatePath('/dashboard/quotations')
    return { success: true, quotationId: newQt.id }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to duplicate quotation.') }
  }
}

export async function convertQuotationToBooking(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: qt } = await supabase
      .from('quotations')
      .select('status, currency, exchange_rate, business_division')
      .eq('id', id)
      .single()
    if (qt) {
      const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
      if (!isRecordDivisionAllowed(divCtx.divisionAccess, qt.business_division)) {
        return { success: false, error: 'Access denied: cannot convert quotations from another division.' }
      }
    }
    if (qt && qt.status !== 'accepted') {
      await supabase.from('quotations').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', id)
    }

    const { data: res, error: rpcErr } = await supabase.rpc('convert_quotation_to_booking_rpc', {
      p_quotation_id: id,
      p_user_id: user.id,
    })

    if (rpcErr || !res || !res.success) {
      return {
        success: false,
        error: rpcErr?.message || res?.error || 'Booking conversion failed. No partial booking was created.',
      }
    }

    // Ensure currency, exchange rate, and business division are synced to booking
    if (res.booking_id && qt) {
      await supabase
        .from('bookings')
        .update({
          currency: qt.currency || 'LKR',
          exchange_rate: Number(qt.exchange_rate || 1.0),
          business_division: qt.business_division || 'rent_a_car',
        })
        .eq('id', res.booking_id)
    }

    await recordAuditEvent(supabase, {
      action: 'CONVERT_QUOTATION_TO_BOOKING',
      entityType: 'quotation',
      entityId: id,
      referenceCode: res.booking_number || null,
      description: `Converted quotation ${id} into booking ${res.booking_number || res.booking_id}`,
      newValues: { booking_id: res.booking_id, booking_number: res.booking_number },
    })

    revalidatePath('/dashboard/quotations')
    revalidatePath(`/dashboard/quotations/${id}`)
    revalidatePath('/dashboard/bookings')
    return {
      success: true,
      bookingId: res.booking_id,
      bookingNumber: res.booking_number,
    }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Booking conversion failed. No partial booking was created.') }
  }
}
