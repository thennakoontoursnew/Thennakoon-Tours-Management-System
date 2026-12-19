'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { transitionBookingStatus, BookingStatus } from '@/lib/bookings/booking-workflow'
import { syncBookingReturnSettlementToInvoice } from '@/lib/bookings/return-settlement-service'
import { recordAuditEvent } from '@/lib/audit/audit-service'

export async function executeBookingTransitionAction(
  bookingId: string,
  targetStatus: BookingStatus,
  payload?: Record<string, unknown>
) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, message: 'Your session expired. Please sign in again.' }
    }

    let userRole = 'viewer'
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (prof?.role) userRole = prof.role

    const { data: prevBk } = await supabase
      .from('bookings')
      .select('booking_number, status')
      .eq('id', bookingId)
      .maybeSingle()

    const result = await transitionBookingStatus(supabase, bookingId, targetStatus, user.id, {
      ...payload,
      isOwner: userRole === 'owner',
    })

    if (result.success) {
      await recordAuditEvent(supabase, {
        action: 'STATUS_CHANGE',
        entityType: 'booking',
        entityId: bookingId,
        referenceCode: prevBk?.booking_number || null,
        description: `Transitioned booking ${prevBk?.booking_number || bookingId} from "${prevBk?.status || 'unknown'}" to "${targetStatus}"`,
        oldValues: { status: prevBk?.status || null },
        newValues: { status: targetStatus },
      })
      revalidatePath(`/dashboard/bookings/${bookingId}`)
      revalidatePath('/dashboard/bookings')
      revalidatePath('/dashboard/invoices')
      revalidatePath('/dashboard/audit-logs')
      revalidatePath('/dashboard')
    }

    return result
  } catch (err: unknown) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unexpected error updating booking status.',
    }
  }
}

const VALID_BOOKING_CHARGE_TYPES = new Set([
  'extra_km',
  'fuel_shortage',
  'damage',
  'late_return',
  'cleaning',
  'toll',
  'parking',
  'airport_drop',
  'airport_pickup',
  'other',
])

export async function addBookingExtraChargeAction(
  bookingId: string,
  chargeData: {
    charge_type: string
    description: string
    quantity: number
    unit_amount: number
    amount: number
    status?: string
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const normalizedType = String(chargeData.charge_type || 'other').trim().toLowerCase()
    if (!VALID_BOOKING_CHARGE_TYPES.has(normalizedType)) {
      return { success: false, error: `Invalid booking charge type "${chargeData.charge_type}".` }
    }

    const description = chargeData.description?.trim()
    if (!description) {
      return { success: false, error: 'Charge description is required.' }
    }

    const quantity = Number(chargeData.quantity || 1)
    const unitAmount = Number(chargeData.unit_amount || 0)
    const amount = Number(chargeData.amount ?? quantity * unitAmount)

    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitAmount) || unitAmount < 0 || !Number.isFinite(amount) || amount < 0) {
      return { success: false, error: 'Please enter valid numeric quantity and amount values.' }
    }

    const { error } = await supabase.from('booking_charges').insert({
      booking_id: bookingId,
      charge_type: normalizedType,
      description,
      quantity,
      unit_amount: unitAmount,
      amount,
      status: chargeData.status || 'pending',
      created_by: user.id,
    })

    if (error) {
      return { success: false, error: `Failed to add extra charge: ${error.message}` }
    }

    if (chargeData.charge_type === 'damage') {
      const { data: bv } = await supabase
        .from('booking_vehicles')
        .select('vehicle_id')
        .eq('booking_id', bookingId)
        .limit(1)
        .maybeSingle()

      if (bv?.vehicle_id) {
        await supabase.from('vehicle_damage_records').insert({
          vehicle_id: bv.vehicle_id,
          booking_id: bookingId,
          damage_type: 'booking_return_damage',
          location: 'Booking Extra Charge',
          severity: amount >= 25000 ? 'major' : 'moderate',
          description,
          estimated_cost: amount,
          responsibility: 'customer',
          status: 'reported',
          reported_at: new Date().toISOString(),
          created_by: user.id,
        })
      }
    }

    await syncBookingReturnSettlementToInvoice(supabase, bookingId, user.id)

    await supabase.from('document_activity_logs').insert({
      document_type: 'booking',
      document_id: bookingId,
      action: 'EXTRA_CHARGE_ADDED',
      change_summary: `Added extra charge: ${description} (LKR ${amount.toLocaleString()})`,
      user_id: user.id,
    })

    await recordAuditEvent(supabase, {
      action: 'ADD_BOOKING_CHARGE',
      entityType: 'booking',
      entityId: bookingId,
      description: `Added extra booking charge (${chargeData.charge_type || 'other'}): ${description} — LKR ${amount.toLocaleString()}`,
      newValues: {
        charge_type: chargeData.charge_type || 'other',
        description,
        quantity,
        unit_amount: unitAmount,
        amount,
      },
    })

    revalidatePath(`/dashboard/bookings/${bookingId}`)
    revalidatePath('/dashboard/invoices')
    revalidatePath('/dashboard/audit-logs')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to add extra charge.',
    }
  }
}
