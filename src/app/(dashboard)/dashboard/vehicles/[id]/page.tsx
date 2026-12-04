import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Edit, AlertTriangle, Plus } from 'lucide-react'
import { getVehicleProfileData, calculateDocumentHealth } from '@/lib/fleet/fleet-service'
import { VehicleProfileClientWrapper } from './vehicle-profile-client-wrapper'
import { SendWhatsAppAlertButton } from '@/components/fleet/send-whatsapp-alert-button'
import {
  FLEET_ALERT_DATE_WINDOW_DAYS,
  FLEET_ALERT_MILEAGE_WINDOW_KM,
  resolveVehicleAlertTarget,
  type OwnerAgreementResponsibilityRow,
} from '@/lib/fleet/fleet-alerts-utils'
import type { FleetAlertCategory } from '@/lib/utils/whatsapp'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function VehicleDetailPage({ params }: PageProps) {
  try {
    const { id } = await params
    if (!id || typeof id !== 'string') {
      notFound()
    }

    const supabase = await createClient()

    let vehicleId = id
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(id)) {
      const { data: vByCode } = await supabase
        .from('vehicles')
        .select('id')
        .or(`vehicle_code.eq.${id},registration_number.eq.${id}`)
        .maybeSingle()

      if (vByCode?.id) {
        vehicleId = vByCode.id
      } else {
        notFound()
      }
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()

    let userRole = 'viewer'
    if (user?.id) {
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      if (prof?.role) userRole = prof.role
    }

    const [{ data: staffRows }, { data: csRow }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, role, designation, nic, address, signature_url')
        .eq('is_active', true)
        .order('full_name', { ascending: true }),
      supabase
        .from('company_settings')
        .select('address, company_name, fleet_manager_whatsapp, whatsapp_number, phone_primary')
        .limit(1)
        .maybeSingle(),
    ])
    const staffProfiles = staffRows || []
    if (user?.id && !staffProfiles.some((p: any) => p.id === user.id)) {
      const { data: ownProf } = await supabase
        .from('profiles')
        .select('id, full_name, role, designation, nic, address, signature_url')
        .eq('id', user.id)
        .maybeSingle()
      if (ownProf) staffProfiles.unshift(ownProf)
    }

    const canEdit = ['owner', 'manager', 'operations_staff'].includes(userRole)

    // Fetch full vehicle profile data via fleet service passing supabase client
    const profileData = await getVehicleProfileData(supabase, vehicleId)
    if (!profileData || !profileData.vehicle) {
      notFound()
    }

    const vehicle = profileData.vehicle

    let latestOwnerAgreement: OwnerAgreementResponsibilityRow | null = null
    if (vehicle.vehicle_owner_id) {
      const { data: agr } = await supabase
        .from('owner_agreements')
        .select(
          'vehicle_owner_id, maintenance_responsibility, insurance_responsibility, repair_responsibility, license_document_responsibility, status'
        )
        .eq('vehicle_owner_id', vehicle.vehicle_owner_id)
        .eq('is_archived', false)
        .in('status', ['active', 'signed'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      latestOwnerAgreement = (agr as OwnerAgreementResponsibilityRow | null) || null
    }

    const insHealth = calculateDocumentHealth(vehicle.insurance_expiry)
    const revHealth = calculateDocumentHealth(vehicle.revenue_license_expiry)
    const emiHealth = calculateDocumentHealth(vehicle.emission_test_expiry)

    const todayColombo = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())

    const currKm =
      vehicle.current_mileage !== null && vehicle.current_mileage !== undefined
        ? Number(vehicle.current_mileage)
        : null
    const dueKm =
      vehicle.service_due_mileage !== null && vehicle.service_due_mileage !== undefined
        ? Number(vehicle.service_due_mileage)
        : null
    const svcDateYmd = vehicle.next_service_date ? String(vehicle.next_service_date).slice(0, 10) : null
    const svcDaysRemaining = svcDateYmd
      ? Math.round((new Date(svcDateYmd).getTime() - new Date(todayColombo).getTime()) / 86_400_000)
      : null
    const svcKmRemaining = currKm !== null && dueKm !== null && dueKm > 0 ? dueKm - currKm : null
    const isServiceDueSoon =
      (svcDaysRemaining !== null && svcDaysRemaining <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
      (svcKmRemaining !== null && svcKmRemaining <= FLEET_ALERT_MILEAGE_WINDOW_KM)

    const hasComplianceAlert =
      insHealth.status === 'expired' ||
      (insHealth.daysRemaining !== undefined && insHealth.daysRemaining <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
      revHealth.status === 'expired' ||
      (revHealth.daysRemaining !== undefined && revHealth.daysRemaining <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
      emiHealth.status === 'expired' ||
      (emiHealth.daysRemaining !== undefined && emiHealth.daysRemaining <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
      isServiceDueSoon

    const ownerObj = vehicle.owner || null
    const regNo = vehicle.registration_number || vehicle.vehicle_name || 'Vehicle'

    const buildVehicleAlertPayload = (
      category: FleetAlertCategory,
      dueDate: string | null,
      daysRemaining: number | null
    ) => {
      const target = resolveVehicleAlertTarget({
        alertCategory: category,
        ownershipType: vehicle.ownership_type,
        ownerId: ownerObj?.id || vehicle.vehicle_owner_id,
        ownerName: ownerObj?.full_name,
        ownerWhatsapp: ownerObj?.whatsapp,
        ownerMobile: ownerObj?.mobile,
        ownerContactName: vehicle.owner_contact_name,
        ownerContactPhone: vehicle.owner_contact_phone,
        agreement: latestOwnerAgreement,
        fleetManagerWhatsapp: csRow?.fleet_manager_whatsapp,
        companyWhatsapp: csRow?.whatsapp_number || csRow?.phone_primary,
        companyName: csRow?.company_name,
      })

      return {
        vehicleId: vehicle.id as string,
        entityType: 'vehicle',
        entityId: vehicle.id as string,
        alertCategory: category,
        vehicleRegNo: regNo,
        vehicleName: vehicle.vehicle_name || '',
        dueDate,
        daysRemaining,
        currentMileage: category === 'service' ? currKm : null,
        serviceDueMileage: category === 'service' ? dueKm : null,
        responsibleParty: target.responsibleParty,
        recipientType: target.recipientType,
        recipientId: target.recipientId,
        recipientName: target.recipientName,
        recipientPhone: target.recipientPhone,
      }
    }

    const insurancePayload = buildVehicleAlertPayload(
      'insurance',
      vehicle.insurance_expiry ? String(vehicle.insurance_expiry).slice(0, 10) : null,
      insHealth.daysRemaining ?? null
    )
    const licensePayload = buildVehicleAlertPayload(
      'revenue_license',
      vehicle.revenue_license_expiry ? String(vehicle.revenue_license_expiry).slice(0, 10) : null,
      revHealth.daysRemaining ?? null
    )
    const servicePayload = buildVehicleAlertPayload('service', svcDateYmd, svcDaysRemaining)

    return (
      <div className="space-y-6 max-w-6xl mx-auto pb-12">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/vehicles"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft size={18} />
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded">
                  {vehicle.vehicle_code || 'VEH'}
                </span>
                <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                  {vehicle.registration_number || 'N/A'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                    vehicle.status === 'available'
                      ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                      : vehicle.status === 'maintenance'
                      ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                      : vehicle.status === 'on_trip' || vehicle.status === 'rented'
                      ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                      : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                  }`}
                >
                  {(vehicle.status || 'available').replace('_', ' ')}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 uppercase border border-slate-200 dark:border-slate-700">
                  {(vehicle.ownership_type || 'Company').replace('_', ' ')}
                </span>
              </div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{vehicle.vehicle_name || 'Vehicle Profile'}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/bookings/new"
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-xs"
            >
              <Plus size={15} />
              <span>Create Booking</span>
            </Link>

            {canEdit && (
              <Link
                href={`/dashboard/vehicles/${vehicle.id}/edit`}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Edit size={15} />
                <span>Edit Vehicle</span>
              </Link>
            )}
          </div>
        </div>

        {/* Compliance & Service Alert Strip + Quick WhatsApp Alert Dispatch */}
        <div
          className={`p-4 rounded-2xl border text-xs shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            hasComplianceAlert
              ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`${hasComplianceAlert ? 'text-rose-500' : 'text-amber-500'} shrink-0 mt-0.5`}
              size={20}
            />
            <div className="space-y-1">
              <span
                className={`font-bold block ${
                  hasComplianceAlert ? 'text-rose-900 dark:text-rose-200' : 'text-slate-900 dark:text-white'
                }`}
              >
                {hasComplianceAlert
                  ? 'Compliance & Service Renewal Alert (14-Day / 1,000 KM Check)'
                  : 'Compliance & Service Monitoring'}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Insurance: <strong>{insHealth.label}</strong> ({insurancePayload.responsibleParty})</span>
                <span>&bull;</span>
                <span>Revenue License: <strong>{revHealth.label}</strong> ({licensePayload.responsibleParty})</span>
                <span>&bull;</span>
                <span>Emission: <strong>{emiHealth.label}</strong></span>
                <span>&bull;</span>
                <span>
                  Service:{' '}
                  <strong>
                    {svcKmRemaining !== null
                      ? `${svcKmRemaining.toLocaleString()} km remaining`
                      : svcDateYmd || 'Not set'}
                  </strong>{' '}
                  ({servicePayload.responsibleParty})
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SendWhatsAppAlertButton
              payload={insurancePayload}
              variant={hasComplianceAlert ? 'banner' : 'pill'}
              label="WhatsApp Insurance Alert"
            />
            <SendWhatsAppAlertButton
              payload={licensePayload}
              variant={hasComplianceAlert ? 'banner' : 'pill'}
              label="WhatsApp License Alert"
            />
            <SendWhatsAppAlertButton
              payload={servicePayload}
              variant={hasComplianceAlert ? 'banner' : 'pill'}
              label="WhatsApp Service Alert"
            />
          </div>
        </div>

        {/* Profile Client Wrapper Component */}
        <VehicleProfileClientWrapper
          vehicle={vehicle}
          profileData={profileData}
          userRole={userRole}
          userId={user?.id}
          staffProfiles={staffProfiles}
          companyAddress={csRow?.address || null}
        />
      </div>
    )
  } catch (error: any) {
    if (error?.digest === 'NEXT_NOT_FOUND' || error?.message === 'NEXT_NOT_FOUND') {
      throw error
    }
    console.error('[Vehicle Details Error]:', error)
    return (
      <div className="max-w-4xl mx-auto py-12 px-4 space-y-6 text-center">
        <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Unable to Load Vehicle Profile</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            An unexpected error occurred while loading this vehicle profile. Please return to the fleet directory and try again.
          </p>
          <div className="pt-2">
            <Link
              href="/dashboard/vehicles"
              className="px-4 py-2 bg-amber-400 text-slate-950 font-bold text-xs rounded-xl hover:bg-amber-300 transition-colors inline-block"
            >
              Return to Fleet Directory
            </Link>
          </div>
        </div>
      </div>
    )
  }
}
