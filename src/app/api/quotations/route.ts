import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  changeQuotationStatus,
  convertQuotationToBooking,
  createQuotation,
  updateQuotation,
} from '@/app/(dashboard)/dashboard/quotations/quotation-actions'

const QUOTATION_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: QUOTATION_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    if (body.action === 'convert' && typeof body.quotationId === 'string') {
      const res = await convertQuotationToBooking(body.quotationId)
      if (!res.success) {
        return jsonErr(res.error || 'Booking conversion failed.', 400)
      }
      return jsonOk({ bookingId: res.bookingId, bookingNumber: res.bookingNumber, data: res })
    }

    const res = await createQuotation(body as Parameters<typeof createQuotation>[0])
    if (!res.success) {
      return jsonErr(res.error || 'Failed to create quotation.', 400)
    }

    return jsonOk({ quotationId: res.quotationId, data: res }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating quotation.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: QUOTATION_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) {
      return jsonErr('Quotation ID is required.', 400)
    }

    if (action === 'convert') {
      const res = await convertQuotationToBooking(id)
      if (!res.success) return jsonErr(res.error || 'Booking conversion failed.', 400)
      return jsonOk({ bookingId: res.bookingId, bookingNumber: res.bookingNumber, data: res })
    }

    if (action === 'status') {
      const res = await changeQuotationStatus(id, String(body.status || 'sent'))
      if (!res.success) return jsonErr(res.error || 'Failed to update quotation status.', 400)
      return jsonOk({ id, status: body.status })
    }

    const res = await updateQuotation(id, body as Parameters<typeof updateQuotation>[1])
    if (!res.success) {
      return jsonErr(res.error || 'Failed to update quotation.', 400)
    }

    return jsonOk({ id })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating quotation.', 500)
  }
}
