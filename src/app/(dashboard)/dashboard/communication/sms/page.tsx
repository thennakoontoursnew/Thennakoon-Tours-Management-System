import { createClient } from '@/lib/supabase/server'
import { SmsClientWrapper } from './sms-client-wrapper'

export const metadata = {
  title: 'SMS Center — Thennakoon Tours',
}

interface PageProps {
  searchParams: Promise<{ phone?: string; name?: string; message?: string }>
}

export default async function SMSCommunicationPage({ searchParams }: PageProps) {
  const prefill = await searchParams
  const supabase = await createClient()

  const [templatesRes, customersRes, ownersRes, driversRes, logsRes, csRes] = await Promise.all([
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
      .select('id, recipient_type, recipient_address, template_key, subject, message, status, metadata, created_at')
      .eq('channel', 'sms')
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('company_settings')
      .select('sms_gateway_enabled, sms_gateway_provider, sms_sender_id, sms_api_url, sms_api_key')
      .limit(1)
      .maybeSingle(),
  ])

  const allTemplates = templatesRes.data || []
  const smsTemplates = allTemplates.filter((t) => t.channel === 'sms')
  const fallbackTemplates = smsTemplates.length > 0 ? smsTemplates : allTemplates

  const cs = csRes.data
  const gatewayStatus = {
    enabled: Boolean(cs?.sms_gateway_enabled),
    configured: Boolean(cs?.sms_gateway_enabled && cs?.sms_api_url && cs?.sms_api_key),
    provider: cs?.sms_gateway_provider || 'custom_http',
    senderId: cs?.sms_sender_id || 'Thennakoon',
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">SMS Center &amp; Bulk Mobile Alerts</h1>
        <p className="text-slate-500 text-xs mt-1">
          Single or bulk SMS dispatch to Customers, Drivers, and Vehicle Owners with live character &amp; segment counting, gateway API support, and device SMS fallback.
        </p>
      </div>

      <SmsClientWrapper
        templates={fallbackTemplates}
        customers={customersRes.data || []}
        owners={ownersRes.data || []}
        drivers={driversRes.data || []}
        recentLogs={logsRes.data || []}
        gatewayStatus={gatewayStatus}
        prefill={prefill}
      />
    </div>
  )
}
