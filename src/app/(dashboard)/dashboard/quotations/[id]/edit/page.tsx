import { createClient } from '@/lib/supabase/server'
import { notFound, redirect } from 'next/navigation'
import EditQuotationForm from './edit-quotation-form'
import { fetchBlockingIntervalsFromDb } from '@/lib/fleet/vehicle-availability-server'
import { getServerDivisionContext, isRecordDivisionAllowed } from '@/lib/divisions/division-server'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function EditQuotationPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()

  const [{ data: quotation }, { data: customers }, { data: vehicles }, blockingIntervals, { data: companySettings }, divCtx] = await Promise.all([
    supabase
      .from('quotations')
      .select('*, customer:customers(*), items:quotation_items(*)')
      .eq('id', id)
      .single(),
    supabase
      .from('customers')
      .select('id, customer_code, full_name, mobile, whatsapp, nic, passport_number, company_name, email, address_line_1, address')
      .eq('is_archived', false)
      .order('full_name'),
    supabase
      .from('vehicles')
      .select(
        'id, vehicle_code, vehicle_name, brand, model, fuel_type, transmission, registration_number, status, daily_rate, monthly_rate, selling_daily_rate_with_driver, selling_monthly_rate_with_driver, driver_bata_per_day, refundable_deposit, allowed_km_per_day, extra_km_charge, manufacture_year'
      )
      .eq('is_archived', false)
      .order('vehicle_name'),
    fetchBlockingIntervalsFromDb(supabase, { excludeQuotationId: id }),
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
    getServerDivisionContext(supabase, { allowOverall: false }),
  ])

  if (!quotation) {
    notFound()
  }

  if (!isRecordDivisionAllowed(divCtx.divisionAccess, (quotation as { business_division?: string }).business_division)) {
    redirect('/unauthorized')
  }

  return (
    <div className="max-w-5xl mx-auto">
      <EditQuotationForm
        quotation={quotation}
        customers={customers || []}
        vehicles={vehicles || []}
        initialBlockingIntervals={blockingIntervals}
        companySettings={companySettings || undefined}
        divisionAccess={divCtx.divisionAccess}
      />
    </div>
  )
}
