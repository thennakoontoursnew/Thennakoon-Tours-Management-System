import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { recordPaymentAction } from '@/app/(dashboard)/dashboard/payments/payment-actions'
import { recordInvoicePaymentAction } from '@/app/(dashboard)/dashboard/invoices/finance-actions'

const PAYMENT_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: PAYMENT_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'create'

    if (action === 'invoice_payment') {
      const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : ''
      if (!invoiceId) {
        return jsonErr('Invoice ID is required.', 400)
      }

      const res = await recordInvoicePaymentAction(
        invoiceId,
        Number(body.amount || 0),
        String(body.payment_method || body.paymentMethod || 'bank_transfer'),
        typeof body.reference_number === 'string'
          ? body.reference_number
          : typeof body.referenceNumber === 'string'
          ? body.referenceNumber
          : undefined,
        typeof body.notes === 'string' ? body.notes : undefined
      )

      if (!res.success) {
        return jsonErr(res.error || 'Failed to record invoice payment.', 400)
      }

      return jsonOk(
        {
          paymentId: res.payment_id,
          paymentNumber: res.payment_number,
          receiptId: res.receipt_id,
          receiptNumber: res.receipt_number,
          payment_id: res.payment_id,
          payment_number: res.payment_number,
          receipt_id: res.receipt_id,
          receipt_number: res.receipt_number,
        },
        201
      )
    }

    const res = await recordPaymentAction(body as Parameters<typeof recordPaymentAction>[0])
    if (!res.success) {
      return jsonErr(res.error || 'Failed to record payment.', 400)
    }

    return jsonOk(
      {
        paymentId: res.paymentId,
        paymentNumber: res.paymentNumber,
        receiptId: res.receiptId,
        receiptNumber: res.receiptNumber,
      },
      201
    )
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error recording payment.', 500)
  }
}
