import { createClient } from '@/lib/supabase/server'
import { notFound, redirect } from 'next/navigation'
import { getInitialUserAgreementFormData } from '@/lib/agreements/user-agreement-service'
import { UserAgreementWizard } from '@/components/agreements/user-agreement-wizard'
import { fetchBlockingIntervalsFromDb } from '@/lib/fleet/vehicle-availability-server'
import { getServerDivisionContext, isRecordDivisionAllowed } from '@/lib/divisions/division-server'

export const metadata = {
  title: 'Generate User Agreement — Thennakoon Tours',
}

export default async function NewUserAgreementPage({
  searchParams,
}: {
  searchParams: Promise<{ booking_id?: string }>
}) {
  const { booking_id } = await searchParams
  if (!booking_id) {
    redirect('/dashboard/bookings')
  }

  const supabase = await createClient()

  let initialData
  try {
    initialData = await getInitialUserAgreementFormData(supabase, booking_id)
  } catch (err) {
    notFound()
  }

  const divCtx = await getServerDivisionContext(supabase, { allowOverall: false })
  const bookingDiv = (initialData as { business_division?: string | null })?.business_division
  if (bookingDiv && !isRecordDivisionAllowed(divCtx.divisionAccess, bookingDiv)) {
    redirect('/unauthorized')
  }

  const [{ data: customers }, { data: vehicles }, blockingIntervals, { data: companySettings }] = await Promise.all([
    supabase
      .from('customers')
      .select(
        'id, customer_code, full_name, company_name, nic, passport_number, mobile, email, address_line_1, address, driving_license_number, signature_url, whatsapp'
      )
      .or('is_archived.is.null,is_archived.eq.false')
      .order('full_name'),
    supabase
      .from('vehicles')
      .select(
        'id, vehicle_code, vehicle_name, brand, model, registration_number, status, colour, fuel_type, transmission, current_mileage, daily_rate, monthly_rate, refundable_deposit, monthly_km_quota, allowed_km_per_day, extra_km_charge'
      )
      .or('is_archived.is.null,is_archived.eq.false')
      .order('vehicle_name'),
    fetchBlockingIntervalsFromDb(supabase, { excludeBookingId: booking_id }),
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
  ])

  return (
    <div className="px-4 py-6 md:px-8">
      <UserAgreementWizard
        initialData={initialData}
        customers={customers || []}
        vehicles={vehicles || []}
        initialBlockingIntervals={blockingIntervals}
        companySettings={companySettings || undefined}
      />
    </div>
  )
}
