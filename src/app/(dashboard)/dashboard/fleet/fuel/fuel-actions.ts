'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { computeFieldDiff, recordAuditEvent } from '@/lib/audit/audit-service'

export interface FuelLogPayload {
  vehicle_id: string
  booking_id?: string | null
  driver_id?: string | null
  log_date: string
  fuel_type?: string
  liters: number | string
  cost_per_liter: number | string
  odometer_reading?: number | string | null
  is_full_tank?: boolean
  station_name?: string | null
  station_location?: string | null
  receipt_number?: string | null
  receipt_url?: string | null
  notes?: string | null
}

function computeEfficiency(distanceKm: number, liters: number) {
  if (!distanceKm || distanceKm <= 0 || !liters || liters <= 0) {
    return { kmPerLiter: null, litersPer100km: null }
  }
  return {
    kmPerLiter: Number((distanceKm / liters).toFixed(2)),
    litersPer100km: Number(((liters / distanceKm) * 100).toFixed(2)),
  }
}

async function resolveEfficiencyForOdometer(
  supabase: SupabaseClient,
  vehicleId: string,
  odoReading: number | null,
  liters: number,
  isFullTank: boolean,
  excludeLogId?: string
) {
  if (!odoReading || odoReading <= 0 || !vehicleId) {
    return { kmSinceLastRefuel: null, kmPerLiter: null, litersPer100km: null }
  }

  let query = supabase
    .from('fuel_logs')
    .select('id, odometer_reading')
    .eq('vehicle_id', vehicleId)
    .not('odometer_reading', 'is', null)
    .lt('odometer_reading', odoReading)
    .order('odometer_reading', { ascending: false })
    .limit(1)

  if (excludeLogId) {
    query = query.neq('id', excludeLogId)
  }

  const { data: prevLog } = await query.maybeSingle()
  if (!prevLog?.odometer_reading) {
    return { kmSinceLastRefuel: null, kmPerLiter: null, litersPer100km: null }
  }

  const distance = odoReading - Number(prevLog.odometer_reading)
  if (distance <= 0) {
    return { kmSinceLastRefuel: null, kmPerLiter: null, litersPer100km: null }
  }

  if (!isFullTank) {
    return { kmSinceLastRefuel: distance, kmPerLiter: null, litersPer100km: null }
  }

  const eff = computeEfficiency(distance, liters)
  return {
    kmSinceLastRefuel: distance,
    kmPerLiter: eff.kmPerLiter,
    litersPer100km: eff.litersPer100km,
  }
}

async function advanceVehicleOdometerIfHigher(
  supabase: SupabaseClient,
  vehicleId: string,
  odoReading: number | null,
  sourceId: string,
  note: string,
  userId: string,
  recordedAtIso: string
) {
  if (!odoReading || odoReading <= 0 || !vehicleId) return
  const { data: veh } = await supabase
    .from('vehicles')
    .select('current_mileage')
    .eq('id', vehicleId)
    .maybeSingle()

  if (odoReading > Number(veh?.current_mileage || 0)) {
    await supabase
      .from('vehicles')
      .update({
        current_mileage: odoReading,
        updated_at: new Date().toISOString(),
      })
      .eq('id', vehicleId)
  }

  await supabase.from('vehicle_odometer_logs').insert({
    vehicle_id: vehicleId,
    odometer: odoReading,
    source_type: 'fuel_log',
    source_id: sourceId,
    notes: note,
    recorded_by: userId,
    recorded_at: recordedAtIso,
  })
}

const VALID_FUEL_LOG_TYPES = new Set(['petrol', 'diesel', 'electric', 'hybrid', 'cng', 'lpg'])

function normalizeFuelType(rawFuel: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const raw = typeof rawFuel === 'string' ? rawFuel.trim().toLowerCase() : ''
  if (!raw) return { ok: true, value: 'diesel' }
  const mapped = raw === 'plug_in_hybrid' ? 'hybrid' : raw
  if (!VALID_FUEL_LOG_TYPES.has(mapped)) {
    return { ok: false, error: `Fuel Type: expected one of petrol, diesel, electric, hybrid, cng, or lpg.` }
  }
  return { ok: true, value: mapped }
}

// =============================================
// CREATE FUEL LOG
// =============================================
export async function createFuelLogAction(data: FuelLogPayload) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

  const fuelNorm = normalizeFuelType(data.fuel_type)
  if (!fuelNorm.ok) return { error: fuelNorm.error }

  const liters = Number(data.liters)
  const costPerLiter = Number(data.cost_per_liter)
  if (!data.vehicle_id || isNaN(liters) || liters <= 0 || isNaN(costPerLiter) || costPerLiter <= 0) {
    return { error: 'Please select a vehicle and enter valid positive liters and unit price.' }
  }

  const totalCost = Number((liters * costPerLiter).toFixed(2))
  const odoReading = data.odometer_reading ? Number(data.odometer_reading) : null
  const isFullTank = data.is_full_tank !== undefined ? Boolean(data.is_full_tank) : true

  const eff = await resolveEfficiencyForOdometer(supabase, data.vehicle_id, odoReading, liters, isFullTank)

  // 1. Insert Fuel Log
  const { data: log, error } = await supabase
    .from('fuel_logs')
    .insert({
      vehicle_id: data.vehicle_id,
      booking_id: data.booking_id || null,
      driver_id: data.driver_id || null,
      log_date: data.log_date,
      fuel_type: fuelNorm.value,
      liters,
      cost_per_liter: costPerLiter,
      total_cost: totalCost,
      odometer_reading: odoReading,
      is_full_tank: isFullTank,
      km_since_last_refuel: eff.kmSinceLastRefuel,
      km_per_liter: eff.kmPerLiter,
      liters_per_100km: eff.litersPer100km,
      station_name: data.station_name || null,
      station_location: data.station_location || null,
      receipt_number: data.receipt_number || null,
      receipt_url: data.receipt_url || null,
      notes: data.notes || null,
      recorded_by: user.id,
    })
    .select()
    .single()

  if (error) return { error: error.message }

  // 2. Sync to Finance Expenses using valid expenses columns (DB DEFAULT assigns EXP-YYYY-NNNNNN)
  try {
    const { data: expense } = await supabase
      .from('expenses')
      .insert({
        category: 'fuel',
        amount: totalCost,
        expense_date: data.log_date,
        description: `Fuel Refill - ${liters}L @ LKR ${costPerLiter}/L (${data.station_name || 'Fuel Station'})`,
        payment_method: 'cash',
        supplier_name: data.station_name || null,
        reference_number: data.receipt_number || null,
        vehicle_id: data.vehicle_id,
        driver_id: data.driver_id || null,
        booking_id: data.booking_id || null,
        receipt_url: data.receipt_url || null,
        status: 'approved',
        created_by: user.id,
      })
      .select()
      .single()

    if (expense?.id) {
      await supabase.from('fuel_logs').update({ expense_id: expense.id }).eq('id', log.id)
    }
  } catch {
    // non-fatal finance sync
  }

  // 3. Update vehicle odometer & log entry if provided
  await advanceVehicleOdometerIfHigher(
    supabase,
    data.vehicle_id,
    odoReading,
    log.id,
    `Fuel log entry — ${data.station_name || 'refueling'} (${liters}L)`,
    user.id,
    new Date(data.log_date).toISOString()
  )

  await recordAuditEvent(supabase, {
    action: 'CREATE_FUEL_LOG',
    entityType: 'fuel',
    entityId: log.id,
    referenceCode: data.receipt_number || log.id.slice(0, 8).toUpperCase(),
    description: `Logged fuel refill: ${liters}L (${data.fuel_type || 'diesel'}) @ LKR ${costPerLiter}/L = LKR ${totalCost.toLocaleString()}`,
    newValues: {
      vehicle_id: data.vehicle_id,
      log_date: data.log_date,
      fuel_type: fuelNorm.value,
      liters,
      cost_per_liter: costPerLiter,
      total_cost: totalCost,
      odometer_reading: odoReading,
      station_name: data.station_name || null,
    },
  })

    try {
      revalidatePath('/dashboard/fleet/fuel')
      revalidatePath('/dashboard/expenses')
      revalidatePath('/dashboard/analytics')
      revalidatePath('/dashboard/audit-logs')
      if (data.vehicle_id) revalidatePath(`/dashboard/vehicles/${data.vehicle_id}`)
    } catch {
      // non-fatal revalidate warning
    }
    return { success: true, log }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to create fuel log.' }
  }
}

// =============================================
// UPDATE FUEL LOG
// =============================================
export async function updateFuelLogAction(id: string, data: FuelLogPayload) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

  const fuelNorm = normalizeFuelType(data.fuel_type)
  if (!fuelNorm.ok) return { error: fuelNorm.error }

  const liters = Number(data.liters)
  const costPerLiter = Number(data.cost_per_liter)
  if (!data.vehicle_id || isNaN(liters) || liters <= 0 || isNaN(costPerLiter) || costPerLiter <= 0) {
    return { error: 'Please enter valid positive liters and cost per liter.' }
  }

  const totalCost = Number((liters * costPerLiter).toFixed(2))
  const odoReading = data.odometer_reading ? Number(data.odometer_reading) : null
  const isFullTank = data.is_full_tank !== undefined ? Boolean(data.is_full_tank) : true

  const { data: existing } = await supabase.from('fuel_logs').select('*').eq('id', id).single()
  const eff = await resolveEfficiencyForOdometer(supabase, data.vehicle_id, odoReading, liters, isFullTank, id)

  const { error } = await supabase
    .from('fuel_logs')
    .update({
      vehicle_id: data.vehicle_id,
      booking_id: data.booking_id || null,
      driver_id: data.driver_id || null,
      log_date: data.log_date,
      fuel_type: fuelNorm.value,
      liters,
      cost_per_liter: costPerLiter,
      total_cost: totalCost,
      odometer_reading: odoReading,
      is_full_tank: isFullTank,
      km_since_last_refuel: eff.kmSinceLastRefuel,
      km_per_liter: eff.kmPerLiter,
      liters_per_100km: eff.litersPer100km,
      station_name: data.station_name || null,
      station_location: data.station_location || null,
      receipt_number: data.receipt_number || null,
      notes: data.notes || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) return { error: error.message }

  // Sync Finance expense if linked
  if (existing?.expense_id) {
    try {
      await supabase
        .from('expenses')
        .update({
          amount: totalCost,
          expense_date: data.log_date,
          description: `Fuel Refill - ${liters}L @ LKR ${costPerLiter}/L (${data.station_name || 'Fuel Station'})`,
          supplier_name: data.station_name || null,
          reference_number: data.receipt_number || null,
          vehicle_id: data.vehicle_id,
          driver_id: data.driver_id || null,
        })
        .eq('id', existing.expense_id)
    } catch {
      // non-fatal sync
    }
  }

  await advanceVehicleOdometerIfHigher(
    supabase,
    data.vehicle_id,
    odoReading,
    id,
    `Fuel log updated — ${data.station_name || 'refueling'} (${liters}L)`,
    user.id,
    new Date(data.log_date).toISOString()
  )

  const fuelDiff = computeFieldDiff(existing as Record<string, unknown>, {
    vehicle_id: data.vehicle_id,
    log_date: data.log_date,
    fuel_type: fuelNorm.value,
    liters,
    cost_per_liter: costPerLiter,
    total_cost: totalCost,
    odometer_reading: odoReading,
    station_name: data.station_name || null,
  })

  await recordAuditEvent(supabase, {
    action: 'UPDATE_FUEL_LOG',
    entityType: 'fuel',
    entityId: id,
    referenceCode: data.receipt_number || id.slice(0, 8).toUpperCase(),
    description: `Updated fuel log (${liters}L @ LKR ${costPerLiter}/L = LKR ${totalCost.toLocaleString()})`,
    oldValues: fuelDiff.oldValues,
    newValues: fuelDiff.newValues,
  })

    try {
      revalidatePath('/dashboard/fleet/fuel')
      revalidatePath('/dashboard/expenses')
      revalidatePath('/dashboard/analytics')
      revalidatePath('/dashboard/audit-logs')
      if (data.vehicle_id) revalidatePath(`/dashboard/vehicles/${data.vehicle_id}`)
    } catch {
      // non-fatal revalidate warning
    }
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update fuel log.' }
  }
}

// =============================================
// DELETE FUEL LOG (WITH CLEANUP)
// =============================================
export async function deleteFuelLogAction(id: string) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: log } = await supabase.from('fuel_logs').select('expense_id, vehicle_id, liters, total_cost, log_date').eq('id', id).single()

    if (log?.expense_id) {
      try {
        await supabase.from('expenses').delete().eq('id', log.expense_id)
      } catch {
        // non-fatal cleanup
      }
    }

    const { error } = await supabase.from('fuel_logs').delete().eq('id', id)
    if (error) return { success: false, error: error.message }

    await recordAuditEvent(supabase, {
      action: 'DELETE_FUEL_LOG',
      entityType: 'fuel',
      entityId: id,
      referenceCode: id.slice(0, 8).toUpperCase(),
      description: `Deleted fuel log (${log?.liters || 0}L, LKR ${Number(log?.total_cost || 0).toLocaleString()})`,
      oldValues: (log as Record<string, unknown> | null) || null,
    })

    try {
      revalidatePath('/dashboard/fleet/fuel')
      revalidatePath('/dashboard/expenses')
      revalidatePath('/dashboard/analytics')
      revalidatePath('/dashboard/audit-logs')
      if (log?.vehicle_id) revalidatePath(`/dashboard/vehicles/${log.vehicle_id}`)
    } catch {
      // non-fatal revalidate warning
    }
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to delete fuel log.' }
  }
}
