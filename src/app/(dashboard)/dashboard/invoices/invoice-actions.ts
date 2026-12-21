'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { formatZodIssueError, invoiceSchema, sanitizePayload } from '@/lib/validations/sales-documents'
import { z } from 'zod'
import { calculateCommercialInvoiceFinancials } from '@/lib/utils/relation-utils'
import { normalizeReturnChargeType } from '@/lib/bookings/return-settlement-utils'
import {
  getDivisionSequenceEntityKey,
  normalizeNumberPrefix,
} from '@/lib/utils/document-numbering'
import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import {
  getServerDivisionContext,
  isMissingColumnError,
  isRecordDivisionAllowed,
  resolveDivisionForMutation,
} from '@/lib/divisions/division-server'

type InvoiceInput = z.infer<typeof invoiceSchema> & {
  invoice_number?: string | null
  override_reason?: string | null
}

export async function createInvoice(values: InvoiceInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    // Role check for manual editing authorization
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, role')
      .eq('id', user.id)
      .single()

    const userRole = profile?.role || 'viewer'
    const isAuthorizedToEdit = ['owner', 'admin', 'manager', 'finance_staff', 'booking_staff'].includes(userRole)

    const parsed = invoiceSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const { items, deduction_items, ...headerData } = parsed.data

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    let linkedBookingDiv: string | null = null
    if (headerData.booking_id) {
      const bDivRes = await supabase
        .from('bookings')
        .select('business_division')
        .eq('id', headerData.booking_id)
        .maybeSingle()
      if (!bDivRes.error && bDivRes.data) {
        linkedBookingDiv = (bDivRes.data as { business_division?: string | null }).business_division || null
      }
    }
    let linkedQuotationDiv: string | null = null
    if (!linkedBookingDiv && headerData.quotation_id) {
      const qDivRes = await supabase
        .from('quotations')
        .select('business_division')
        .eq('id', headerData.quotation_id)
        .maybeSingle()
      if (!qDivRes.error && qDivRes.data) {
        linkedQuotationDiv = (qDivRes.data as { business_division?: string | null }).business_division || null
      }
    }
    const requestedOrInheritedDiv =
      headerData.business_division || linkedBookingDiv || linkedQuotationDiv || null
    if (
      requestedOrInheritedDiv &&
      !isRecordDivisionAllowed(divCtx.divisionAccess, requestedOrInheritedDiv)
    ) {
      return { success: false, error: 'Access denied: invoice belongs to another business division.' }
    }
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: requestedOrInheritedDiv,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const invoiceDivision = divRes.division

    // Handle Invoice Numbering logic
    let customInvoiceNo: string | null = null
    const rawCustomNo = (values.invoice_number || '').trim().toUpperCase()

    if (rawCustomNo) {
      if (!isAuthorizedToEdit) {
        return { success: false, error: 'Permission denied. Only Owner, Admin, Finance, or Manager can specify custom invoice numbers.' }
      }

      const { data: csRow } = await supabase
        .from('company_settings')
        .select('invoice_prefix, hiring_invoice_prefix')
        .limit(1)
        .maybeSingle()
        .then(async (res) => {
          if (res.error && /hiring_invoice_prefix|42703/i.test(res.error.message || '')) {
            const fb = await supabase.from('company_settings').select('invoice_prefix').limit(1).maybeSingle()
            return { data: fb.data ? { ...fb.data, hiring_invoice_prefix: 'HINV' } : null, error: fb.error }
          }
          return res
        })
      const configuredPrefix = normalizeNumberPrefix(csRow?.invoice_prefix, 'INV')
      const hiringInvPrefix = normalizeNumberPrefix(csRow?.hiring_invoice_prefix, 'HINV')
      const allowedPrefixes = Array.from(new Set([`${configuredPrefix}-`, `${hiringInvPrefix}-`, 'INV-', 'HINV-', 'TT-IN-']))
      if (!allowedPrefixes.some((p) => rawCustomNo.startsWith(p))) {
        return { success: false, error: `Invoice number must start with ${configuredPrefix}- or ${hiringInvPrefix}-.` }
      }

      if (!/^[A-Z0-9-]+$/.test(rawCustomNo)) {
        return { success: false, error: 'Invalid invoice number format. Allowed characters: A–Z, 0–9, hyphens.' }
      }

      // Check unique constraint across all existing invoices
      const { data: existingInv } = await supabase
        .from('invoices')
        .select('id')
        .eq('invoice_number', rawCustomNo)
        .maybeSingle()

      if (existingInv) {
        return { success: false, error: `Invoice number ${rawCustomNo} already exists.` }
      }

      customInvoiceNo = rawCustomNo
    }

    let subtotal = 0
    const processedItems = items.map((it, idx) => {
      const lineTotal = Number(it.quantity) * Number(it.unit_price)
      subtotal += lineTotal
      return {
        ...it,
        line_total: lineTotal,
        display_order: idx,
      }
    })

    const deductionRows = (deduction_items || []).filter((d) => d.description.trim() && Number(d.amount) >= 0)

    const depositDeductionTotalInput =
      Number(headerData.deposit_deductions_total || 0) ||
      (Array.isArray(headerData.deposit_deductions_json)
        ? headerData.deposit_deductions_json.reduce(
            (sum, row) => sum + Math.max(0, Number((row as Record<string, unknown>).estimated_cost || 0)),
            0
          )
        : 0)

    const financials = calculateCommercialInvoiceFinancials({
      subtotal,
      discount_amount: Number(headerData.discount_amount),
      deduction_items: deductionRows,
      additional_charges: Number(headerData.additional_charges),
      tax_rate: Number(headerData.tax_rate),
      refundable_deposit: Number(headerData.refundable_deposit),
      deposit_deductions_total: depositDeductionTotalInput,
      amount_paid: 0,
    })

    const sanitizedHeader = sanitizePayload(headerData)
    const payload: Record<string, unknown> = {
      ...sanitizedHeader,
      business_division: invoiceDivision,
      subtotal: financials.subtotal,
      discount_amount: financials.discountAmount,
      total_deductions: financials.deductions,
      additional_charges: financials.additionalCharges,
      tax_rate: financials.taxRate,
      tax_amount: financials.taxAmount,
      grand_total: financials.netAmount,
      refundable_deposit: financials.refundableDeposit,
      deposit_deductions_json: Array.isArray(headerData.deposit_deductions_json)
        ? headerData.deposit_deductions_json
        : [],
      deposit_deductions_total: financials.depositDeductionsTotal,
      deposit_refund_balance: financials.depositRefundBalance,
      deposit_excess_due: financials.depositExcessDue,
      amount_paid: 0,
      balance_due: financials.netAmount,
      prepared_by: user.id,
      prepared_by_name_snapshot: profile?.full_name || 'Staff Member',
      prepared_by_designation_snapshot: profile?.role ? profile.role.split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'Finance Staff',
      created_by: user.id,
      updated_by: user.id,
    }

    if (customInvoiceNo) {
      payload.invoice_number = customInvoiceNo
    }

    let { data: invoice, error: invError } = await supabase
      .from('invoices')
      .insert(payload)
      .select()
      .single()

    if (invError && isMissingColumnError(invError)) {
      const { business_division: _omitInvDiv, ...legacyInvPayload } = payload
      void _omitInvDiv
      const retry = await supabase.from('invoices').insert(legacyInvPayload).select().single()
      invoice = retry.data
      invError = retry.error
    }

    if (invError || !invoice) return { success: false, error: invError?.message || 'Failed to create invoice.' }

    const itemRows = processedItems.map((it) => {
      const cleaned = sanitizePayload(it)
      delete (cleaned as Record<string, unknown>).id
      return {
        invoice_id: invoice.id,
        ...cleaned,
      }
    })

    const { error: itemsErr } = await supabase.from('invoice_items').insert(itemRows)
    if (itemsErr) {
      await supabase.from('invoices').delete().eq('id', invoice.id)
      return { success: false, error: `Failed to insert invoice line items: ${itemsErr.message}` }
    }

    if (deductionRows.length > 0) {
      const dRows = deductionRows.map((d, idx) => ({
        invoice_id: invoice.id,
        description: d.description.trim(),
        amount: Number(d.amount),
        sort_order: idx,
      }))
      await supabase.from('invoice_deductions').insert(dRows)
    }

    // Synchronize number_counters if manual high invoice number was specified
    if (customInvoiceNo) {
      await supabase.rpc('sync_document_number_counter', {
        p_entity_key: getDivisionSequenceEntityKey('invoice', invoiceDivision),
        p_assigned_number: customInvoiceNo,
      })

      // Audit Log for manual override
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'INVOICE_NUMBER_OVERRIDE',
        p_entity_type: 'invoice',
        p_entity_id: invoice.id,
        p_description: `Manual invoice number override: ${customInvoiceNo}`,
      })
    } else {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'CREATE_INVOICE',
        p_entity_type: 'invoice',
        p_entity_id: invoice.id,
        p_description: `Created invoice ${invoice.invoice_number}`,
      })
    }

    revalidatePath('/dashboard/invoices')
    revalidatePath('/dashboard')
    return { success: true, invoiceId: invoice.id, invoiceNumber: invoice.invoice_number }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create invoice.'
    return { success: false, error: msg }
  }
}

export async function updateInvoiceAction(invoiceId: string, values: InvoiceInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, role')
      .eq('id', user.id)
      .single()

    const userRole = profile?.role || 'viewer'
    const isAuthorizedToEdit = ['owner', 'admin', 'manager', 'finance_staff', 'booking_staff'].includes(userRole)
    if (!isAuthorizedToEdit) {
      return { success: false, error: 'Permission denied. You do not have permission to edit invoices.' }
    }

    const { data: existingInv, error: existError } = await supabase
      .from('invoices')
      .select('*')
      .eq('id', invoiceId)
      .single()

    if (existError || !existingInv) {
      return { success: false, error: 'Invoice not found.' }
    }

    if (['cancelled', 'void'].includes(existingInv.status)) {
      return { success: false, error: `Cannot edit an invoice in '${existingInv.status}' status.` }
    }

    const parsed = invoiceSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const { items, deduction_items, ...headerData } = parsed.data

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const existingDivision = (existingInv as { business_division?: string | null }).business_division || 'rent_a_car'
    if (!isRecordDivisionAllowed(divCtx.divisionAccess, existingDivision)) {
      return { success: false, error: 'Access denied: this invoice belongs to another business division.' }
    }
    const updDivRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: headerData.business_division || existingDivision,
    })
    if (!updDivRes.ok) {
      return { success: false, error: updDivRes.error }
    }
    const targetDivision = updDivRes.division

    // Handle Manual Invoice Number Edit / Lock
    let targetInvoiceNo = existingInv.invoice_number
    const rawCustomNo = (values.invoice_number || '').trim().toUpperCase()

    if (rawCustomNo && rawCustomNo !== existingInv.invoice_number) {
      const { data: csRow } = await supabase
        .from('company_settings')
        .select('invoice_prefix, hiring_invoice_prefix')
        .limit(1)
        .maybeSingle()
        .then(async (res) => {
          if (res.error && /hiring_invoice_prefix|42703/i.test(res.error.message || '')) {
            const fb = await supabase.from('company_settings').select('invoice_prefix').limit(1).maybeSingle()
            return { data: fb.data ? { ...fb.data, hiring_invoice_prefix: 'HINV' } : null, error: fb.error }
          }
          return res
        })
      const configuredPrefix = normalizeNumberPrefix(csRow?.invoice_prefix, 'INV')
      const hiringInvPrefix = normalizeNumberPrefix(csRow?.hiring_invoice_prefix, 'HINV')
      const allowedPrefixes = Array.from(new Set([`${configuredPrefix}-`, `${hiringInvPrefix}-`, 'INV-', 'HINV-', 'TT-IN-']))
      if (!allowedPrefixes.some((p) => rawCustomNo.startsWith(p))) {
        return { success: false, error: `Invoice number must start with ${configuredPrefix}- or ${hiringInvPrefix}-.` }
      }
      if (!/^[A-Z0-9-]+$/.test(rawCustomNo)) {
        return { success: false, error: 'Invalid invoice number format. Allowed characters: A–Z, 0–9, hyphens.' }
      }

      const { data: dupCheck } = await supabase
        .from('invoices')
        .select('id')
        .eq('invoice_number', rawCustomNo)
        .neq('id', invoiceId)
        .maybeSingle()

      if (dupCheck) {
        return { success: false, error: `Invoice number ${rawCustomNo} already exists.` }
      }

      targetInvoiceNo = rawCustomNo

      await supabase.rpc('sync_document_number_counter', {
        p_entity_key: getDivisionSequenceEntityKey('invoice', targetDivision),
        p_assigned_number: targetInvoiceNo,
      })
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'INVOICE_NUMBER_OVERRIDE',
        p_entity_type: 'invoice',
        p_entity_id: invoiceId,
        p_description: `Invoice number changed from ${existingInv.invoice_number} to ${targetInvoiceNo}`,
      })
    }

    let subtotal = 0
    const processedItems = items.map((it, idx) => {
      const lineTotal = Number(it.quantity) * Number(it.unit_price)
      subtotal += lineTotal
      return {
        ...it,
        line_total: lineTotal,
        display_order: idx,
      }
    })

    const deductionRows = (deduction_items || []).filter((d) => d.description.trim() && Number(d.amount) >= 0)

    const existingPaid = Number(existingInv.amount_paid || 0)
    const effectiveDepositDeductionsJson =
      Array.isArray(headerData.deposit_deductions_json) && headerData.deposit_deductions_json.length > 0
        ? headerData.deposit_deductions_json
        : Array.isArray(existingInv.deposit_deductions_json)
          ? existingInv.deposit_deductions_json
          : []
    const effectiveDepositDeductionsTotal =
      Number(headerData.deposit_deductions_total || 0) > 0
        ? Number(headerData.deposit_deductions_total || 0)
        : Number(existingInv.deposit_deductions_total || 0)

    const financials = calculateCommercialInvoiceFinancials({
      subtotal,
      discount_amount: Number(headerData.discount_amount),
      deduction_items: deductionRows,
      additional_charges: Number(headerData.additional_charges),
      tax_rate: Number(headerData.tax_rate),
      refundable_deposit: Number(headerData.refundable_deposit),
      deposit_deductions_total: effectiveDepositDeductionsTotal,
      amount_paid: existingPaid,
    })

    // Paid / partially paid sanity check
    if (financials.netAmount + 0.01 < existingPaid) {
      return {
        success: false,
        error: `Net amount (LKR ${financials.netAmount.toLocaleString()}) cannot be less than already paid amount (LKR ${existingPaid.toLocaleString()}).`,
      }
    }

    let resolvedStatus = headerData.status
    if (existingPaid > 0.01) {
      resolvedStatus = financials.balanceDue <= 0.01 ? 'paid' : 'partially_paid'
    } else if (headerData.status === 'draft') {
      resolvedStatus = 'draft'
    } else if (headerData.status === 'paid' || headerData.status === 'partially_paid') {
      resolvedStatus = 'issued'
    } else {
      resolvedStatus = headerData.status === 'overdue' ? 'overdue' : 'issued'
    }

    const sanitizedHeader = sanitizePayload(headerData)
    const payload: Record<string, unknown> = {
      ...sanitizedHeader,
      business_division: targetDivision,
      invoice_number: targetInvoiceNo,
      subtotal: financials.subtotal,
      discount_amount: financials.discountAmount,
      total_deductions: financials.deductions,
      additional_charges: financials.additionalCharges,
      tax_rate: financials.taxRate,
      tax_amount: financials.taxAmount,
      grand_total: financials.netAmount,
      refundable_deposit: financials.refundableDeposit,
      deposit_deductions_json: effectiveDepositDeductionsJson,
      deposit_deductions_total: financials.depositDeductionsTotal,
      deposit_refund_balance: financials.depositRefundBalance,
      deposit_excess_due: financials.depositExcessDue,
      amount_paid: existingPaid,
      balance_due: financials.balanceDue,
      status: resolvedStatus,
      paid_at: resolvedStatus === 'paid' ? existingInv.paid_at || new Date().toISOString() : null,
      ...(existingInv.status === 'draft' && resolvedStatus !== 'draft'
        ? { issued_at: existingInv.issued_at || new Date().toISOString() }
        : {}),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }

    let { error: updateErr } = await supabase
      .from('invoices')
      .update(payload)
      .eq('id', invoiceId)

    if (updateErr && isMissingColumnError(updateErr)) {
      const { business_division: _omitUpdDiv, ...legacyUpdPayload } = payload
      void _omitUpdDiv
      const retry = await supabase.from('invoices').update(legacyUpdPayload).eq('id', invoiceId)
      updateErr = retry.error
    }

    if (updateErr) return { success: false, error: updateErr.message }

    // Atomic update of line items
    await supabase.from('invoice_items').delete().eq('invoice_id', invoiceId)

    const itemRows = processedItems.map((it) => {
      const cleaned = sanitizePayload(it)
      delete (cleaned as Record<string, unknown>).id
      return {
        invoice_id: invoiceId,
        ...cleaned,
      }
    })

    const { error: updItemsErr } = await supabase.from('invoice_items').insert(itemRows)
    if (updItemsErr) {
      return { success: false, error: `Failed to update invoice line items: ${updItemsErr.message}` }
    }

    // Atomic update of deduction items
    await supabase.from('invoice_deductions').delete().eq('invoice_id', invoiceId)

    if (deductionRows.length > 0) {
      const dRows = deductionRows.map((d, idx) => ({
        invoice_id: invoiceId,
        description: d.description.trim(),
        amount: Number(d.amount),
        sort_order: idx,
      }))
      await supabase.from('invoice_deductions').insert(dRows)
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'UPDATE_INVOICE',
      p_entity_type: 'invoice',
      p_entity_id: invoiceId,
      p_description: `Updated invoice ${targetInvoiceNo}`,
    })

    revalidatePath('/dashboard/invoices')
    revalidatePath(`/dashboard/invoices/${invoiceId}`)
    revalidatePath(`/dashboard/invoices/${invoiceId}/edit`)
    revalidatePath(`/dashboard/invoices/${invoiceId}/preview`)
    revalidatePath('/dashboard/finance')
    revalidatePath('/dashboard')

    return { success: true, invoiceId, invoiceNumber: targetInvoiceNo }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update invoice.'
    return { success: false, error: msg }
  }
}

export async function createInvoiceFromBooking(bookingId: string, customInvoiceNumber?: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    // Check if an active invoice already exists for this booking
    const { data: existingInv } = await supabase
      .from('invoices')
      .select('id, invoice_number')
      .eq('booking_id', bookingId)
      .neq('status', 'cancelled')
      .maybeSingle()

    if (existingInv) {
      return {
        success: true,
        existing: true,
        invoiceId: existingInv.id,
        invoiceNumber: existingInv.invoice_number,
      }
    }

    const { data: b, error: bError } = await supabase
      .from('bookings')
      .select('*, booking_vehicles(*, vehicle:vehicles(vehicle_name, registration_number))')
      .eq('id', bookingId)
      .single()

    if (bError || !b) return { success: false, error: 'Booking not found.' }

    // Fetch originating quotation & quotation items if booking was converted from a quotation
    let quotationHeader: { additional_charges?: number | null; tax_rate?: number | null } | null = null
    let quotationItems: Record<string, unknown>[] = []
    if (b.quotation_id) {
      const [{ data: qRow }, { data: qItems }] = await Promise.all([
        supabase
          .from('quotations')
          .select('additional_charges, tax_rate')
          .eq('id', b.quotation_id)
          .maybeSingle(),
        supabase
          .from('quotation_items')
          .select('*')
          .eq('quotation_id', b.quotation_id)
          .order('display_order', { ascending: true }),
      ])
      quotationHeader = qRow
      quotationItems = (qItems as Record<string, unknown>[]) || []
    }

    const items: Array<{ description: string; quantity: number; unit_price: number; vehicle_id: string | null }> = []

    if (quotationItems.length > 0) {
      for (const qi of quotationItems) {
        const days = Math.max(0.01, Number(qi.number_of_days || 1))
        const units = Math.max(1, Number(qi.quantity || 1))
        const unitRate = Number(qi.unit_rate || 0)
        const baseDesc = typeof qi.description === 'string' && qi.description.trim()
          ? qi.description.trim()
          : `Vehicle Rental (${typeof qi.vehicle_name_snapshot === 'string' ? qi.vehicle_name_snapshot : 'Vehicle'})`
        items.push({
          description: days > 1 ? `${baseDesc} (${days} days)` : baseDesc,
          quantity: days * units,
          unit_price: unitRate,
          vehicle_id: (qi.vehicle_id as string) || null,
        })
        if (Number(qi.driver_charge || 0) > 0) {
          items.push({
            description: `Chauffeur / Driver Charge (${baseDesc})`,
            quantity: 1,
            unit_price: Number(qi.driver_charge),
            vehicle_id: (qi.vehicle_id as string) || null,
          })
        }
        if (Number(qi.additional_charge || 0) > 0) {
          items.push({
            description: `Additional Charge (${baseDesc})`,
            quantity: 1,
            unit_price: Number(qi.additional_charge),
            vehicle_id: (qi.vehicle_id as string) || null,
          })
        }
      }
    } else {
      for (const bv of (b.booking_vehicles || []) as Record<string, unknown>[]) {
        const vObj = bv.vehicle && typeof bv.vehicle === 'object' ? (bv.vehicle as Record<string, unknown>) : null
        const vName = vObj && typeof vObj.vehicle_name === 'string' ? vObj.vehicle_name : 'Vehicle'
        const vReg = vObj && typeof vObj.registration_number === 'string' ? vObj.registration_number : 'N/A'
        items.push({
          description: `Vehicle Rental: ${vName} (${vReg})`,
          quantity: 1,
          unit_price: Number(bv.vehicle_rate || 0) + Number(bv.driver_charge || 0),
          vehicle_id: (bv.vehicle_id as string) || null,
        })
      }
    }

    if (items.length === 0) {
      items.push({
        description: `Booking ${b.booking_number} Rental Service`,
        quantity: 1,
        unit_price: Number(b.subtotal || 0),
        vehicle_id: null,
      })
    }

    const itemsSubtotal = items.reduce((acc, it) => acc + it.quantity * it.unit_price, 0)
    const bookingTaxBase = Math.max(1, itemsSubtotal - Number(b.discount_amount || 0) + Number(quotationHeader?.additional_charges || 0))
    const resolvedTaxRate =
      quotationHeader?.tax_rate !== undefined && quotationHeader?.tax_rate !== null
        ? Number(quotationHeader.tax_rate)
        : Number(b.tax_amount || 0) > 0
        ? Math.round(((Number(b.tax_amount) / bookingTaxBase) * 100) * 100) / 100
        : 0

    const { data: bookingCharges } = await supabase
      .from('booking_charges')
      .select('charge_type, description, amount')
      .eq('booking_id', bookingId)
      .neq('status', 'waived')
      .order('created_at', { ascending: true })

    const returnDeductionsJson = (bookingCharges || []).map((c) => ({
      charge_type: normalizeReturnChargeType(c.charge_type),
      damage_description: String(c.description || 'Return Charge'),
      estimated_cost: Math.max(0, Number(c.amount || 0)),
    }))
    const returnDeductionsTotal = returnDeductionsJson.reduce(
      (sum, d) => sum + Number(d.estimated_cost || 0),
      0
    )

    return await createInvoice({
      business_division: b.business_division === 'hiring' ? 'hiring' : 'rent_a_car',
      booking_id: b.id,
      quotation_id: b.quotation_id,
      customer_id: b.customer_id,
      invoice_number: customInvoiceNumber || undefined,
      invoice_date: new Date().toISOString().split('T')[0],
      currency: b.currency || 'LKR',
      exchange_rate: Number(b.exchange_rate || 1.0),
      discount_amount: Number(b.discount_amount || 0),
      additional_charges: Number(quotationHeader?.additional_charges || 0),
      tax_rate: Number.isFinite(resolvedTaxRate) ? resolvedTaxRate : 0,
      refundable_deposit: Number(b.refundable_deposit || 0),
      deposit_deductions_json: returnDeductionsJson,
      deposit_deductions_total: returnDeductionsTotal,
      total_deductions: Number(b.advance_paid || 0),
      deduction_items: Number(b.advance_paid || 0) > 0 ? [{ description: 'Advance Payment Credit', amount: Number(b.advance_paid), sort_order: 0 }] : [],
      status: 'draft',
      items: items.map((it, idx) => ({ ...it, display_order: idx })),
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invoice creation failed.'
    return { success: false, error: msg }
  }
}

export async function issueInvoice(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const invCheck = await supabase.from('invoices').select('id, business_division').eq('id', id).maybeSingle()
    if (!invCheck.error && invCheck.data) {
      if (!isRecordDivisionAllowed(divCtx.divisionAccess, (invCheck.data as { business_division?: string | null }).business_division)) {
        return { success: false, error: 'Access denied: this invoice belongs to another business division.' }
      }
    }

    const { error } = await supabase
      .from('invoices')
      .update({
        status: 'issued',
        issued_at: new Date().toISOString(),
      })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    revalidatePath('/dashboard/invoices')
    revalidatePath(`/dashboard/invoices/${id}`)
    revalidatePath('/dashboard/finance')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Action failed.'
    return { success: false, error: msg }
  }
}

export async function duplicateInvoiceAction(id: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: orig, error: origErr } = await supabase
      .from('invoices')
      .select('*, items:invoice_items(*), deductions:invoice_deductions(*)')
      .eq('id', id)
      .single()

    if (origErr || !orig) return { success: false, error: 'Original invoice not found.' }

    const todayColombo = getColomboTodayString()
    const origItems = Array.isArray(orig.items) ? orig.items : []
    const origDeductions = Array.isArray(orig.deductions)
      ? orig.deductions.map((d: Record<string, unknown>, idx: number) => ({
          description: String(d.description || 'Deduction'),
          amount: Number(d.amount || 0),
          sort_order: typeof d.sort_order === 'number' ? Number(d.sort_order) : idx,
        }))
      : []

    const safeDepositDeductions = Array.isArray(orig.deposit_deductions_json)
      ? (orig.deposit_deductions_json as Record<string, unknown>[])
      : []

    const res = await createInvoice({
      business_division: orig.business_division === 'hiring' ? 'hiring' : 'rent_a_car',
      customer_id: orig.customer_id,
      booking_id: orig.booking_id || null,
      quotation_id: orig.quotation_id || null,
      invoice_date: todayColombo,
      due_date: new Date(Date.parse(`${todayColombo}T00:00:00Z`) + 7 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10),
      payment_terms: orig.payment_terms || null,
      nature_of_invoice: orig.nature_of_invoice || null,
      currency: orig.currency || 'LKR',
      exchange_rate: Number(orig.exchange_rate || 1.0),
      discount_amount: Number(orig.discount_amount || 0),
      discount_description: orig.discount_description || null,
      additional_charges: Number(orig.additional_charges || 0),
      additional_charge_description: orig.additional_charge_description || null,
      tax_rate: Number(orig.tax_rate || 0),
      refundable_deposit: Number(orig.refundable_deposit || 0),
      deposit_deductions_json: safeDepositDeductions,
      deposit_deductions_total: Number(orig.deposit_deductions_total || 0),
      total_deductions: Number(orig.total_deductions || 0),
      deduction_description: orig.deduction_description || null,
      deduction_items: origDeductions,
      customer_snapshot:
        orig.customer_snapshot && typeof orig.customer_snapshot === 'object'
          ? (orig.customer_snapshot as Record<string, unknown>)
          : null,
      rental_vehicle_snapshot:
        orig.rental_vehicle_snapshot && typeof orig.rental_vehicle_snapshot === 'object'
          ? (orig.rental_vehicle_snapshot as Record<string, unknown>)
          : null,
      terms_and_conditions: orig.terms_and_conditions || null,
      special_notes: orig.special_notes || null,
      important_message: orig.important_message || null,
      notes: `Duplicated from ${orig.invoice_number}.${orig.notes ? ` ${orig.notes}` : ''}`,
      status: 'draft',
      items: (origItems.length > 0
        ? origItems
        : [{ description: 'Vehicle Rental Service', quantity: 1, unit_price: 0, display_order: 0 }]
      ).map((it: Record<string, unknown>, idx: number) => ({
        vehicle_id: typeof it.vehicle_id === 'string' ? it.vehicle_id : null,
        description: String(it.description || 'Rental Item'),
        quantity: Math.max(0.01, Number(it.quantity || 1)),
        unit_price: Math.max(0, Number(it.unit_price || 0)),
        display_order: Number(it.display_order ?? idx),
      })),
    })

    if (res.success && res.invoiceId) {
      await supabase.from('document_activity_logs').insert({
        document_type: 'invoice',
        document_id: res.invoiceId,
        action: 'INVOICE_DUPLICATED',
        change_summary: `Created duplicate draft invoice ${'invoiceNumber' in res ? res.invoiceNumber || '' : ''} from ${orig.invoice_number}`,
        user_id: user.id,
      })
    }

    return res
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Duplication failed.'
    return { success: false, error: msg }
  }
}

export async function cancelOrVoidInvoiceAction(id: string, reason: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    let invRes = await supabase.from('invoices').select('status, invoice_number, business_division').eq('id', id).single()
    if (invRes.error && isMissingColumnError(invRes.error)) {
      const legacyRes = await supabase.from('invoices').select('status, invoice_number').eq('id', id).single()
      invRes = {
        ...legacyRes,
        data: legacyRes.data ? { ...legacyRes.data, business_division: 'rent_a_car' } : null,
      } as typeof invRes
    }
    const inv = invRes.data
    if (!inv) return { success: false, error: 'Invoice not found.' }

    if (user) {
      const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
      if (!isRecordDivisionAllowed(divCtx.divisionAccess, (inv as { business_division?: string | null }).business_division)) {
        return { success: false, error: 'Access denied: this invoice belongs to another business division.' }
      }
    }

    const targetStatus = inv.status === 'issued' ? 'void' : 'cancelled'

    const { error } = await supabase
      .from('invoices')
      .update({
        status: targetStatus,
        notes: `[${targetStatus.toUpperCase()}: ${reason}]`,
      })
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    await supabase.from('document_activity_logs').insert({
      document_type: 'invoice',
      document_id: id,
      action: targetStatus === 'void' ? 'INVOICE_VOIDED' : 'INVOICE_CANCELLED',
      change_summary: `Updated status of ${inv.invoice_number} to ${targetStatus}: ${reason}`,
      user_id: user?.id || null,
    })

    revalidatePath('/dashboard/invoices')
    revalidatePath(`/dashboard/invoices/${id}`)
    revalidatePath('/dashboard/finance')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Operation failed.'
    return { success: false, error: msg }
  }
}
