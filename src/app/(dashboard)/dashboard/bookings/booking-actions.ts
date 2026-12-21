'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { bookingSchema, formatZodIssueError, sanitizePayload } from '@/lib/validations/sales-documents'
import { getDivisionSequenceEntityKey, resyncDocumentCounterSafe } from '@/lib/utils/document-numbering'
import {
  getServerDivisionContext,
  isRecordDivisionAllowed,
  resolveDivisionForMutation,
} from '@/lib/divisions/division-server'
import { getErrorMessage } from '@/lib/validations/zod-helpers'
import { z } from 'zod'

type BookingInput = z.infer<typeof bookingSchema>

export async function checkAvailabilityAction(vehicleId: string, startAt: string, endAt: string, excludeBookingId?: string) {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('check_vehicle_availability', {
      p_vehicle_id: vehicleId,
      p_start_at: startAt,
      p_end_at: endAt,
      p_exclude_booking_id: excludeBookingId || null,
    })

    if (error || !data || data.length === 0) {
      return { isAvailable: true, conflictReason: 'Available' }
    }

    return {
      isAvailable: data[0].is_available,
      conflictReason: data[0].conflict_reason,
      conflictingBookingNumber: data[0].conflicting_booking_number,
    }
  } catch (err: unknown) {
    return { isAvailable: false, conflictReason: getErrorMessage(err, 'Availability check failed.') }
  }
}

export async function createBooking(values: BookingInput) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const parsed = bookingSchema.safeParse(values)
    if (!parsed.success) return { success: false, error: formatZodIssueError(parsed.error) }

    const { vehicles, ...headerData } = parsed.data

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: headerData.business_division,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const resolvedDivision = divRes.division

    // Check availability for each assigned vehicle (shared fleet across both divisions)
    for (const v of vehicles) {
      const avail = await checkAvailabilityAction(v.vehicle_id, v.rental_start_at, v.rental_end_at)
      if (!avail.isAvailable) {
        return { success: false, error: `Vehicle availability conflict: ${avail.conflictReason}` }
      }
    }

    let subtotal = 0
    let deposit = 0
    const processedVehicles = vehicles.map((v) => {
      const lineTotal = Number(v.vehicle_rate) + Number(v.driver_charge)
      subtotal += lineTotal
      deposit += Number(v.deposit_amount)
      return {
        ...v,
      }
    })

    const grandTotal = Math.max(0, subtotal - Number(headerData.discount_amount) + Number(headerData.tax_amount) + deposit)

    const sanitizedHeader = sanitizePayload(headerData)
    const payload = {
      ...sanitizedHeader,
      business_division: resolvedDivision,
      subtotal,
      refundable_deposit: deposit,
      grand_total: grandTotal,
      balance_due: grandTotal - Number(headerData.advance_required),
      created_by: user.id,
      updated_by: user.id,
    }

    const { data: booking, error: bError } = await supabase
      .from('bookings')
      .insert(payload)
      .select()
      .single()

    if (bError || !booking) return { success: false, error: bError?.message || 'Failed to create booking.' }

    // Insert booking vehicles (strip optional id so Postgres DEFAULT gen_random_uuid() always applies)
    const vRows = processedVehicles.map((vehicleItem) => {
      const cleaned = sanitizePayload(vehicleItem)
      delete (cleaned as Record<string, unknown>).id
      return {
        booking_id: booking.id,
        ...cleaned,
      }
    })

    const { error: vError } = await supabase.from('booking_vehicles').insert(vRows)
    if (vError) {
      await supabase.from('bookings').delete().eq('id', booking.id)
      await resyncDocumentCounterSafe(
        supabase,
        getDivisionSequenceEntityKey('booking', resolvedDivision)
      )
      return { success: false, error: `Failed to insert booking vehicles: ${vError.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CREATE_BOOKING',
      p_entity_type: 'booking',
      p_entity_id: booking.id,
      p_description: `Created booking ${booking.booking_number}`,
    })

    revalidatePath('/dashboard/bookings')
    revalidatePath('/dashboard')
    return { success: true, bookingId: booking.id }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to create booking.') }
  }
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'on_trip', 'completed', 'cancelled', 'no_show'],
  in_progress: ['completed', 'cancelled'],
  on_trip: ['completed', 'cancelled'],
  completed: ['closed'],
  closed: [],
  cancelled: [],
  no_show: [],
}

export async function updateBookingStatus(id: string, newStatus: string, reason?: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: currentB, error: curErr } = await supabase
      .from('bookings')
      .select('status, booking_number, business_division')
      .eq('id', id)
      .single()

    if (curErr || !currentB) return { success: false, error: 'Booking not found.' }

    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    if (!isRecordDivisionAllowed(divCtx.divisionAccess, (currentB as { business_division?: string }).business_division)) {
      return { success: false, error: 'Access denied: cannot modify bookings from another division.' }
    }

    const oldStatus = currentB.status
    const allowed = VALID_TRANSITIONS[oldStatus] || []

    if (oldStatus !== newStatus && !allowed.includes(newStatus)) {
      return {
        success: false,
        error: `Cannot transition booking status from "${oldStatus.toUpperCase()}" to "${newStatus.toUpperCase()}".`,
      }
    }

    const updatePayload: Record<string, unknown> = { status: newStatus, updated_by: user.id, updated_at: new Date().toISOString() }
    if (newStatus === 'confirmed') updatePayload.confirmed_at = new Date().toISOString()
    if (newStatus === 'completed') updatePayload.completed_at = new Date().toISOString()
    if (newStatus === 'cancelled') updatePayload.cancelled_at = new Date().toISOString()

    const { error } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', id)

    if (error) return { success: false, error: error.message }

    const summaryText = reason
      ? `Changed status from ${oldStatus.toUpperCase()} to ${newStatus.toUpperCase()} (Reason: ${reason})`
      : `Changed status from ${oldStatus.toUpperCase()} to ${newStatus.toUpperCase()}`

    await supabase.from('document_activity_logs').insert({
      document_type: 'booking',
      document_id: id,
      action: 'UPDATE_STATUS',
      change_summary: summaryText,
      previous_status: oldStatus,
      new_status: newStatus,
      metadata: { reason: reason || null },
      user_id: user.id,
    })

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'UPDATE_BOOKING_STATUS',
      p_entity_type: 'booking',
      p_entity_id: id,
      p_description: summaryText,
    })

    revalidatePath('/dashboard/bookings')
    revalidatePath(`/dashboard/bookings/${id}`)
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update booking status.') }
  }
}

export async function archiveBookingAction(bookingId: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { error } = await supabase
      .from('bookings')
      .update({ is_archived: true, archived_at: new Date().toISOString(), updated_by: user.id })
      .eq('id', bookingId)

    if (error) return { success: false, error: error.message }

    await supabase.from('document_activity_logs').insert({
      document_type: 'booking',
      document_id: bookingId,
      action: 'ARCHIVE_BOOKING',
      change_summary: 'Archived booking',
      user_id: user.id,
    })

    revalidatePath('/dashboard/bookings')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to archive booking.') }
  }
}

export async function checkDriverAvailabilityAction(driverId: string, startAt: string, endAt: string, excludeBookingVehicleId?: string) {
  try {
    const supabase = await createClient()

    const { data: driver, error: dErr } = await supabase
      .from('drivers')
      .select('*')
      .eq('id', driverId)
      .single()

    if (dErr || !driver) {
      return { isAvailable: false, conflictReason: 'Driver record not found.' }
    }

    if (driver.is_archived) {
      return { isAvailable: false, conflictReason: 'Driver profile is archived.' }
    }

    if (driver.status === 'suspended' || driver.status === 'off_duty') {
      return { isAvailable: false, conflictReason: `Driver status is currently ${driver.status}.` }
    }

    if (driver.license_expiry && new Date(driver.license_expiry) < new Date()) {
      return { isAvailable: false, conflictReason: `Driving license expired on ${driver.license_expiry}.` }
    }

    const { data: overlappingBvs } = await supabase
      .from('booking_vehicles')
      .select('id, booking:bookings(id, booking_number, status, rental_start_at, rental_end_at)')
      .eq('driver_id', driverId)

    if (overlappingBvs && overlappingBvs.length > 0) {
      for (const item of overlappingBvs) {
        if (excludeBookingVehicleId && item.id === excludeBookingVehicleId) continue
        const rawBooking = Array.isArray(item.booking) ? item.booking[0] : item.booking
        const b = rawBooking as {
          booking_number?: string | null
          status?: string | null
          rental_start_at: string
          rental_end_at: string
        } | null
        if (b && b.status !== 'cancelled') {
          const bStart = new Date(b.rental_start_at).getTime()
          const bEnd = new Date(b.rental_end_at).getTime()
          const tStart = new Date(startAt).getTime()
          const tEnd = new Date(endAt).getTime()

          if (tStart < bEnd && tEnd > bStart) {
            return {
              isAvailable: false,
              conflictReason: `Driver is already assigned to Booking ${b.booking_number} (${new Date(b.rental_start_at).toLocaleDateString()} to ${new Date(b.rental_end_at).toLocaleDateString()}).`,
            }
          }
        }
      }
    }

    return { isAvailable: true, conflictReason: 'Available' }
  } catch (err: unknown) {
    return { isAvailable: false, conflictReason: getErrorMessage(err, 'Driver availability check failed.') }
  }
}

export async function assignBookingVehicleDriver(bookingVehicleId: string, bookingId: string, driverId: string | null) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const { data: booking, error: bErr } = await supabase
      .from('bookings')
      .select('id, booking_number, rental_start_at, rental_end_at')
      .eq('id', bookingId)
      .single()

    if (bErr || !booking) return { success: false, error: 'Booking not found.' }

    const { data: bv, error: bvErr } = await supabase
      .from('booking_vehicles')
      .select('id, vehicle:vehicles(vehicle_name, registration_number)')
      .eq('id', bookingVehicleId)
      .single()

    if (bvErr || !bv) return { success: false, error: 'Booking vehicle allocation record not found.' }

    if (driverId) {
      const avail = await checkDriverAvailabilityAction(driverId, booking.rental_start_at, booking.rental_end_at, bookingVehicleId)
      if (!avail.isAvailable) {
        return { success: false, error: avail.conflictReason }
      }
    }

    const { error: updateErr } = await supabase
      .from('booking_vehicles')
      .update({ driver_id: driverId, updated_at: new Date().toISOString() })
      .eq('id', bookingVehicleId)

    if (updateErr) return { success: false, error: updateErr.message }

    let driverName = 'None'
    if (driverId) {
      const { data: drv } = await supabase.from('drivers').select('full_name, driver_code').eq('id', driverId).single()
      if (drv) driverName = `${drv.full_name} (${drv.driver_code})`
    }

    const vehRelation = Array.isArray(bv.vehicle) ? bv.vehicle[0] : bv.vehicle
    const vehName = (vehRelation as { vehicle_name?: string | null } | null)?.vehicle_name || 'Vehicle'
    await supabase.from('document_activity_logs').insert({
      document_type: 'booking',
      document_id: bookingId,
      action: driverId ? 'ASSIGN_DRIVER' : 'REMOVE_DRIVER',
      change_summary: driverId ? `Assigned driver ${driverName} to ${vehName}` : `Removed assigned driver from ${vehName}`,
      metadata: { booking_vehicle_id: bookingVehicleId, driver_id: driverId },
      user_id: user.id,
    })

    await supabase.rpc('log_audit_action_internal', {
      p_action: driverId ? 'ASSIGN_DRIVER' : 'REMOVE_DRIVER',
      p_entity_type: 'booking',
      p_entity_id: bookingId,
      p_description: `Driver ${driverName} assigned to vehicle in booking ${booking.booking_number}`,
    })

    revalidatePath(`/dashboard/bookings/${bookingId}`)
    revalidatePath('/dashboard/bookings')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update driver assignment.') }
  }
}
