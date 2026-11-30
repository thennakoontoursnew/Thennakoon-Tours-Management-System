import { createClient } from '@/lib/supabase/server'
import { getDriverPortalData } from '@/lib/portals/portal-service'
import { DriverPortalClient } from './driver-portal-client'

export const metadata = {
  title: 'Driver Portal — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{ driverId?: string }>
}

export default async function DriverPortalPage({ searchParams }: PageProps) {
  const { driverId } = await searchParams
  const supabase = await createClient()

  let effectiveDriverId = driverId || undefined
  if (!effectiveDriverId) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.email) {
      const { data: matchedDriver } = await supabase
        .from('drivers')
        .select('id')
        .ilike('email', user.email)
        .eq('is_archived', false)
        .maybeSingle()
      if (matchedDriver?.id) {
        effectiveDriverId = matchedDriver.id
      }
    }
  }

  const portalData = await getDriverPortalData(supabase, effectiveDriverId)

  return (
    <div className="px-4 py-6 md:px-8">
      <DriverPortalClient
        key={effectiveDriverId || 'all'}
        portalData={portalData}
        selectedDriverId={effectiveDriverId || ''}
      />
    </div>
  )
}
