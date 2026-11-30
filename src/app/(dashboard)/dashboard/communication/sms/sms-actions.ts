'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { formatWhatsAppPhone } from '@/lib/utils/whatsapp'

export interface SmsRecipientInput {
  recipient_type: 'customer' | 'owner' | 'driver' | 'other'
  recipient_id?: string | null
  name: string
  phone: string
}

export async function dispatchSmsAction(input: {
  mode: 'single' | 'bulk'
  recipients: SmsRecipientInput[]
  templateKey?: string
  message: string
  segments: number
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return { success: false, error: 'Unauthorized' }

  const validRecipients = (input.recipients || [])
    .map((r) => ({ ...r, normalizedPhone: formatWhatsAppPhone(r.phone) }))
    .filter((r) => r.normalizedPhone.length >= 9)

  if (validRecipients.length === 0) {
    return { success: false, error: 'No valid recipient mobile numbers supplied.' }
  }

  const trimmedMessage = input.message.trim()
  if (!trimmedMessage) {
    return { success: false, error: 'SMS message body cannot be empty.' }
  }

  // Check SMS Gateway configuration in company_settings
  const { data: settings } = await supabase
    .from('company_settings')
    .select('sms_gateway_enabled, sms_gateway_provider, sms_sender_id, sms_api_url, sms_api_key')
    .limit(1)
    .maybeSingle()

  const gatewayReady = Boolean(
    settings?.sms_gateway_enabled && settings?.sms_api_url?.trim() && settings?.sms_api_key?.trim()
  )

  const logsToInsert: Record<string, unknown>[] = []
  let sentCount = 0
  let failedCount = 0
  let lastError: string | null = null

  if (gatewayReady && settings?.sms_api_url) {
    for (const r of validRecipients) {
      let rowStatus: 'sent' | 'failed' = 'sent'
      let gatewayError: string | null = null

      try {
        const res = await fetch(settings.sms_api_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.sms_api_key}`,
          },
          body: JSON.stringify({
            provider: settings.sms_gateway_provider || 'custom_http',
            sender_id: settings.sms_sender_id || 'Thennakoon',
            api_key: settings.sms_api_key,
            to: `+${r.normalizedPhone}`,
            recipient_name: r.name,
            message: trimmedMessage,
          }),
          signal: AbortSignal.timeout(8000),
        })

        if (!res.ok) {
          rowStatus = 'failed'
          gatewayError = `HTTP ${res.status}`
          failedCount++
        } else {
          sentCount++
        }
      } catch (err: unknown) {
        rowStatus = 'failed'
        gatewayError = err instanceof Error ? err.message : 'Gateway request failed'
        failedCount++
      }

      if (gatewayError) lastError = gatewayError

      logsToInsert.push({
        channel: 'sms',
        recipient_type: r.recipient_type,
        recipient_id: r.recipient_id || null,
        recipient_address: r.normalizedPhone,
        template_key: input.templateKey || 'custom_sms',
        subject: `SMS (${settings.sms_gateway_provider || 'gateway'})`,
        message: trimmedMessage,
        status: rowStatus,
        opened_at: new Date().toISOString(),
        metadata: {
          mode: input.mode,
          segments: input.segments,
          recipient_name: r.name,
          gateway_provider: settings.sms_gateway_provider,
          ...(gatewayError ? { gateway_error: gatewayError } : {}),
        },
        created_by: user.id,
      })
    }
  } else {
    // Device / Web SMS fallback mode: audit every SMS cleanly and return sms: URI for instant launch
    validRecipients.forEach((r) => {
      sentCount++
      logsToInsert.push({
        channel: 'sms',
        recipient_type: r.recipient_type,
        recipient_id: r.recipient_id || null,
        recipient_address: r.normalizedPhone,
        template_key: input.templateKey || 'custom_sms',
        subject: input.mode === 'bulk' ? 'Bulk SMS (Device Fallback)' : 'Direct SMS (Device Fallback)',
        message: trimmedMessage,
        status: 'opened',
        opened_at: new Date().toISOString(),
        metadata: {
          mode: input.mode,
          segments: input.segments,
          recipient_name: r.name,
          fallback: 'device_sms_uri',
        },
        created_by: user.id,
      })
    })
  }

  const { error: insertError } = await supabase.from('communication_logs').insert(logsToInsert)
  if (insertError) {
    return { success: false, error: `Failed to record SMS log: ${insertError.message}` }
  }

  revalidatePath('/dashboard/communication/sms')

  const phoneList = validRecipients.map((r) => `+${r.normalizedPhone}`).join(',')
  const smsUri = `sms:${phoneList}?body=${encodeURIComponent(trimmedMessage)}`

  return {
    success: true,
    gatewayUsed: gatewayReady,
    sentCount,
    failedCount,
    lastError,
    smsUri,
  }
}
