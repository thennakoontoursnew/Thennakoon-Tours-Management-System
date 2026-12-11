import { createClient } from '@/lib/supabase/server'
import { VehicleOwnersClient } from './vehicle-owners-client'
import { reconcileMissingVehicleOwnersAction } from '../../maintenance/maintenance-actions'

export const metadata = {
  title: 'Vehicle Owners — Thennakoon Tours',
}

export default async function VehicleOwnersPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Auto-reconciliation of unlinked legacy vehicle owners
  try {
    await reconcileMissingVehicleOwnersAction()
  } catch {
    // Non-fatal startup reconciliation
  }

  // Fetch all vehicle owners and caller role
  const [{ data: ownersRaw }, profileRes] = await Promise.all([
    supabase
      .from('vehicle_owners')
      .select('*')
      .order('is_active', { ascending: false })
      .order('full_name', { ascending: true }),
    user
      ? supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const owners = ownersRaw || []

  // Count vehicles & fetch owner documents safely
  const ownerIds = owners.map((o) => o.id)
  const vehicleCountMap: Record<string, number> = {}
  const ownerDocsMap: Record<string, Record<string, unknown>[]> = {}

  if (ownerIds.length > 0) {
    const [vehiclesRes, docsRes] = await Promise.all([
      supabase
        .from('vehicles')
        .select('vehicle_owner_id')
        .in('vehicle_owner_id', ownerIds)
        .eq('is_archived', false),
      supabase
        .from('owner_documents')
        .select('*')
        .in('vehicle_owner_id', ownerIds)
        .order('created_at', { ascending: false }),
    ])

    ;(vehiclesRes.data || []).forEach((v) => {
      if (v.vehicle_owner_id) {
        vehicleCountMap[v.vehicle_owner_id] = (vehicleCountMap[v.vehicle_owner_id] || 0) + 1
      }
    })

    ;(docsRes.data || []).forEach((doc) => {
      const ownerId = doc?.vehicle_owner_id as string | undefined
      if (ownerId) {
        if (!ownerDocsMap[ownerId]) ownerDocsMap[ownerId] = []
        ownerDocsMap[ownerId].push(doc)
      }
    })
  }

  const enrichedOwners = owners.map((o) => ({
    ...o,
    vehicle_count: vehicleCountMap[o.id] || 0,
    documents: ownerDocsMap[o.id] || [],
  }))

  return (
    <div className="px-4 py-6 md:px-8">
      <VehicleOwnersClient owners={enrichedOwners} userRole={profileRes.data?.role || 'viewer'} />
    </div>
  )
}
