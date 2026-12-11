import { NextResponse } from 'next/server'
import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  archiveVehicle,
  createVehicleWithOptionalOwner,
  updateVehicleWithOptionalOwner,
  type OwnershipMode,
} from '@/app/(dashboard)/dashboard/vehicles/vehicle-actions'
import { logOdometerAction } from '@/app/(dashboard)/dashboard/vehicles/[id]/fleet-actions'

const VEHICLE_ROLES = ['owner', 'admin', 'manager', 'operations_staff', 'booking_staff']

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: VEHICLE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const input =
      body.vehicle && typeof body.vehicle === 'object'
        ? body
        : {
            vehicle: body,
            ownershipMode: (body.vehicle_owner_id ? 'existing' : 'company') as OwnershipMode,
            existingOwnerId: (body.vehicle_owner_id as string | null) || null,
          }

    const res = await createVehicleWithOptionalOwner(
      input as unknown as Parameters<typeof createVehicleWithOptionalOwner>[0]
    )
    if (!res.success) {
      return jsonErr(res.error || 'Failed to create vehicle.', 400)
    }

    return jsonOk({ vehicleId: res.vehicleId, ownerId: res.ownerId, data: res }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error creating vehicle.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: VEHICLE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'update'
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    if (!id) {
      return jsonErr('Vehicle ID is required.', 400)
    }

    if (action === 'archive') {
      const res = await archiveVehicle(id)
      if (!res.success) return jsonErr(res.error || 'Failed to archive vehicle.', 400)
      return jsonOk({ id })
    }

    if (action === 'odometer') {
      const res = await logOdometerAction(
        id,
        Number(body.newOdometer),
        String(body.sourceType || 'manual'),
        typeof body.notes === 'string' ? body.notes : undefined,
        Boolean(body.isOwnerOverride)
      )
      if (!res.success) return jsonErr(res.error || 'Failed to log odometer reading.', 400)
      return jsonOk({ id })
    }

    const input =
      body.vehicle && typeof body.vehicle === 'object'
        ? body
        : {
            vehicle: body,
            ownershipMode: (body.vehicle_owner_id ? 'existing' : 'company') as OwnershipMode,
            existingOwnerId: (body.vehicle_owner_id as string | null) || null,
            changeReason: (body.changeReason as string | null) ?? (body.change_reason as string | null) ?? null,
          }

    const res = await updateVehicleWithOptionalOwner(
      id,
      input as unknown as Parameters<typeof updateVehicleWithOptionalOwner>[1]
    )
    if (!res.success) {
      return NextResponse.json(
        {
          success: false,
          error: res.error || 'Failed to update vehicle.',
          requiresReason: Boolean(res.requiresReason),
          modifiedFields: res.modifiedFields || [],
          modifiedFieldLabels: res.modifiedFieldLabels || [],
        },
        { status: 400 }
      )
    }

    return jsonOk({
      id,
      ownerId: res.ownerId,
      pendingApproval: Boolean(res.pendingApproval),
      approvalRequestId: res.approvalRequestId || null,
      appliedEmptyFields: res.appliedEmptyFields || [],
      modifiedFields: res.modifiedFields || [],
      staffEditCount: res.staffEditCount,
      message: res.message,
    })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating vehicle.', 500)
  }
}
