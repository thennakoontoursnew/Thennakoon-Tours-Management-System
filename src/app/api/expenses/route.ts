import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  approveExpenseVoucherAction,
  createExpenseAction,
  recordInvoicePaymentAction,
  updateExpenseAction,
} from '@/app/(dashboard)/dashboard/invoices/finance-actions'

const FINANCE_ROLES = ['owner', 'admin', 'manager', 'finance_staff', 'operations_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: FINANCE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'create_expense'

    if (action === 'record_invoice_payment') {
      const res = await recordInvoicePaymentAction(
        String(body.invoiceId || ''),
        Number(body.amount || 0),
        String(body.paymentMethod || 'cash'),
        typeof body.referenceNumber === 'string' ? body.referenceNumber : undefined,
        typeof body.notes === 'string' ? body.notes : undefined
      )
      if (!res.success) return jsonErr(res.error || 'Failed to record invoice payment.', 400)
      return jsonOk({ ...res }, 201)
    }

    const res = await createExpenseAction(body)
    if (!res.success) return jsonErr(res.error || 'Failed to record expense.', 400)
    return jsonOk({ data: res.data }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected finance error.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: FINANCE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update_expense'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) return jsonErr('Expense ID is required.', 400)

    if (action === 'approve_expense') {
      const res = await approveExpenseVoucherAction(id)
      if (!res.success) return jsonErr(res.error || 'Failed to approve expense voucher.', 400)
      return jsonOk({ authorizer: res.authorizer })
    }

    const res = await updateExpenseAction(id, body)
    if (!res.success) return jsonErr(res.error || 'Failed to update expense.', 400)
    return jsonOk({ data: res.data })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected finance update error.', 500)
  }
}
