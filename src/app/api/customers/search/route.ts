import { NextRequest } from 'next/server'
import { jsonErr, jsonOk, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { searchCustomersInDb } from '@/lib/crm/customer-search'

const CUSTOMER_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
]

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: CUSTOMER_ROLES })
    if (!auth.ok) return auth.response

    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q') || ''
    const rawLimit = Number(searchParams.get('limit') || 25)
    const limit = Number.isFinite(rawLimit) ? rawLimit : 25

    const customers = await searchCustomersInDb(auth.supabase, q, limit)
    return jsonOk({ customers, total: customers.length })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Failed to search customers.',
      500
    )
  }
}
