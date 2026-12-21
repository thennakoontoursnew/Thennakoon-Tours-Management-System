import { createClient } from '@/lib/supabase/server'
import {
  getAgreementsKPIs,
  getUserAgreements,
  getOwnerAgreements,
} from '@/lib/agreements/agreement-service'
import { getServerDivisionContext, runDivisionScopedQuery } from '@/lib/divisions/division-server'
import { AgreementsClient, type UserAgreementListItem } from './agreements-client'

export const metadata = {
  title: 'Agreements Center — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{
    tab?: string
    new_owner?: string
    vehicle_id?: string
    owner_id?: string
  }>
}

export default async function AgreementsPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()
  const divCtx = await getServerDivisionContext(supabase, { allowOverall: false })
  const activeDivision = divCtx.concreteDivision

  const [kpis, userAgreements, ownerAgreements, ownersRes, vehiclesRes, bookingsRes, staffRes, authRes, csRes] = await Promise.all([
    getAgreementsKPIs(supabase, activeDivision),
    getUserAgreements(supabase, activeDivision),
    getOwnerAgreements(supabase),
    supabase.from('vehicle_owners').select('*').order('full_name', { ascending: true }),
    supabase.from('vehicles').select('*').eq('is_archived', false),
    runDivisionScopedQuery(async (withDivision) => {
      let bq = supabase
        .from('bookings')
        .select('id, booking_number, business_division, rental_start_at, rental_end_at, customer:customers(id, full_name, mobile)')
        .order('created_at', { ascending: false })
        .limit(50)
      if (withDivision) {
        bq = bq.eq('business_division', activeDivision)
      }
      return bq
    }),
    supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('is_active', true)
      .order('full_name', { ascending: true }),
    supabase.auth.getUser(),
    supabase.from('company_settings').select('address').limit(1).maybeSingle(),
  ])

  const loggedInUserId = authRes.data?.user?.id || null
  const staffProfiles = staffRes.data || []
  if (loggedInUserId && !staffProfiles.some((p: any) => p.id === loggedInUserId)) {
    const { data: ownProf } = await supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('id', loggedInUserId)
      .maybeSingle()
    if (ownProf) staffProfiles.unshift(ownProf)
  }

  const vehiclesList = vehiclesRes.data || []
  const preselectedVehicleId = params.vehicle_id || undefined
  const matchedVehicle = preselectedVehicleId ? vehiclesList.find((v: any) => v.id === preselectedVehicleId) : null
  const preselectedOwnerId = params.owner_id || matchedVehicle?.vehicle_owner_id || undefined

  return (
    <div className="px-4 py-6 md:px-8">
      <AgreementsClient
        kpis={kpis}
        userAgreements={userAgreements as unknown as UserAgreementListItem[]}
        ownerAgreements={ownerAgreements}
        owners={ownersRes.data || []}
        vehicles={vehiclesList}
        bookings={bookingsRes.data || []}
        staffProfiles={staffProfiles}
        currentUserId={loggedInUserId}
        companyAddress={csRes.data?.address || null}
        initialTab={params.tab === 'owner' ? 'owner' : 'user'}
        initialOpenOwnerModal={params.new_owner === '1'}
        initialOwnerId={preselectedOwnerId}
        initialVehicleId={preselectedVehicleId}
        activeDivision={activeDivision}
      />
    </div>
  )
}
