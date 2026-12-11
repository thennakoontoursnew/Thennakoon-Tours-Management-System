import { NextResponse } from 'next/server'
import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { archiveDriver, createDriver, updateDriver } from '@/app/(dashboard)/dashboard/drivers/driver-actions'
import { addDriverIncidentAction, addDriverLeaveAction } from '@/app/(dashboard)/dashboard/drivers/[id]/driver-actions'

const DRIVER_ROLES = ['owner', 'admin', 'manager', 'operations_staff', 'booking_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: DRIVER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const res = await createDriver(parsedBody.body as Parameters<typeof createDriver>[0])
    if (!res.success) {
      return jsonErr(res.error || 'Failed to create driver record.', 400)
    }

    return jsonOk({ driverId: res.driverId, data: res }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating driver.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: DRIVER_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) {
      return jsonErr('Driver ID is required.', 400)
    }

    if (action === 'archive') {
      const res = await archiveDriver(id)
      if (!res.success) return jsonErr(res.error || 'Failed to archive driver.', 400)
      return jsonOk({ id })
    }

    if (action === 'leave') {
      const res = await addDriverLeaveAction(id, {
        start_at: String(body.start_at || ''),
        end_at: String(body.end_at || ''),
        unavailability_type: String(body.unavailability_type || 'annual_leave'),
        reason: typeof body.reason === 'string' ? body.reason : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
      })
      if (!res.success) return jsonErr(res.error || 'Failed to record driver leave.', 400)
      return jsonOk({ id })
    }

    if (action === 'incident') {
      const res = await addDriverIncidentAction(id, {
        booking_id: typeof body.booking_id === 'string' ? body.booking_id : null,
        incident_date: typeof body.incident_date === 'string' ? body.incident_date : undefined,
        incident_type: String(body.incident_type || 'other'),
        severity: typeof body.severity === 'string' ? body.severity : 'minor',
        description: String(body.description || ''),
        action_taken: typeof body.action_taken === 'string' ? body.action_taken : undefined,
      })
      if (!res.success) return jsonErr(res.error || 'Failed to record driver incident.', 400)
      return jsonOk({ id })
    }

    const res = await updateDriver(id, body as Parameters<typeof updateDriver>[1])
    if (!res.success) {
      return NextResponse.json(
        {
          success: false,
          error: res.error || 'Failed to update driver.',
          requiresReason: Boolean(res.requiresReason),
          modifiedFields: res.modifiedFields || [],
          modifiedFieldLabels: res.modifiedFieldLabels || [],
        },
        { status: 400 }
      )
    }

    return jsonOk({
      id,
      pendingApproval: Boolean(res.pendingApproval),
      approvalRequestId: res.approvalRequestId || null,
      appliedEmptyFields: res.appliedEmptyFields || [],
      modifiedFields: res.modifiedFields || [],
      staffEditCount: res.staffEditCount,
      message: res.message,
    })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating driver.', 500)
  }
}
