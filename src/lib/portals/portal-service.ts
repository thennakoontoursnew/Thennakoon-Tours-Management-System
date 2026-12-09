import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import type { SupabaseClient } from '@supabase/supabase-js'

export async function getCustomerPortalData(supabase: SupabaseClient, customerId?: string) {
  const customersRes = await supabase
    .from('customers')
    .select('id, customer_code, full_name, mobile, whatsapp, email, is_portal_active')
    .eq('is_archived', false)
    .order('full_name', { ascending: true })

  const customersList = customersRes.data || []

  if (!customerId) {
    const [bookingsRes, invoicesRes, agreementsRes, leadsRes] = await Promise.all([
      supabase
        .from('bookings')
        .select('*, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))')
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('invoices')
        .select('*, customer:customers(full_name)')
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('rental_agreements')
        .select('id, agreement_number, agreement_date, rental_start_at, rental_end_at, status, vehicle_snapshot, is_extended, customer:customers(full_name)')
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('crm_leads')
        .select('id, lead_number, prospect_name, enquiry_type, status, pickup_date, return_date, interested_vehicle_name, created_at')
        .order('created_at', { ascending: false })
        .limit(20),
    ])

    const bookings = bookingsRes.data || []
    const invoices = invoicesRes.data || []

    return {
      customers: customersList,
      customer: null,
      activeBookings: bookings.filter((b) => !['closed', 'cancelled', 'completed'].includes(b.status)),
      pastBookings: bookings.filter((b) => ['closed', 'cancelled', 'completed'].includes(b.status)),
      invoices,
      agreements: agreementsRes.data || [],
      leads: leadsRes.data || [],
      totalOutstanding: invoices.reduce((sum, i) => sum + Number(i.balance_due || 0), 0),
    }
  }

  const [customerRes, bookingsRes, quotationsRes, invoicesRes, agreementsRes, leadsRes, docsRes, notifsRes] =
    await Promise.all([
      supabase.from('customers').select('*').eq('id', customerId).maybeSingle(),
      supabase
        .from('bookings')
        .select('*, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      supabase.from('quotations').select('*').eq('customer_id', customerId).order('created_at', { ascending: false }),
      supabase
        .from('invoices')
        .select('*, customer:customers(full_name)')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      supabase
        .from('rental_agreements')
        .select('id, agreement_number, agreement_date, rental_start_at, rental_end_at, status, vehicle_snapshot, is_extended, customer:customers(full_name)')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      supabase
        .from('crm_leads')
        .select('id, lead_number, prospect_name, enquiry_type, status, pickup_date, return_date, interested_vehicle_name, created_at')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      supabase.from('customer_documents').select('*').eq('customer_id', customerId),
      supabase
        .from('portal_notifications')
        .select('*')
        .eq('recipient_type', 'customer')
        .eq('recipient_id', customerId)
        .order('created_at', { ascending: false }),
    ])

  const bookings = bookingsRes.data || []
  const invoices = invoicesRes.data || []

  return {
    customers: customersList,
    customer: customerRes.data,
    activeBookings: bookings.filter((b) => !['closed', 'cancelled', 'completed'].includes(b.status)),
    pastBookings: bookings.filter((b) => ['closed', 'cancelled', 'completed'].includes(b.status)),
    quotations: quotationsRes.data || [],
    invoices,
    agreements: agreementsRes.data || [],
    leads: leadsRes.data || [],
    documents: docsRes.data || [],
    notifications: notifsRes.data || [],
    totalOutstanding: invoices.reduce((sum, i) => sum + Number(i.balance_due || 0), 0),
  }
}

export async function getDriverPortalData(supabase: SupabaseClient, driverId?: string) {
  const todayStr = getColomboTodayString()

  const [driversRes, vehiclesRes] = await Promise.all([
    supabase
      .from('drivers')
      .select('id, driver_code, full_name, mobile, whatsapp, email, license_number, status, is_portal_active')
      .eq('is_archived', false)
      .order('full_name', { ascending: true }),
    supabase
      .from('vehicles')
      .select('id, vehicle_code, vehicle_name, brand, model, registration_number, current_mileage, fuel_type')
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
  ])

  const driversList = driversRes.data || []
  const vehiclesList = vehiclesRes.data || []

  let tripsQuery = supabase
    .from('booking_vehicles')
    .select(
      '*, driver:drivers(id, full_name), booking:bookings(id, booking_number, rental_start_at, rental_end_at, status, pickup_location, dropoff_location, customer:customers(full_name, mobile, whatsapp)), vehicle:vehicles(id, vehicle_name, registration_number, current_mileage)'
    )
    .order('created_at', { ascending: false })
    .limit(40)

  if (driverId) {
    tripsQuery = tripsQuery.eq('driver_id', driverId)
  }

  let fuelQuery = supabase
    .from('fuel_logs')
    .select('id, log_date, fuel_type, liters, cost_per_liter, total_cost, odometer_reading, station_name, vehicle:vehicles(vehicle_name, registration_number), driver:drivers(full_name)')
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(15)

  if (driverId) {
    fuelQuery = fuelQuery.eq('driver_id', driverId)
  }

  let leaveQuery = supabase
    .from('driver_unavailability')
    .select('id, driver_id, start_at, end_at, unavailability_type, reason, notes, status, created_at, driver:drivers(full_name)')
    .order('start_at', { ascending: false })
    .limit(20)

  if (driverId) {
    leaveQuery = leaveQuery.eq('driver_id', driverId)
  }

  const odoQuery = supabase
    .from('vehicle_odometer_logs')
    .select('id, vehicle_id, odometer, source_type, notes, recorded_at, vehicle:vehicles(vehicle_name, registration_number)')
    .order('recorded_at', { ascending: false })
    .limit(15)

  const [tripsRes, fuelRes, leaveRes, odoRes] = await Promise.all([
    tripsQuery,
    fuelQuery,
    leaveQuery,
    odoQuery,
  ])

  const trips = tripsRes.data || []
  const selectedDriver = driverId ? driversList.find((d) => d.id === driverId) || null : null

  const getBookingInfo = (trip: Record<string, unknown>) => {
    const raw = trip.booking
    const obj = Array.isArray(raw) ? raw[0] : raw
    return (obj && typeof obj === 'object' ? obj : null) as {
      status?: string | null
      rental_start_at?: string | null
    } | null
  }

  return {
    drivers: driversList,
    driver: selectedDriver,
    vehicles: vehiclesList,
    assignedTrips: trips,
    activeTrips: trips.filter((t) => !['closed', 'completed', 'cancelled'].includes(getBookingInfo(t)?.status || '')),
    pastTrips: trips.filter((t) => ['closed', 'completed', 'cancelled'].includes(getBookingInfo(t)?.status || '')),
    todayTrips: trips.filter((t) => getBookingInfo(t)?.rental_start_at?.slice(0, 10) === todayStr),
    fuelLogs: fuelRes.data || [],
    odometerLogs: odoRes.data || [],
    leaveRequests: leaveRes.data || [],
  }
}

export async function getOwnerPortalData(supabase: SupabaseClient, ownerId?: string) {
  const ownersRes = await supabase
    .from('vehicle_owners')
    .select(
      'id, owner_number, full_name, company_name, mobile, whatsapp, email, revenue_share_pct, flat_rate_per_day, settlement_rule, monthly_km_quota, owner_excess_km_rate, payment_terms, is_active'
    )
    .eq('is_active', true)
    .order('full_name', { ascending: true })

  const ownersList = ownersRes.data || []

  let vehiclesQuery = supabase
    .from('vehicles')
    .select(
      'id, vehicle_name, registration_number, status, current_mileage, service_due_mileage, next_service_date, insurance_expiry, revenue_license_expiry, emission_test_expiry, vehicle_owner_id, owner_revenue_share_pct, owner_flat_rate_per_day, owner_monthly_rate_self, owner_monthly_rate_with_driver, owner:vehicle_owners(full_name)'
    )
    .not('vehicle_owner_id', 'is', null)
    .eq('is_archived', false)
    .order('vehicle_name', { ascending: true })

  let agreementsQuery = supabase
    .from('owner_agreements')
    .select(
      'id, agreement_number, vehicle_owner_id, agreement_start_date, agreement_end_date, settlement_rule, revenue_share_pct, flat_rate_per_day, fixed_monthly_amount, status, is_extended, owner:vehicle_owners(full_name)'
    )
    .eq('is_archived', false)
    .order('created_at', { ascending: false })

  let payoutsQuery = supabase
    .from('owner_payouts')
    .select('*, owner:vehicle_owners(full_name), vehicle:vehicles(vehicle_name, registration_number)')
    .order('created_at', { ascending: false })
    .limit(30)

  let statementsQuery = supabase
    .from('owner_statements')
    .select('*, owner:vehicle_owners(full_name)')
    .order('period_start', { ascending: false })
    .limit(30)

  if (ownerId) {
    vehiclesQuery = vehiclesQuery.eq('vehicle_owner_id', ownerId)
    agreementsQuery = agreementsQuery.eq('vehicle_owner_id', ownerId)
    payoutsQuery = payoutsQuery.eq('vehicle_owner_id', ownerId)
    statementsQuery = statementsQuery.eq('vehicle_owner_id', ownerId)
  }

  const [vehiclesRes, agreementsRes, payoutsRes, statementsRes] = await Promise.all([
    vehiclesQuery,
    agreementsQuery,
    payoutsQuery,
    statementsQuery,
  ])

  const payouts = payoutsRes.data || []
  const selectedOwner = ownerId ? ownersList.find((o) => o.id === ownerId) || null : null

  return {
    owners: ownersList,
    owner: selectedOwner,
    vehicles: vehiclesRes.data || [],
    agreements: agreementsRes.data || [],
    payouts,
    statements: statementsRes.data || [],
    totalPaid: payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.net_payout || 0), 0),
    totalPending: payouts
      .filter((p) => p.status === 'pending' || p.status === 'approved')
      .reduce((s, p) => s + Number(p.net_payout || 0), 0),
  }
}
