import { createClient } from '@/lib/supabase/server'
import { getGPSWorkspaceData } from '@/lib/fleet/gps-service'
import { GPSClientWrapper } from './gps-client-wrapper'

export const metadata = {
  title: 'Live GPS Telematics — Thennakoon Tours',
}

export default async function FleetGPSPage() {
  const supabase = await createClient()
  const data = await getGPSWorkspaceData(supabase)

  return (
    <div className="px-4 py-6 md:px-8">
      <GPSClientWrapper
        locations={data.locations}
        vehicles={data.vehicles}
        geofences={data.geofences}
        telemetryLogs={data.telemetryLogs}
        tripLogs={data.tripLogs}
      />
    </div>
  )
}
