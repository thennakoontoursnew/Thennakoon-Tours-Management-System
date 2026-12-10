import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Wrench } from 'lucide-react'
import { getInspectionCenterSummary } from '@/lib/maintenance/maintenance-service'
import { InspectionsClientWrapper } from './inspections-client-wrapper'
import { reconcilePendingOnboardingVehiclesAction } from '../maintenance-actions'

export const metadata = {
  title: 'Inspection Center — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{ type?: string; condition?: string }>
}

export default async function InspectionsPage({ searchParams }: PageProps) {
  const { type, condition } = await searchParams
  const supabase = await createClient()

  // Auto-reconcile any onboarding vehicles that already passed inspection
  try {
    await reconcilePendingOnboardingVehiclesAction()
  } catch {
    // non-fatal reconciliation
  }

  const [kpis, vehiclesRes, categoriesRes, bookingsRes, agreementsRes, inspectionsRes] = await Promise.all([
    getInspectionCenterSummary(supabase),
    supabase
      .from('vehicles')
      .select('id, vehicle_code, vehicle_name, brand, model, registration_number, status, fuel_type, transmission')
      .eq('is_archived', false),
    supabase.from('vehicle_categories').select('id, name').order('name'),
    supabase
      .from('bookings')
      .select(
        'id, booking_number, customer_id, rental_start_at, rental_end_at, status, customer:customers(full_name, mobile, whatsapp), booking_vehicles(vehicle_id, vehicle:vehicles(id, vehicle_name, brand, model, registration_number))'
      )
      .eq('is_archived', false)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('rental_agreements')
      .select(
        'id, agreement_number, booking_id, customer_id, agreement_date, rental_start_at, rental_end_at, status, vehicle_snapshot, customer:customers(full_name, mobile, whatsapp)'
      )
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('vehicle_inspections')
      .select(
        '*, vehicle:vehicles(id, vehicle_name, vehicle_code, registration_number, status, holding_type, owner_contact_name, owner_contact_phone, agreed_payout_rate), booking:bookings(id, booking_number), agreement:rental_agreements(id, agreement_number)'
      )
      .order('inspection_date', { ascending: false }),
  ])

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Vehicle Inspection Center</h1>
          <p className="text-slate-500 text-xs mt-1">
            Pre-handover, return checks, multi-point checklists, photos, and vehicle onboarding audits.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/maintenance"
            className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5"
          >
            <Wrench size={16} className="text-amber-500" />
            <span>Maintenance Center</span>
          </Link>
        </div>
      </div>

      {/* Inspection KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Today&apos;s Inspections</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl">{kpis.totalToday}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Passed Condition</span>
          <span className="font-mono font-black text-emerald-500 text-xl">{kpis.passed}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Attention Required</span>
          <span className="font-mono font-black text-amber-500 text-xl">{kpis.attentionRequired}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-500 block">Damage Found</span>
          <span className="font-mono font-black text-rose-500 text-xl">{kpis.damageFound}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Pending Drafts</span>
          <span className="font-mono font-black text-blue-500 text-xl">{kpis.pending}</span>
        </div>
      </div>

      {/* Inspections Filter + Table Client Wrapper */}
      <InspectionsClientWrapper
        vehicles={vehiclesRes.data || []}
        categories={categoriesRes.data || []}
        bookings={bookingsRes.data || []}
        agreements={agreementsRes.data || []}
        inspections={inspectionsRes.data || []}
        initialType={type || 'all'}
        initialCondition={condition || 'all'}
      />
    </div>
  )
}
