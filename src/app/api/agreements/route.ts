import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  createAgreementFromBooking,
  createOwnerAgreementAction,
  updateOwnerAgreementStatusAction,
} from '@/app/(dashboard)/dashboard/agreements/agreement-actions'
import {
  createOrUpdateUserAgreementDraft,
  generateAndLockUserAgreement,
} from '@/app/(dashboard)/dashboard/agreements/user-agreement-actions'
import { createAgreementExtensionAction } from '@/app/(dashboard)/dashboard/agreements/extension-actions'
import type { UserAgreementFormData } from '@/lib/agreements/user-agreement-service'

const AGREEMENT_ROLES = ['owner', 'admin', 'manager', 'booking_staff', 'operations_staff', 'finance_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: AGREEMENT_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'from_booking'

    if (action === 'from_booking') {
      const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : ''
      if (!bookingId) return jsonErr('bookingId is required.', 400)
      const res = await createAgreementFromBooking(bookingId)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to create agreement from booking.', 400)
      }
      return jsonOk({
        agreementId: res.agreementId,
        agreementNumber: res.agreementNumber,
        existing: Boolean(res.existing),
        data: res,
      })
    }

    if (action === 'draft') {
      const formData = (body.formData || body) as UserAgreementFormData
      const res = await createOrUpdateUserAgreementDraft(formData)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to save agreement draft.', 400)
      }
      return jsonOk({ agreement: res.agreement, data: res.agreement })
    }

    if (action === 'create_or_lock') {
      const formData = (body.formData || body) as UserAgreementFormData
      const res = await generateAndLockUserAgreement(formData)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to generate and lock agreement.', 400)
      }
      return jsonOk({ agreement: res.agreement, data: res.agreement }, 201)
    }

    if (action === 'owner_agreement') {
      const res = await createOwnerAgreementAction(body as Parameters<typeof createOwnerAgreementAction>[0])
      if (!res.success || ('error' in res && res.error)) {
        return jsonErr(String(('error' in res && res.error) || 'Failed to create Owner Agreement.'), 400)
      }
      return jsonOk({ ...res, data: res.agreement }, 201)
    }

    if (action === 'extension') {
      const res = await createAgreementExtensionAction(body as Parameters<typeof createAgreementExtensionAction>[0])
      if (!res.success) {
        return jsonErr(res.error || 'Failed to create extension letter.', 400)
      }
      return jsonOk({ extension: res.extension, data: res.extension }, 201)
    }

    return jsonErr(`Unsupported agreement action "${action}".`, 400)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error handling agreement.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: AGREEMENT_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    const status = typeof body.status === 'string' ? body.status.trim() : ''

    if (!id || !status) {
      return jsonErr('Agreement ID and status are required.', 400)
    }

    const res = await updateOwnerAgreementStatusAction(id, status)
    if (!res.success) {
      return jsonErr(res.error || 'Failed to update owner agreement status.', 400)
    }
    return jsonOk({ id, status })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected agreement status update error.', 500)
  }
}
