import { createClient } from '@/lib/supabase/server'
import { CreateInvoiceForm } from './create-invoice-form'
import { buildFallbackNumberPreviews, previewNextDivisionNumber } from '@/lib/utils/document-numbering'
import { getServerDivisionContext, runDivisionScopedQuery } from '@/lib/divisions/division-server'

interface PageProps {
  searchParams: Promise<{
    booking_id?: string
    quotation_id?: string
    division?: string
  }>
}

export default async function NewInvoicePage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()

  // Get current user profile & division access
  const { data: { user } } = await supabase.auth.getUser()
  const divCtx = await getServerDivisionContext(supabase, { userId: user?.id, allowOverall: false })
  const activeDivision =
    params.division === 'hiring' || params.division === 'rent_a_car'
      ? params.division
      : divCtx.concreteDivision
  let currentUserProfile = {
    id: user?.id || '',
    full_name: 'Staff Member',
    role: 'finance_staff',
  }

  if (user?.id) {
    const { data: prof } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', user.id)
      .maybeSingle()

    if (prof) {
      currentUserProfile = {
        id: prof.id,
        full_name: prof.full_name || 'Staff Member',
        role: prof.role || 'finance_staff',
      }
    }
  }

  // Fetch Customers (All active CRM customers)
  let customers: any[] = []
  try {
    const { data: rawCustomers, error: custErr } = await supabase
      .from('customers')
      .select('*')
      .order('created_at', { ascending: false })

    if (custErr) {
      console.error('[DEBUG CUSTOMERS FETCH ERROR]:', custErr)
    } else if (rawCustomers) {
      customers = rawCustomers.filter((c: any) => !c.is_archived)
    }
  } catch (err) {
    console.error('[DEBUG CUSTOMERS FETCH CATCH]:', err)
  }

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEBUG CUSTOMERS FETCH]: ${customers?.length || 0} active customers loaded`)
  }

  // Fetch Active Bookings
  const { data: rawBookings } = await runDivisionScopedQuery(async (withDiv) => {
    let q = supabase
      .from('bookings')
      .select('*, customer:customers(id, full_name, mobile, whatsapp), booking_vehicles(*, vehicle:vehicles(vehicle_name, brand, model, registration_number))')
      .order('created_at', { ascending: false })
      .limit(100)
    if (withDiv && divCtx.divisionAccess !== 'both') {
      q = q.eq('business_division', divCtx.concreteDivision)
    }
    return q
  })

  let bookings = rawBookings || []
  if (params.booking_id && !bookings.some((b: any) => b.id === params.booking_id)) {
    const { data: specificBooking } = await supabase
      .from('bookings')
      .select('*, customer:customers(id, full_name, mobile, whatsapp), booking_vehicles(*, vehicle:vehicles(vehicle_name, brand, model, registration_number))')
      .eq('id', params.booking_id)
      .maybeSingle()
    if (specificBooking) {
      bookings = [specificBooking, ...bookings]
    }
  }

  // Fetch Vehicles (All active registered fleet vehicles)
  let vehicles: any[] = []
  try {
    const { data: rawVehicles, error: vehicleErr } = await supabase
      .from('vehicles')
      .select('*')
      .order('created_at', { ascending: false })

    if (vehicleErr) {
      console.error('[DEBUG VEHICLES FETCH ERROR]:', vehicleErr)
    } else if (rawVehicles) {
      vehicles = rawVehicles.filter((v: any) => !v.is_archived)
    }
  } catch (err) {
    console.error('[DEBUG VEHICLES FETCH CATCH]:', err)
  }

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEBUG VEHICLES FETCH]: ${vehicles?.length || 0} active fleet vehicles loaded`)
  }

  // Fetch Recent Quotations
  const { data: rawQuotations } = await runDivisionScopedQuery(async (withDiv) => {
    let q = supabase
      .from('quotations')
      .select('id, quotation_number, business_division, customer_id, rental_start_date, rental_end_date, pickup_location, dropoff_location, destination, discount_amount, refundable_deposit, currency, exchange_rate, items:quotation_items(*)')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(50)
    if (withDiv && divCtx.divisionAccess !== 'both') {
      q = q.eq('business_division', divCtx.concreteDivision)
    }
    return q
  })

  let quotations = rawQuotations || []
  if (params.quotation_id && !quotations.some((q: any) => q.id === params.quotation_id)) {
    const { data: specificQuotation } = await supabase
      .from('quotations')
      .select('id, quotation_number, business_division, customer_id, rental_start_date, rental_end_date, pickup_location, dropoff_location, destination, discount_amount, refundable_deposit, currency, exchange_rate, items:quotation_items(*)')
      .eq('id', params.quotation_id)
      .maybeSingle()
    if (specificQuotation) {
      quotations = [specificQuotation, ...quotations]
    }
  }

  // Non-consuming preview of the next invoice number (allocated atomically inside INSERT)
  const resolvedPreselectDiv =
    ((bookings.find((b: any) => b.id === params.booking_id) as { business_division?: string } | undefined)
      ?.business_division ||
      (quotations.find((q: any) => q.id === params.quotation_id) as { business_division?: string } | undefined)
        ?.business_division ||
      activeDivision) === 'hiring'
      ? 'hiring'
      : 'rent_a_car'

  const defaultInvoiceNo = await previewNextDivisionNumber(
    supabase,
    'invoice',
    resolvedPreselectDiv,
    resolvedPreselectDiv === 'hiring'
      ? buildFallbackNumberPreviews().hiringInvoiceNumber
      : buildFallbackNumberPreviews().invoiceNumber
  )

  // Fetch Company Settings
  const { data: companySettings } = await supabase
    .from('company_settings')
    .select('*')
    .limit(1)
    .maybeSingle()

  return (
    <CreateInvoiceForm
      customers={customers || []}
      bookings={bookings || []}
      vehicles={vehicles || []}
      quotations={quotations || []}
      defaultInvoiceNumber={defaultInvoiceNo}
      currentUser={currentUserProfile}
      companySettings={companySettings || undefined}
      initialBookingId={params.booking_id}
      initialQuotationId={params.quotation_id}
      initialDivision={resolvedPreselectDiv}
      divisionAccess={divCtx.divisionAccess}
    />
  )
}
