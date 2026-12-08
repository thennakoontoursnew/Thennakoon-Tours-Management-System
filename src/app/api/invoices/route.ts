import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  cancelOrVoidInvoiceAction,
  createInvoice,
  createInvoiceFromBooking,
  duplicateInvoiceAction,
  issueInvoice,
  updateInvoiceAction,
} from '@/app/(dashboard)/dashboard/invoices/invoice-actions'

const INVOICE_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: INVOICE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'create'

    if (action === 'from_booking') {
      const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : ''
      const customInvoiceNumber =
        typeof body.customInvoiceNumber === 'string' && body.customInvoiceNumber.trim()
          ? body.customInvoiceNumber.trim()
          : undefined
      if (!bookingId) return jsonErr('bookingId is required.', 400)
      const res = await createInvoiceFromBooking(bookingId, customInvoiceNumber)
      if (!res.success) {
        return jsonErr(
          'error' in res && typeof res.error === 'string'
            ? res.error
            : 'Failed to generate invoice from booking.',
          400
        )
      }
      return jsonOk({ ...res })
    }

    if (action === 'duplicate') {
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      if (!id) return jsonErr('Invoice ID is required.', 400)
      const res = await duplicateInvoiceAction(id)
      if (!res.success) return jsonErr(res.error || 'Failed to duplicate invoice.', 400)
      return jsonOk({ ...res })
    }

    const res = await createInvoice(body as Parameters<typeof createInvoice>[0])
    if (!res.success) return jsonErr(res.error || 'Failed to create invoice.', 400)
    return jsonOk({ ...res }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected invoice server error.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: INVOICE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) return jsonErr('Invoice ID is required.', 400)

    if (action === 'issue') {
      const res = await issueInvoice(id)
      if (!res.success) return jsonErr(res.error || 'Failed to issue invoice.', 400)
      return jsonOk({ id })
    }

    if (action === 'cancel_or_void') {
      const res = await cancelOrVoidInvoiceAction(id, String(body.reason || ''))
      if (!res.success) return jsonErr(res.error || 'Failed to cancel/void invoice.', 400)
      return jsonOk({ id })
    }

    const res = await updateInvoiceAction(id, body as Parameters<typeof updateInvoiceAction>[1])
    if (!res.success) return jsonErr(res.error || 'Failed to update invoice.', 400)
    return jsonOk({ ...res, id, invoiceId: 'invoiceId' in res ? res.invoiceId : id })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected invoice update error.', 500)
  }
}
