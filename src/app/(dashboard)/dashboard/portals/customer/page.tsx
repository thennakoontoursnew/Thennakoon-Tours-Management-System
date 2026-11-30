import { createClient } from '@/lib/supabase/server'
import { getCustomerPortalData } from '@/lib/portals/portal-service'
import { CustomerPortalClient } from './customer-portal-client'

export const metadata = {
  title: 'Customer Portal — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{ customerId?: string }>
}

export default async function CustomerPortalPage({ searchParams }: PageProps) {
  const { customerId } = await searchParams
  const supabase = await createClient()

  // Resolve logged-in user so direct customer logins auto-match if no admin selector param is set
  let effectiveCustomerId = customerId || undefined
  if (!effectiveCustomerId) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.email) {
      const { data: matchedCustomer } = await supabase
        .from('customers')
        .select('id')
        .ilike('email', user.email)
        .eq('is_archived', false)
        .maybeSingle()
      if (matchedCustomer?.id) {
        effectiveCustomerId = matchedCustomer.id
      }
    }
  }

  const portalData = await getCustomerPortalData(supabase, effectiveCustomerId)

  let selfBookingsQuery = supabase
    .from('customer_self_bookings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50)

  if (effectiveCustomerId) {
    selfBookingsQuery = selfBookingsQuery.eq('customer_id', effectiveCustomerId)
  }

  const [selfBookingsRes, categoriesRes, vehiclesRes] = await Promise.all([
    selfBookingsQuery,
    supabase.from('vehicle_categories').select('id, category_name').order('category_name', { ascending: true }),
    supabase
      .from('vehicles')
      .select('id, vehicle_name, registration_number')
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
  ])

  return (
    <div className="px-4 py-6 md:px-8">
      <CustomerPortalClient
        key={effectiveCustomerId || 'all'}
        portalData={portalData}
        selectedCustomerId={effectiveCustomerId || ''}
        selfBookings={selfBookingsRes.data || []}
        categories={categoriesRes.data || []}
        vehicles={vehiclesRes.data || []}
      />
    </div>
  )
}
