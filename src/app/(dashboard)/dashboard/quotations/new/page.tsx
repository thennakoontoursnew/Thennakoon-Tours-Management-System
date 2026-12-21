import { createClient } from '@/lib/supabase/server'
import NewQuotationForm from './new-quotation-form'
import { getDocumentTemplateByType } from '../../document-templates/template-actions'
import { convertLeadToCustomerDirect } from '@/lib/crm/lead-conversion'
import { fetchBlockingIntervalsFromDb } from '@/lib/fleet/vehicle-availability-server'
import { getServerDivisionContext } from '@/lib/divisions/division-server'

interface PageProps {
  searchParams: Promise<{ lead_id?: string; leadId?: string; customer_id?: string; division?: string }>
}

export default async function NewQuotationPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()

  const [{ data: userProfile }, divisionContext] = await Promise.all([
    user
      ? supabase.from('profiles').select('full_name').eq('id', user.id).single()
      : Promise.resolve({ data: null }),
    getServerDivisionContext(supabase, { userId: user?.id, allowOverall: false }),
  ])

  let initialLead: Record<string, unknown> | null = null
  let preselectedCustomerId = params.customer_id || ''

  const resolvedLeadId = params.lead_id || params.leadId
  if (resolvedLeadId) {
    const { data: l } = await supabase.from('crm_leads').select('*').eq('id', resolvedLeadId).maybeSingle()
    if (l) {
      initialLead = l
      if (l.customer_id) {
        preselectedCustomerId = l.customer_id
      } else {
        // Auto-convert lead to customer directly without calling revalidatePath during SSR render
        try {
          const res = await convertLeadToCustomerDirect(supabase, l.id, user?.id)
          if (res?.customer_id) {
            preselectedCustomerId = res.customer_id
          }
        } catch {}
      }
    }
  }

  const [{ data: customers }, { data: vehicles }, res, hiringRes, blockingIntervals, { data: companySettings }] = await Promise.all([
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
    getDocumentTemplateByType('quotation'),
    getDocumentTemplateByType('hiring_quotation'),
    fetchBlockingIntervalsFromDb(supabase),
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
  ])
  const template = res.template
  const hiringTemplate = hiringRes.template

  return (
    <div className="max-w-5xl mx-auto">
      <NewQuotationForm
        customers={customers || []}
        vehicles={vehicles || []}
        initialBlockingIntervals={blockingIntervals}
        companySettings={companySettings || undefined}
        template={template}
        hiringTemplate={hiringTemplate}
        userProfile={userProfile}
        initialCustomerId={preselectedCustomerId}
        initialLead={initialLead}
        initialDivision={
          params.division === 'hiring' || params.division === 'rent_a_car'
            ? params.division
            : divisionContext.concreteDivision
        }
        divisionAccess={divisionContext.divisionAccess}
      />
    </div>
  )
}
