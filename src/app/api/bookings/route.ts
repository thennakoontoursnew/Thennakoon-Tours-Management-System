import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  archiveBookingAction,
  assignBookingVehicleDriver,
  checkAvailabilityAction,
  createBooking,
  updateBookingStatus,
} from '@/app/(dashboard)/dashboard/bookings/booking-actions'
import {
  addBookingExtraChargeAction,
  executeBookingTransitionAction,
} from '@/app/(dashboard)/dashboard/bookings/[id]/booking-actions'
import type { BookingStatus } from '@/lib/bookings/booking-workflow'

const BOOKING_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: BOOKING_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body

    if (body.action === 'check_availability') {
      const res = await checkAvailabilityAction(
        String(body.vehicleId || ''),
        String(body.startAt || ''),
        String(body.endAt || ''),
        typeof body.excludeBookingId === 'string' ? body.excludeBookingId : undefined
      )
      return jsonOk(res)
    }

    const res = await createBooking(body as Parameters<typeof createBooking>[0])
    if (!res.success) {
      return jsonErr(res.error || 'Failed to create booking.', 400)
    }

    return jsonOk(
      {
        bookingId: res.bookingId,
        bookingNumber: 'bookingNumber' in res ? res.bookingNumber : undefined,
        data: res,
      },
      201
    )
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating booking.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: BOOKING_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'status'
    const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : ''

    if (!bookingId) {
      return jsonErr('bookingId is required.', 400)
    }

    if (action === 'transition') {
      const res = await executeBookingTransitionAction(
        bookingId,
        String(body.targetStatus || '') as BookingStatus,
        body.payload && typeof body.payload === 'object'
          ? (body.payload as Record<string, unknown>)
          : undefined
      )
      if (!res.success) {
        return jsonErr(res.message || 'Booking workflow transition failed.', 400)
      }
      return jsonOk({ ...res })
    }

    if (action === 'extra_charge') {
      const chargeData = (body.chargeData || body) as Parameters<typeof addBookingExtraChargeAction>[1]
      const res = await addBookingExtraChargeAction(bookingId, chargeData)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to add extra charge.', 400)
      }
      return jsonOk({ bookingId })
    }

    if (action === 'archive') {
      const res = await archiveBookingAction(bookingId)
      if (!res.success) return jsonErr(res.error || 'Failed to archive booking.', 400)
      return jsonOk({ bookingId })
    }

    if (action === 'assign_driver') {
      const res = await assignBookingVehicleDriver(
        String(body.bookingVehicleId || ''),
        bookingId,
        typeof body.driverId === 'string' && body.driverId ? body.driverId : null
      )
      if (!res.success) return jsonErr(res.error || 'Failed to assign driver.', 400)
      return jsonOk({ bookingId })
    }

    const res = await updateBookingStatus(
      bookingId,
      String(body.newStatus || ''),
      typeof body.reason === 'string' ? body.reason : undefined
    )
    if (!res.success) return jsonErr(res.error || 'Failed to update booking status.', 400)
    return jsonOk({ bookingId })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating booking.', 500)
  }
}
