import { createClient } from '@/lib/supabase/server'
import { getOwnerPortalData } from '@/lib/portals/portal-service'
import { OwnerPortalClient } from './owner-portal-client'

export const metadata = {
  title: 'Owner Portal — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{ ownerId?: string }>
}

export default async function OwnerPortalPage({ searchParams }: PageProps) {
  const { ownerId } = await searchParams
  const supabase = await createClient()

  let effectiveOwnerId = ownerId || undefined
  if (!effectiveOwnerId) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.email) {
      const { data: matchedOwner } = await supabase
        .from('vehicle_owners')
        .select('id')
        .ilike('email', user.email)
        .eq('is_active', true)
        .maybeSingle()
      if (matchedOwner?.id) {
        effectiveOwnerId = matchedOwner.id
      }
    }
  }

  const portalData = await getOwnerPortalData(supabase, effectiveOwnerId)

  return (
    <div className="px-4 py-6 md:px-8">
      <OwnerPortalClient
        key={effectiveOwnerId || 'all'}
        portalData={portalData}
        selectedOwnerId={effectiveOwnerId || ''}
      />
    </div>
  )
}
