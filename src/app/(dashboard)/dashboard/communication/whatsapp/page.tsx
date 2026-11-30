import { createClient } from '@/lib/supabase/server'
import { WhatsAppClientWrapper } from './whatsapp-client-wrapper'

export const metadata = {
  title: 'WhatsApp Communication — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{
    phone?: string
    name?: string
    message?: string
    vehicle?: string
    amount?: string
    dates?: string
  }>
}

export default async function WhatsAppCommunicationPage({ searchParams }: PageProps) {
  const params = await searchParams
  const supabase = await createClient()

  const [templatesRes, customersRes, ownersRes, driversRes, logsRes] = await Promise.all([
    supabase
      .from('communication_templates')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true }),
    supabase
      .from('customers')
      .select('id, customer_code, full_name, mobile, whatsapp')
      .eq('is_archived', false)
      .order('full_name', { ascending: true }),
    supabase
      .from('vehicle_owners')
      .select('id, owner_number, full_name, mobile, whatsapp')
      .eq('is_active', true)
      .order('full_name', { ascending: true }),
    supabase
      .from('drivers')
      .select('id, driver_code, full_name, mobile, whatsapp')
      .eq('is_archived', false)
      .order('full_name', { ascending: true }),
    supabase
      .from('communication_logs')
      .select('id, recipient_type, recipient_address, template_key, subject, message, status, created_at')
      .eq('channel', 'whatsapp')
      .order('created_at', { ascending: false })
      .limit(25),
  ])

  const allTemplates = templatesRes.data || []
  const waTemplates = allTemplates.filter((t) => t.channel === 'whatsapp')

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">WhatsApp Communication Hub</h1>
        <p className="text-slate-50 text-xs mt-1 text-slate-500">
          Connect directly with Customers, Vehicle Owners, and Drivers using Sri Lankan rental templates, variable auto-fill, and logged dispatch history.
        </p>
      </div>

      <WhatsAppClientWrapper
        templates={waTemplates}
        customers={customersRes.data || []}
        owners={ownersRes.data || []}
        drivers={driversRes.data || []}
        recentLogs={logsRes.data || []}
        prefill={params}
      />
    </div>
  )
}
