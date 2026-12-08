'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

async function getNextSelfBookingNumber(supabase: any) {
  try {
    const { data } = await supabase.rpc('generate_next_self_booking_number')
    if (data) return data
  } catch (_) {}
  return `SBR-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`
}

export async function createSelfBookingRequestAction(data: any) {
  const supabase = await createClient()

  const sbrNum = await getNextSelfBookingNumber(supabase)

  const { data: request, error } = await supabase
    .from('customer_self_bookings')
    .insert({
      request_number: sbrNum,
      customer_id: data.customer_id || null,
      customer_name: data.customer_name,
      customer_mobile: data.customer_mobile,
      customer_email: data.customer_email || null,
      vehicle_category_id: data.vehicle_category_id || null,
      vehicle_id: data.vehicle_id || null,
      pickup_location: data.pickup_location,
      dropoff_location: data.dropoff_location,
      rental_start_date: data.rental_start_date,
      rental_end_date: data.rental_end_date,
      passenger_count: Number(data.passenger_count || 1),
      with_driver: data.with_driver !== undefined ? Boolean(data.with_driver) : true,
      estimated_amount: Number(data.estimated_amount || 0),
      status: 'pending',
      notes: data.notes || null,
    })
    .select()
    .single()

  if (error) return { error: error.message }

  revalidatePath('/dashboard/portals/customer')
  revalidatePath('/dashboard/bookings')
  return { success: true, request }
}

export async function approveSelfBookingRequestAction(requestId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { data: request } = await supabase.from('customer_self_bookings').select('*').eq('id', requestId).single()
  if (!request) return { error: 'Self booking request not found' }

  let bookingNum = `BK-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`
  try {
    const { data } = await supabase.rpc('generate_next_booking_number')
    if (data) bookingNum = data
  } catch (_) {}

  const { data: booking, error: bErr } = await supabase
    .from('bookings')
    .insert({
      booking_number: bookingNum,
      customer_id: request.customer_id || null,
      rental_start_at: `${request.rental_start_date}T09:00:00.000Z`,
      rental_end_at: `${request.rental_end_date}T18:00:00.000Z`,
      pickup_location: request.pickup_location,
      dropoff_location: request.dropoff_location,
      passenger_count: request.passenger_count,
      status: 'confirmed',
      booking_source: 'self_booking',
      self_booking_status: 'approved',
      grand_total: request.estimated_amount,
      notes: request.notes || `Self-booking request ${request.request_number}`,
      created_by: user.id,
    })
    .select()
    .single()

  if (bErr) return { error: bErr.message }

  if (request.vehicle_id && booking?.id) {
    await supabase.from('booking_vehicles').insert({
      booking_id: booking.id,
      vehicle_id: request.vehicle_id,
    })
  }

  await supabase
    .from('customer_self_bookings')
    .update({ status: 'converted', converted_booking_id: booking.id, updated_at: new Date().toISOString() })
    .eq('id', requestId)

  revalidatePath('/dashboard/portals/customer')
  revalidatePath('/dashboard/bookings')
  return { success: true, booking }
}

// =============================================
// CUSTOMER PORTAL -> CREATE LEAD IN CRM (/dashboard/leads)
// =============================================
export async function createCustomerPortalLeadAction(input: {
  customer_id?: string | null
  prospect_name: string
  mobile: string
  email?: string | null
  enquiry_type: 'new_booking' | 'extension'
  interested_vehicle_name?: string | null
  pickup_location?: string | null
  destination?: string | null
  pickup_date?: string | null
  return_date?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!input.prospect_name.trim() || !input.mobile.trim()) {
    return { error: 'Name and mobile contact number are required.' }
  }

  const labelType = input.enquiry_type === 'extension' ? 'Rental Extension Request' : 'New Booking Inquiry'

  const { data: lead, error } = await supabase
    .from('crm_leads')
    .insert({
      customer_id: input.customer_id || null,
      prospect_name: input.prospect_name.trim(),
      mobile: input.mobile.trim(),
      whatsapp: input.mobile.trim(),
      email: input.email?.trim() || null,
      source: input.customer_id ? 'existing_customer' : 'website',
      enquiry_type: input.enquiry_type === 'extension' ? 'extension' : 'rental',
      interested_vehicle_name: input.interested_vehicle_name?.trim() || null,
      pickup_location: input.pickup_location?.trim() || null,
      destination: input.destination?.trim() || null,
      pickup_date: input.pickup_date || null,
      return_date: input.return_date || null,
      notes: `[Customer Portal • ${labelType}] ${input.notes?.trim() || ''}`.trim(),
      priority: input.enquiry_type === 'extension' ? 'high' : 'medium',
      status: 'new',
      created_by: user?.id || null,
    })
    .select()
    .single()

  if (error) {
    return { error: `Failed to create lead inquiry: ${error.message}` }
  }

  if (lead?.id) {
    try {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'PORTAL_LEAD_CREATED',
        p_entity_type: 'crm_lead',
        p_entity_id: lead.id,
        p_description: `Customer Portal ${labelType} ${lead.lead_number} submitted by ${lead.prospect_name}`,
        p_metadata: { lead_number: lead.lead_number, enquiry_type: labelType },
      })
    } catch (_) {}
  }

  revalidatePath('/dashboard/portals/customer')
  revalidatePath('/dashboard/leads')
  return { success: true, lead }
}

// =============================================
// DRIVER PORTAL -> ODOMETER LOG SUBMISSION
// =============================================
export async function submitDriverOdometerAction(input: {
  vehicle_id: string
  odometer: number
  log_stage: 'handover' | 'return' | 'manual'
  booking_number?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const odo = Number(input.odometer)
  if (!input.vehicle_id || isNaN(odo) || odo <= 0) {
    return { error: 'Please select a vehicle and enter a valid positive odometer reading.' }
  }

  const noteText = [input.booking_number ? `Trip ${input.booking_number}` : '', input.notes?.trim() || '']
    .filter(Boolean)
    .join(' — ')

  const { error: odoErr } = await supabase.from('vehicle_odometer_logs').insert({
    vehicle_id: input.vehicle_id,
    odometer: odo,
    source_type: input.log_stage,
    notes: noteText || `Driver portal ${input.log_stage} reading`,
    recorded_by: user.id,
  })

  if (odoErr) return { error: odoErr.message }

  // Advance vehicle's current_mileage cleanly if higher
  const { data: veh } = await supabase
    .from('vehicles')
    .select('current_mileage')
    .eq('id', input.vehicle_id)
    .maybeSingle()

  if (!veh || odo > Number(veh.current_mileage || 0)) {
    await supabase
      .from('vehicles')
      .update({ current_mileage: odo, updated_at: new Date().toISOString() })
      .eq('id', input.vehicle_id)
  }

  revalidatePath('/dashboard/portals/driver')
  revalidatePath(`/dashboard/vehicles/${input.vehicle_id}`)
  revalidatePath('/dashboard/vehicles')
  return { success: true }
}

// =============================================
// DRIVER PORTAL -> FUEL LOG SUBMISSION
// =============================================
export async function submitDriverFuelLogAction(input: {
  vehicle_id: string
  driver_id?: string | null
  booking_id?: string | null
  log_date: string
  fuel_type: string
  liters: number
  cost_per_liter: number
  odometer_reading?: number | null
  station_name?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const liters = Number(input.liters)
  const costPerLiter = Number(input.cost_per_liter)
  if (!input.vehicle_id || !(liters > 0) || !(costPerLiter > 0)) {
    return { error: 'Vehicle, liters (>0), and cost per liter (>0) are required.' }
  }

  const totalCost = Number((liters * costPerLiter).toFixed(2))
  const odo = input.odometer_reading ? Number(input.odometer_reading) : null

  let kmSinceLast: number | null = null
  let kmPerLiter: number | null = null
  let litersPer100Km: number | null = null

  if (odo) {
    const { data: prevLog } = await supabase
      .from('fuel_logs')
      .select('odometer_reading')
      .eq('vehicle_id', input.vehicle_id)
      .not('odometer_reading', 'is', null)
      .lte('log_date', input.log_date)
      .order('log_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (prevLog?.odometer_reading && odo > Number(prevLog.odometer_reading)) {
      kmSinceLast = odo - Number(prevLog.odometer_reading)
      kmPerLiter = Number((kmSinceLast / liters).toFixed(2))
      litersPer100Km = Number(((liters / kmSinceLast) * 100).toFixed(2))
    }
  }

  const { error } = await supabase.from('fuel_logs').insert({
    vehicle_id: input.vehicle_id,
    driver_id: input.driver_id || null,
    booking_id: input.booking_id || null,
    log_date: input.log_date,
    fuel_type: input.fuel_type || 'diesel',
    liters,
    cost_per_liter: costPerLiter,
    total_cost: totalCost,
    odometer_reading: odo,
    is_full_tank: true,
    km_since_last_refuel: kmSinceLast,
    km_per_liter: kmPerLiter,
    liters_per_100km: litersPer100Km,
    station_name: input.station_name?.trim() || null,
    notes: input.notes?.trim() || null,
    recorded_by: user.id,
  })

  if (error) return { error: error.message }

  if (odo) {
    await submitDriverOdometerAction({
      vehicle_id: input.vehicle_id,
      odometer: odo,
      log_stage: 'manual',
      notes: `Fuel refill (${liters}L at ${input.station_name || 'station'})`,
    })
  }

  revalidatePath('/dashboard/portals/driver')
  revalidatePath('/dashboard/fleet/fuel')
  return { success: true }
}

// =============================================
// DRIVER PORTAL -> LEAVE / UNAVAILABILITY REQUEST
// =============================================
export async function submitDriverLeaveRequestAction(input: {
  driver_id: string
  start_date: string
  end_date: string
  unavailability_type: 'annual_leave' | 'medical_leave' | 'personal' | 'training' | 'other'
  reason: string
  notes?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  if (!input.driver_id || !input.start_date || !input.end_date || !input.reason.trim()) {
    return { error: 'Driver, start date, end date, and reason are required.' }
  }

  const { error } = await supabase.from('driver_unavailability').insert({
    driver_id: input.driver_id,
    start_at: `${input.start_date}T00:00:00.000Z`,
    end_at: `${input.end_date}T23:59:59.000Z`,
    unavailability_type: input.unavailability_type,
    reason: input.reason.trim(),
    notes: input.notes?.trim() || null,
    status: 'active',
    created_by: user.id,
  })

  if (error) return { error: error.message }

  revalidatePath('/dashboard/portals/driver')
  revalidatePath(`/dashboard/drivers/${input.driver_id}`)
  revalidatePath('/dashboard/drivers')
  return { success: true }
}

export async function toggleCustomerPortalAccessAction(customerId: string, isActive: boolean) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { error } = await supabase.from('customers').update({ is_portal_active: isActive }).eq('id', customerId)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/portals/customer')
  return { success: true }
}

export async function toggleDriverPortalAccessAction(driverId: string, isActive: boolean) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const { error } = await supabase.from('drivers').update({ is_portal_active: isActive }).eq('id', driverId)
  if (error) return { error: error.message }

  revalidatePath('/dashboard/portals/driver')
  return { success: true }
}
