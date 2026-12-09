import { createClient } from '@/lib/supabase/server'
import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { FuelTrackingClient } from './fuel-tracking-client'

export const metadata = {
  title: 'Fuel Tracking — Thennakoon Tours',
}

export default async function FuelTrackingPage() {
  const supabase = await createClient()

  const [{ data: fuelLogsRaw }, { data: vehiclesRaw }, { data: driversRaw }] = await Promise.all([
    supabase
      .from('fuel_logs')
      .select('*, vehicle:vehicles(id, vehicle_name, registration_number), driver:drivers(full_name)')
      .order('log_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('vehicles')
      .select('id, vehicle_code, vehicle_name, brand, model, registration_number, fuel_type, current_mileage')
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
    supabase
      .from('drivers')
      .select('id, full_name')
      .eq('is_archived', false)
      .order('full_name', { ascending: true }),
  ])

  const fuelLogs = fuelLogsRaw || []

  const totalCost = fuelLogs.reduce((s, l) => s + Number(l.total_cost || 0), 0)
  const totalLiters = fuelLogs.reduce((s, l) => s + Number(l.liters || 0), 0)
  const avgCostPerLiter = totalLiters > 0 ? totalCost / totalLiters : 0

  // Compute fleet KM/L across full-tank refills with tracked odometer distance
  const effLogs = fuelLogs.filter((l) => Number(l.km_per_liter || 0) > 0 && Number(l.km_since_last_refuel || 0) > 0)
  const trackedKm = effLogs.reduce((s, l) => s + Number(l.km_since_last_refuel || 0), 0)
  const trackedLiters = effLogs.reduce((s, l) => s + Number(l.liters || 0), 0)
  const avgKmPerLiter = trackedLiters > 0 ? Number((trackedKm / trackedLiters).toFixed(2)) : 0

  const thisMonth = getColomboTodayString().slice(0, 7)
  const thisMonthLogs = fuelLogs.filter((l) => l.log_date && l.log_date.startsWith(thisMonth))
  const logsThisMonth = thisMonthLogs.length
  const costThisMonth = thisMonthLogs.reduce((s, l) => s + Number(l.total_cost || 0), 0)

  return (
    <div className="px-4 py-6 md:px-8">
      <FuelTrackingClient
        fuelLogs={fuelLogs}
        vehicles={vehiclesRaw || []}
        drivers={driversRaw || []}
        analytics={{
          totalCost,
          totalLiters,
          avgCostPerLiter,
          avgKmPerLiter,
          trackedKm,
          logsThisMonth,
          costThisMonth,
        }}
      />
    </div>
  )
}
