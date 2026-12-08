import { createLeadAction, updateLeadStatusAction, convertLeadToCustomerAction } from '@/app/(dashboard)/dashboard/leads/lead-actions'
import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'

const CRM_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CRM_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const res = await createLeadAction(parsedBody.body)
    if (!res.success) {
      return jsonErr(res.error || 'Failed to create lead record.', 400)
    }

    return jsonOk({ data: res.lead, lead: res.lead }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating lead.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CRM_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'status'
    const leadId = typeof body.leadId === 'string' ? body.leadId : ''

    if (!leadId) {
      return jsonErr('leadId is required.', 400)
    }

    if (action === 'convert') {
      const res = await convertLeadToCustomerAction(leadId)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to convert lead to customer.', 400)
      }
      return jsonOk({ data: { customer_id: res.customer_id }, customer_id: res.customer_id })
    }

    const status = typeof body.status === 'string' ? body.status : ''
    const lostReason = typeof body.lostReason === 'string' ? body.lostReason : undefined
    const lostNotes = typeof body.lostNotes === 'string' ? body.lostNotes : undefined

    const res = await updateLeadStatusAction(leadId, status, lostReason, lostNotes)
    if (!res.success) {
      return jsonErr(res.error || 'Failed to update lead status.', 400)
    }

    return jsonOk({ data: { leadId, status } })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating lead.', 500)
  }
}
