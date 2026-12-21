'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { formatZodIssueError, paymentSchema, sanitizePayload } from '@/lib/validations/sales-documents'
import { PAYMENT_FOR_MAP, type PaymentForType } from '@/lib/finance/payment-constants'
import { z } from 'zod'

type PaymentInput = z.infer<typeof paymentSchema>

function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100
}

function normalizePaymentTimestamp(dateInput: string): string {
  const trimmed = String(dateInput || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T12:00:00.000Z`
  }
  const parsed = new Date(trimmed)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString()
  }
  return new Date().toISOString()
}

export async function recordPaymentAction(values: PaymentInput) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated. Please sign in again.' }

    const parsed = paymentSchema.safeParse(values)
    if (!parsed.success) {
      return { success: false, error: formatZodIssueError(parsed.error) }
    }

    const payload = sanitizePayload(parsed.data)
    const paymentFor = (payload.payment_for || 'invoice') as PaymentForType

    let resolvedCustomerId = payload.customer_id || null
    let resolvedBookingId = payload.booking_id || null
    let resolvedAgreementId = payload.agreement_id || null
    const resolvedExtensionId = payload.extension_id || null
    let resolvedCurrency = (payload.currency || 'LKR').toUpperCase()
    let resolvedExchangeRate = Number(payload.exchange_rate || 1.0)
    if (!Number.isFinite(resolvedExchangeRate) || resolvedExchangeRate <= 0) {
      resolvedExchangeRate = 1.0
    }

    // 1. Resolve Extension / Agreement context if supplied
    let extensionLabel = ''
    if (resolvedExtensionId) {
      const { data: ext, error: extErr } = await supabase
        .from('agreement_extensions')
        .select('id, extension_number, user_agreement_id, vehicle_reg_no, extension_duration_label')
        .eq('id', resolvedExtensionId)
        .single()

      if (extErr || !ext) {
        return { success: false, error: 'Selected Agreement Extension record was not found.' }
      }
      if (!resolvedAgreementId && ext.user_agreement_id) {
        resolvedAgreementId = ext.user_agreement_id
      }
      extensionLabel = ext.extension_number || ''
    }

    let agreementLabel = ''
    let agreementDivision: string | null = null
    if (resolvedAgreementId) {
      let agrRes = await supabase
        .from('rental_agreements')
        .select('id, agreement_number, booking_id, customer_id, business_division')
        .eq('id', resolvedAgreementId)
        .single()

      if (agrRes.error && /business_division|42703|schema cache/i.test(agrRes.error.message || '')) {
        const legacyAgrRes = await supabase
          .from('rental_agreements')
          .select('id, agreement_number, booking_id, customer_id')
          .eq('id', resolvedAgreementId)
          .single()
        agrRes = {
          ...legacyAgrRes,
          data: legacyAgrRes.data ? { ...legacyAgrRes.data, business_division: 'rent_a_car' } : null,
        } as typeof agrRes
      }

      const { data: agr, error: agrErr } = agrRes
      if (agrErr || !agr) {
        return { success: false, error: 'Selected Rental Agreement was not found.' }
      }
      if (!resolvedBookingId && agr.booking_id) {
        resolvedBookingId = agr.booking_id
      }
      if (!resolvedCustomerId && agr.customer_id) {
        resolvedCustomerId = agr.customer_id
      }
      agreementLabel = agr.agreement_number || ''
      agreementDivision = (agr as { business_division?: string | null }).business_division || null
    }

    // 2. Resolve & Validate Invoice if linked
    let currentInvoice: {
      id: string
      invoice_number: string
      customer_id: string
      booking_id: string | null
      business_division?: string | null
      grand_total: number
      amount_paid: number
      balance_due: number
      status: string
      currency: string | null
      exchange_rate: number | null
    } | null = null

    if (paymentFor === 'invoice' && !payload.invoice_id) {
      return { success: false, error: 'Please select an Invoice for this Invoice Payment.' }
    }

    if (payload.invoice_id) {
      let invRes = await supabase
        .from('invoices')
        .select('id, invoice_number, customer_id, booking_id, business_division, grand_total, amount_paid, balance_due, status, currency, exchange_rate')
        .eq('id', payload.invoice_id)
        .single()

      if (invRes.error && /business_division|42703|schema cache/i.test(invRes.error.message || '')) {
        const legacyInvRes = await supabase
          .from('invoices')
          .select('id, invoice_number, customer_id, booking_id, grand_total, amount_paid, balance_due, status, currency, exchange_rate')
          .eq('id', payload.invoice_id)
          .single()
        invRes = {
          ...legacyInvRes,
          data: legacyInvRes.data ? { ...legacyInvRes.data, business_division: 'rent_a_car' } : null,
        } as typeof invRes
      }

      const { data: inv, error: invErr } = invRes

      if (invErr || !inv) {
        return { success: false, error: 'Target invoice not found.' }
      }
      if (inv.status === 'cancelled') {
        return { success: false, error: 'Cannot record payment for a cancelled invoice.' }
      }

      if (!resolvedCustomerId && inv.customer_id) {
        resolvedCustomerId = inv.customer_id
      }
      if (!resolvedBookingId && inv.booking_id) {
        resolvedBookingId = inv.booking_id
      }

      const invCurrency = (inv.currency || 'LKR').toUpperCase()
      const invRate = Number(inv.exchange_rate || 1.0) || 1.0

      if (!values.currency) {
        resolvedCurrency = invCurrency
        resolvedExchangeRate = invRate
      } else if (resolvedCurrency === invCurrency && resolvedExchangeRate === 1.0 && invRate !== 1.0) {
        resolvedExchangeRate = invRate
      }

      const payLkr = Number(payload.amount) * resolvedExchangeRate
      const invBalanceLkr = Number(inv.balance_due || 0) * invRate

      if (resolvedCurrency === invCurrency) {
        if (Number(payload.amount) > Number(inv.balance_due) + 0.01) {
          return {
            success: false,
            error: `Payment amount (${invCurrency} ${Number(payload.amount).toLocaleString()}) exceeds remaining balance due (${invCurrency} ${Number(inv.balance_due).toLocaleString()}).`,
          }
        }
      } else if (payLkr > invBalanceLkr + 5) {
        return {
          success: false,
          error: `Payment amount (~LKR ${Math.round(payLkr).toLocaleString()}) exceeds invoice remaining balance (~LKR ${Math.round(invBalanceLkr).toLocaleString()}).`,
        }
      }

      currentInvoice = inv
    }

    // 3. Resolve Booking if linked
    let currentBooking: {
      id: string
      booking_number: string
      customer_id: string
      grand_total: number
      advance_paid: number
      balance_due: number
      status: string
      currency: string | null
      exchange_rate: number | null
    } | null = null

    if (resolvedBookingId) {
      let bRes = await supabase
        .from('bookings')
        .select('id, booking_number, customer_id, business_division, grand_total, advance_paid, balance_due, status, currency, exchange_rate')
        .eq('id', resolvedBookingId)
        .single()

      if (bRes.error && /business_division|42703|schema cache/i.test(bRes.error.message || '')) {
        const legacyBRes = await supabase
          .from('bookings')
          .select('id, booking_number, customer_id, grand_total, advance_paid, balance_due, status, currency, exchange_rate')
          .eq('id', resolvedBookingId)
          .single()
        bRes = {
          ...legacyBRes,
          data: legacyBRes.data ? { ...legacyBRes.data, business_division: 'rent_a_car' } : null,
        } as typeof bRes
      }

      const { data: booking, error: bErr } = bRes

      if (bErr || !booking) {
        return { success: false, error: 'Linked booking record not found.' }
      }
      if (!resolvedCustomerId && booking.customer_id) {
        resolvedCustomerId = booking.customer_id
      }
      if (!values.currency && !currentInvoice && booking.currency && booking.currency !== 'LKR') {
        resolvedCurrency = booking.currency.toUpperCase()
        resolvedExchangeRate = Number(booking.exchange_rate || 1.0) || 1.0
      }
      currentBooking = booking
    }

    if (!resolvedCustomerId) {
      return { success: false, error: 'Please select a customer (or pick a customer invoice/booking).' }
    }

    const { getServerDivisionContext, resolveDivisionForMutation, isRecordDivisionAllowed } = await import('@/lib/divisions/division-server')
    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const inheritedDiv =
      currentInvoice?.business_division ||
      (currentBooking as { business_division?: string | null } | null)?.business_division ||
      agreementDivision ||
      (values as { business_division?: string | null }).business_division ||
      null
    if (inheritedDiv && !isRecordDivisionAllowed(divCtx.divisionAccess, inheritedDiv)) {
      return { success: false, error: 'Access denied: cannot record payment for another division.' }
    }
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: inheritedDiv,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const paymentDivision = divRes.division

    // 4. Construct Default Allocation Label if blank
    let finalAllocationLabel = payload.allocation_label ? String(payload.allocation_label).trim() : ''
    if (!finalAllocationLabel) {
      if (paymentFor === 'invoice' && currentInvoice) {
        finalAllocationLabel = `Invoice ${currentInvoice.invoice_number}`
      } else if (paymentFor === 'booking_advance' && currentBooking) {
        finalAllocationLabel = `Booking ${currentBooking.booking_number} Advance`
      } else if (paymentFor === 'security_deposit') {
        finalAllocationLabel = currentBooking
          ? `Refundable Security Deposit — ${currentBooking.booking_number}`
          : 'Refundable Security Deposit'
      } else if (paymentFor === 'agreement_extension') {
        const refPart = [extensionLabel, agreementLabel].filter(Boolean).join(' / ')
        finalAllocationLabel = refPart ? `Agreement Extension — ${refPart}` : 'Agreement Extension / Renewal'
      } else {
        finalAllocationLabel = PAYMENT_FOR_MAP[paymentFor]?.label || 'Direct Payment'
      }
    }

    const paymentTimestamp = normalizePaymentTimestamp(payload.payment_date)

    // 5. Insert Payment Record
    const paymentInsertPayload = {
      business_division: paymentDivision,
      invoice_id: payload.invoice_id || null,
      booking_id: resolvedBookingId,
      agreement_id: resolvedAgreementId,
      extension_id: resolvedExtensionId,
      customer_id: resolvedCustomerId,
      payment_for: paymentFor,
      allocation_label: finalAllocationLabel,
      payment_date: paymentTimestamp,
      amount: Number(payload.amount),
      currency: resolvedCurrency,
      exchange_rate: resolvedExchangeRate,
      payment_method: payload.payment_method,
      reference_number: payload.reference_number || null,
      bank_name: payload.bank_name || null,
      notes: payload.notes || null,
      status: payload.status || 'completed',
      recorded_by: user.id,
    }

    let { data: payment, error: pError } = await supabase
      .from('payments')
      .insert(paymentInsertPayload)
      .select()
      .single()

    if (pError && /business_division|42703|schema cache/i.test(pError.message || '')) {
      const { business_division: _omitDiv, ...legacyPayPayload } = paymentInsertPayload
      void _omitDiv
      const retry = await supabase.from('payments').insert(legacyPayPayload).select().single()
      payment = retry.data
      pError = retry.error
    }

    if (pError || !payment) {
      return { success: false, error: pError?.message || 'Failed to record payment into database.' }
    }

    // 6. Authoritatively Sync Linked Invoice Balance & Status
    if (currentInvoice && payment.status === 'completed') {
      const invCurrency = (currentInvoice.currency || 'LKR').toUpperCase()
      const invRate = Number(currentInvoice.exchange_rate || 1.0) || 1.0

      const { data: invPayments } = await supabase
        .from('payments')
        .select('amount, currency, exchange_rate')
        .eq('invoice_id', currentInvoice.id)
        .eq('status', 'completed')

      const totalPaidInInvCurrency = roundCurrency(
        (invPayments || []).reduce((acc, row) => {
          const rowCur = (row.currency || 'LKR').toUpperCase()
          const rowAmt = Number(row.amount || 0)
          if (rowCur === invCurrency) return acc + rowAmt
          const rowRate = Number(row.exchange_rate || 1.0) || 1.0
          return acc + (rowAmt * rowRate) / invRate
        }, 0)
      )

      const newBalance = Math.max(0, roundCurrency(Number(currentInvoice.grand_total || 0) - totalPaidInInvCurrency))
      const newStatus =
        newBalance <= 0.01 ? 'paid' : totalPaidInInvCurrency > 0 ? 'partially_paid' : currentInvoice.status

      const { error: invUpdErr } = await supabase
        .from('invoices')
        .update({
          amount_paid: totalPaidInInvCurrency,
          balance_due: newBalance,
          status: newStatus,
          paid_at: newStatus === 'paid' ? new Date().toISOString() : null,
          updated_by: user.id,
        })
        .eq('id', currentInvoice.id)

      if (invUpdErr) {
        return {
          success: false,
          error: `Payment ${payment.payment_number || ''} recorded, but failed to update Invoice status: ${invUpdErr.message}`,
        }
      }
    }

    // 7. Authoritatively Sync Linked Booking (or Security Deposit)
    if (currentBooking && payment.status === 'completed') {
      if (paymentFor === 'security_deposit') {
        const depositLkr = roundCurrency(Number(payment.amount) * resolvedExchangeRate)
        const { data: existingDep } = await supabase
          .from('refundable_deposits')
          .select('id, amount')
          .eq('booking_id', currentBooking.id)
          .maybeSingle()

        if (existingDep) {
          await supabase
            .from('refundable_deposits')
            .update({
              amount: depositLkr,
              status: 'received',
              received_at: new Date().toISOString(),
            })
            .eq('id', existingDep.id)
        } else {
          await supabase.from('refundable_deposits').insert({
            booking_id: currentBooking.id,
            customer_id: resolvedCustomerId,
            amount: depositLkr,
            status: 'received',
            received_at: new Date().toISOString(),
          })
        }
      } else {
        const bCurrency = (currentBooking.currency || 'LKR').toUpperCase()
        const bRate = Number(currentBooking.exchange_rate || 1.0) || 1.0

        const { data: bookingPayments } = await supabase
          .from('payments')
          .select('amount, currency, exchange_rate, payment_for')
          .eq('booking_id', currentBooking.id)
          .eq('status', 'completed')

        const rentalPaid = roundCurrency(
          (bookingPayments || [])
            .filter((row) => row.payment_for !== 'security_deposit')
            .reduce((acc, row) => {
              const rowCur = (row.currency || 'LKR').toUpperCase()
              const rowAmt = Number(row.amount || 0)
              if (rowCur === bCurrency) return acc + rowAmt
              const rowRate = Number(row.exchange_rate || 1.0) || 1.0
              return acc + (rowAmt * rowRate) / bRate
            }, 0)
        )

        const newBookingBalance = Math.max(0, roundCurrency(Number(currentBooking.grand_total || 0) - rentalPaid))
        const bookingUpdate: Record<string, unknown> = {
          advance_paid: rentalPaid,
          balance_due: newBookingBalance,
          updated_by: user.id,
        }
        if (currentBooking.status === 'pending' && rentalPaid > 0) {
          bookingUpdate.status = 'confirmed'
          bookingUpdate.confirmed_at = new Date().toISOString()
        }

        await supabase.from('bookings').update(bookingUpdate).eq('id', currentBooking.id)
      }
    }

    // 8. Auto-Generate Official Payment Receipt
    const receiptInsertPayload = {
      business_division: paymentDivision,
      payment_id: payment.id,
      invoice_id: payment.invoice_id,
      booking_id: payment.booking_id,
      customer_id: payment.customer_id,
      receipt_date: payment.payment_date,
      amount: payment.amount,
      currency: payment.currency || 'LKR',
      exchange_rate: payment.exchange_rate || 1.0,
      payment_method: payment.payment_method,
      reference_number: payment.reference_number,
      payment_reason: finalAllocationLabel,
      notes: payment.notes || finalAllocationLabel,
      prepared_by: user.id,
    }

    let { data: receipt, error: rError } = await supabase
      .from('receipts')
      .insert(receiptInsertPayload)
      .select('id, receipt_number')
      .single()

    if (rError && /business_division|42703|schema cache/i.test(rError.message || '')) {
      const { business_division: _omitRcptDiv, ...legacyRcptPayload } = receiptInsertPayload
      void _omitRcptDiv
      const retry = await supabase
        .from('receipts')
        .insert(legacyRcptPayload)
        .select('id, receipt_number')
        .single()
      receipt = retry.data
      rError = retry.error
    }

    if (rError || !receipt) {
      return {
        success: false,
        error: `Payment ${payment.payment_number || ''} was saved, but receipt creation failed: ${rError?.message || 'Unknown error'}`,
      }
    }

    // 9. Audit Log (best effort)
    try {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'RECORD_PAYMENT',
        p_entity_type: 'payment',
        p_entity_id: payment.id,
        p_description: `Recorded ${finalAllocationLabel} payment (${payment.payment_number || payment.id}) of ${payment.currency || 'LKR'} ${payment.amount} via ${payment.payment_method}`,
      })
    } catch {
      // Do not fail completed transaction if audit logger throws
    }

    try {
      if (payment.invoice_id) revalidatePath(`/dashboard/invoices/${payment.invoice_id}`)
      if (payment.booking_id) revalidatePath(`/dashboard/bookings/${payment.booking_id}`)
      revalidatePath('/dashboard/payments')
      revalidatePath('/dashboard/finance')
      revalidatePath('/dashboard/finance/payments')
      revalidatePath('/dashboard/finance/reports')
      revalidatePath('/dashboard/invoices')
      revalidatePath('/dashboard/bookings')
      revalidatePath('/dashboard/receipts')
      revalidatePath('/dashboard')
    } catch (revalErr) {
      console.warn('[recordPaymentAction] Non-fatal revalidatePath warning:', revalErr)
    }

    return {
      success: true,
      paymentId: payment.id,
      paymentNumber: payment.payment_number,
      receiptId: receipt.id,
      receiptNumber: receipt.receipt_number,
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected failure recording payment.'
    return { success: false, error: message }
  }
}

export async function recordPayment(values: PaymentInput) {
  return recordPaymentAction(values)
}
