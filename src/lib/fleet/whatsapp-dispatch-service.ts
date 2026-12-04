import type { SupabaseClient } from '@supabase/supabase-js'
import {
  buildFleetAlertWhatsAppMessage,
  buildWhatsAppUrl,
  formatWhatsAppPhone,
  type FleetAlertCategory,
} from '@/lib/utils/whatsapp'
import {
  resolveVehicleAlertTarget,
  FLEET_ALERT_DATE_WINDOW_DAYS,
  FLEET_ALERT_MILEAGE_WINDOW_KM,
  type OwnerAgreementResponsibilityRow,
} from '@/lib/fleet/fleet-alerts-utils'
import { syncSystemReminders } from '@/lib/reminders/reminder-service'

export interface SendFleetWhatsAppAlertInput {
  vehicleId?: string | null
  entityType?: string | null
  entityId?: string | null
  alertCategory: FleetAlertCategory
  vehicleRegNo: string
  vehicleName: string
  dueDate?: string | null
  daysRemaining?: number | null
  currentMileage?: number | null
  serviceDueMileage?: number | null
  taskTitle?: string | null
  responsibleParty?: string | null
  recipientType?: 'owner' | 'company' | 'manager' | 'customer' | 'driver' | 'other'
  recipientId?: string | null
  recipientName?: string | null
  recipientPhone?: string | null
  customMessage?: string | null
  dispatchMode?: 'manual_link' | 'cloud_api' | 'cron_auto'
}

export interface SendFleetWhatsAppAlertResult {
  success: boolean
  waUrl: string
  recipientPhone: string
  recipientName: string
  responsibleParty: string
  message: string
  dispatchMode: string
  status: string
  logId: string | null
  error?: string
}

async function tryAutomatedWhatsAppSend(
  normalizedPhone: string,
  message: string,
  metadata: Record<string, unknown>
): Promise<{ sent: boolean; mode: 'cloud_api' | 'webhook' | null; providerError?: string }> {
  const cloudToken = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim()
  const cloudPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()

  if (cloudToken && cloudPhoneId && normalizedPhone) {
    try {
      const res = await fetch(`https://graph.facebook.com/v20.0/${cloudPhoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cloudToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'text',
          text: { body: message },
        }),
      })

      if (res.ok) {
        return { sent: true, mode: 'cloud_api' }
      }
      const errText = await res.text()
      return { sent: false, mode: 'cloud_api', providerError: `Cloud API ${res.status}: ${errText.slice(0, 200)}` }
    } catch (err) {
      return {
        sent: false,
        mode: 'cloud_api',
        providerError: err instanceof Error ? err.message : 'Cloud API request failed',
      }
    }
  }

  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim()
  if (webhookUrl && normalizedPhone) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          message,
          metadata,
        }),
      })
      if (res.ok) {
        return { sent: true, mode: 'webhook' }
      }
      const errText = await res.text()
      return { sent: false, mode: 'webhook', providerError: `Webhook ${res.status}: ${errText.slice(0, 200)}` }
    } catch (err) {
      return {
        sent: false,
        mode: 'webhook',
        providerError: err instanceof Error ? err.message : 'Webhook request failed',
      }
    }
  }

  return { sent: false, mode: null }
}

export async function dispatchFleetWhatsAppAlert(
  db: SupabaseClient,
  input: SendFleetWhatsAppAlertInput,
  actorUserId?: string | null
): Promise<SendFleetWhatsAppAlertResult> {
  let resolvedPhone = input.recipientPhone?.trim() || ''
  let resolvedName = input.recipientName?.trim() || ''
  let resolvedResponsible = input.responsibleParty?.trim() || ''
  let resolvedRecipientType = input.recipientType || 'owner'
  let resolvedRecipientId = input.recipientId || null

  if ((!resolvedPhone || !resolvedResponsible || !resolvedName) && input.vehicleId) {
    const [{ data: veh }, { data: cs }] = await Promise.all([
      db
        .from('vehicles')
        .select(
          'id, ownership_type, owner_contact_name, owner_contact_phone, vehicle_owner_id, owner:vehicle_owners(id, full_name, mobile, whatsapp)'
        )
        .eq('id', input.vehicleId)
        .maybeSingle(),
      db
        .from('company_settings')
        .select('company_name, fleet_manager_whatsapp, whatsapp_number, phone_primary')
        .limit(1)
        .maybeSingle(),
    ])

    let latestAgr: OwnerAgreementResponsibilityRow | null = null
    if (veh?.vehicle_owner_id) {
      const { data: ag } = await db
        .from('owner_agreements')
        .select(
          'vehicle_owner_id, maintenance_responsibility, insurance_responsibility, repair_responsibility, license_document_responsibility, status'
        )
        .eq('vehicle_owner_id', veh.vehicle_owner_id)
        .eq('is_archived', false)
        .in('status', ['active', 'signed'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      latestAgr = (ag as OwnerAgreementResponsibilityRow | null) || null
    }

    const ownerObj = veh?.owner
      ? Array.isArray(veh.owner)
        ? veh.owner[0]
        : veh.owner
      : null

    const target = resolveVehicleAlertTarget({
      alertCategory: input.alertCategory,
      ownershipType: veh?.ownership_type,
      ownerId: ownerObj?.id || veh?.vehicle_owner_id,
      ownerName: ownerObj?.full_name,
      ownerWhatsapp: ownerObj?.whatsapp,
      ownerMobile: ownerObj?.mobile,
      ownerContactName: veh?.owner_contact_name,
      ownerContactPhone: veh?.owner_contact_phone,
      agreement: latestAgr,
      fleetManagerWhatsapp: cs?.fleet_manager_whatsapp,
      companyWhatsapp: cs?.whatsapp_number || cs?.phone_primary,
      companyName: cs?.company_name,
    })

    if (!resolvedPhone) resolvedPhone = target.recipientPhone
    if (!resolvedName) resolvedName = target.recipientName
    if (!resolvedResponsible) resolvedResponsible = target.responsibleParty
    if (!input.recipientType) resolvedRecipientType = target.recipientType
    if (!resolvedRecipientId) resolvedRecipientId = target.recipientId
  }

  if (!resolvedResponsible) resolvedResponsible = 'Company'
  if (!resolvedName) {
    resolvedName = resolvedResponsible === 'Vehicle Owner' ? 'Vehicle Owner' : 'Fleet Operations'
  }

  const normalizedPhone = formatWhatsAppPhone(resolvedPhone)
  const message =
    input.customMessage?.trim() ||
    buildFleetAlertWhatsAppMessage({
      alertCategory: input.alertCategory,
      vehicleRegNo: input.vehicleRegNo,
      vehicleName: input.vehicleName,
      dueDate: input.dueDate ?? null,
      daysRemaining: input.daysRemaining ?? null,
      currentMileage: input.currentMileage ?? null,
      serviceDueMileage: input.serviceDueMileage ?? null,
      responsibleParty: resolvedResponsible,
      recipientName: resolvedName,
      recipientPhone: normalizedPhone,
      taskTitle: input.taskTitle ?? null,
    })

  const waUrl = buildWhatsAppUrl(normalizedPhone, message)

  const autoSend = await tryAutomatedWhatsAppSend(normalizedPhone, message, {
    vehicleId: input.vehicleId || null,
    alertCategory: input.alertCategory,
    vehicleRegNo: input.vehicleRegNo,
    responsibleParty: resolvedResponsible,
  })

  const finalMode = autoSend.sent
    ? autoSend.mode || 'cloud_api'
    : input.dispatchMode || 'manual_link'
  const finalStatus = autoSend.sent
    ? 'sent'
    : input.dispatchMode === 'cron_auto'
      ? 'queued'
      : 'opened'

  const metadata = {
    vehicle_reg_no: input.vehicleRegNo,
    vehicle_name: input.vehicleName,
    due_date: input.dueDate || null,
    days_remaining: input.daysRemaining ?? null,
    responsible_party: resolvedResponsible,
    wa_url: waUrl,
    provider_error: autoSend.providerError || null,
  }

  const subject = `${input.alertCategory.replace(/_/g, ' ').toUpperCase()} Alert: ${input.vehicleRegNo}`

  const [waLogRes] = await Promise.allSettled([
    db
      .from('whatsapp_logs')
      .insert({
        recipient_type: resolvedRecipientType,
        recipient_id: resolvedRecipientId,
        recipient_name: resolvedName,
        recipient_phone: normalizedPhone || resolvedPhone || 'unassigned',
        alert_category: input.alertCategory,
        vehicle_id: input.vehicleId || null,
        entity_type: input.entityType || (input.vehicleId ? 'vehicle' : null),
        entity_id: input.entityId || input.vehicleId || null,
        message,
        dispatch_mode: finalMode,
        status: finalStatus,
        metadata,
        created_by: actorUserId || null,
      })
      .select('id')
      .single(),
    db.from('communication_logs').insert({
      channel: 'whatsapp',
      recipient_type: resolvedRecipientType === 'company' ? 'other' : resolvedRecipientType,
      recipient_id: resolvedRecipientId,
      recipient_address: normalizedPhone || resolvedPhone || 'whatsapp-web',
      template_key: `fleet_${input.alertCategory}_alert`,
      subject,
      message,
      entity_type: input.entityType || (input.vehicleId ? 'vehicle' : null),
      entity_id: input.entityId || input.vehicleId || null,
      status: autoSend.sent ? 'sent' : 'opened',
      opened_at: new Date().toISOString(),
      metadata,
      created_by: actorUserId || null,
    }),
    db.from('audit_logs').insert({
      user_id: actorUserId || null,
      action: 'WHATSAPP_FLEET_ALERT',
      entity_type: input.entityType || 'vehicle',
      entity_id: input.entityId || input.vehicleId || null,
      description: `${subject} (${resolvedResponsible}) -> ${resolvedName} (${normalizedPhone || 'no number'}) [${finalMode}/${finalStatus}]`,
      metadata,
    }),
  ])

  const logId =
    waLogRes.status === 'fulfilled' && waLogRes.value.data?.id
      ? String(waLogRes.value.data.id)
      : null

  return {
    success: true,
    waUrl,
    recipientPhone: normalizedPhone || resolvedPhone,
    recipientName: resolvedName,
    responsibleParty: resolvedResponsible,
    message,
    dispatchMode: finalMode,
    status: finalStatus,
    logId,
  }
}

function getColomboTodayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const [ty, tm, td] = targetYmd.split('-').map(Number)
  const [by, bm, bd] = baseYmd.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(by, bm - 1, bd)) / 86_400_000)
}

export async function runAutomatedFleetAlertsSweep(
  db: SupabaseClient,
  actorUserId?: string | null
) {
  const todayYmd = getColomboTodayYmd()
  const since24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  await syncSystemReminders(db).catch(() => null)

  const [{ data: vehicles }, { data: agreements }, { data: cs }, { data: recentLogs }] = await Promise.all([
    db
      .from('vehicles')
      .select(
        'id, vehicle_name, registration_number, ownership_type, current_mileage, service_due_mileage, next_service_date, insurance_expiry, revenue_license_expiry, emission_test_expiry, owner_contact_name, owner_contact_phone, vehicle_owner_id, owner:vehicle_owners(id, full_name, mobile, whatsapp)'
      )
      .eq('is_archived', false),
    db
      .from('owner_agreements')
      .select(
        'vehicle_owner_id, maintenance_responsibility, insurance_responsibility, repair_responsibility, license_document_responsibility, status'
      )
      .eq('is_archived', false)
      .in('status', ['active', 'signed']),
    db
      .from('company_settings')
      .select('company_name, fleet_manager_whatsapp, whatsapp_number, phone_primary')
      .limit(1)
      .maybeSingle(),
    db
      .from('whatsapp_logs')
      .select('vehicle_id, alert_category, metadata')
      .gte('created_at', since24hIso),
  ])

  const agreementByOwner = new Map<string, OwnerAgreementResponsibilityRow>()
  for (const ag of (agreements || []) as OwnerAgreementResponsibilityRow[]) {
    if (ag.vehicle_owner_id && !agreementByOwner.has(ag.vehicle_owner_id)) {
      agreementByOwner.set(ag.vehicle_owner_id, ag)
    }
  }

  const recentSet = new Set<string>()
  for (const l of (recentLogs || []) as Array<{ vehicle_id?: string | null; alert_category?: string | null }>) {
    if (l.vehicle_id && l.alert_category) {
      recentSet.add(`${l.vehicle_id}:${l.alert_category}`)
    }
  }

  let alertsDetected = 0
  let dispatchedCount = 0
  let skippedDuplicateCount = 0
  const results: Array<{
    vehicleRegNo: string
    category: string
    responsibleParty: string
    recipientPhone: string
    status: string
    waUrl: string
  }> = []

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const v of (vehicles || []) as any[]) {
    const ownerObj = v.owner ? (Array.isArray(v.owner) ? v.owner[0] : v.owner) : null
    const ag = v.vehicle_owner_id ? agreementByOwner.get(v.vehicle_owner_id) || null : null
    const reg = v.registration_number || v.vehicle_name || 'Vehicle'

    const candidates: Array<{
      category: FleetAlertCategory
      dueDate: string | null
      daysRemaining: number | null
      currentMileage?: number | null
      serviceDueMileage?: number | null
    }> = []

    const complianceFields: Array<{ category: FleetAlertCategory; val: string | null | undefined }> = [
      { category: 'insurance', val: v.insurance_expiry },
      { category: 'revenue_license', val: v.revenue_license_expiry },
      { category: 'emission_test', val: v.emission_test_expiry },
    ]

    for (const f of complianceFields) {
      if (!f.val) continue
      const ymd = String(f.val).slice(0, 10)
      const days = diffDaysYmd(ymd, todayYmd)
      if (days <= FLEET_ALERT_DATE_WINDOW_DAYS) {
        candidates.push({ category: f.category, dueDate: ymd, daysRemaining: days })
      }
    }

    const currKm = v.current_mileage !== null && v.current_mileage !== undefined ? Number(v.current_mileage) : null
    const dueKm =
      v.service_due_mileage !== null && v.service_due_mileage !== undefined ? Number(v.service_due_mileage) : null
    const svcYmd = v.next_service_date ? String(v.next_service_date).slice(0, 10) : null
    const svcDays = svcYmd ? diffDaysYmd(svcYmd, todayYmd) : null
    const kmRemaining = currKm !== null && dueKm !== null && dueKm > 0 ? dueKm - currKm : null

    if (
      (svcDays !== null && svcDays <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
      (kmRemaining !== null && kmRemaining <= FLEET_ALERT_MILEAGE_WINDOW_KM)
    ) {
      candidates.push({
        category: 'service',
        dueDate: svcYmd || todayYmd,
        daysRemaining: svcDays,
        currentMileage: currKm,
        serviceDueMileage: dueKm,
      })
    }

    for (const c of candidates) {
      alertsDetected++
      const dedupeKey = `${v.id}:${c.category}`
      if (recentSet.has(dedupeKey)) {
        skippedDuplicateCount++
        continue
      }

      const target = resolveVehicleAlertTarget({
        alertCategory: c.category,
        ownershipType: v.ownership_type,
        ownerId: ownerObj?.id || v.vehicle_owner_id,
        ownerName: ownerObj?.full_name,
        ownerWhatsapp: ownerObj?.whatsapp,
        ownerMobile: ownerObj?.mobile,
        ownerContactName: v.owner_contact_name,
        ownerContactPhone: v.owner_contact_phone,
        agreement: ag,
        fleetManagerWhatsapp: cs?.fleet_manager_whatsapp,
        companyWhatsapp: cs?.whatsapp_number || cs?.phone_primary,
        companyName: cs?.company_name,
      })

      const dispatched = await dispatchFleetWhatsAppAlert(
        db,
        {
          vehicleId: v.id,
          entityType: 'vehicle',
          entityId: v.id,
          alertCategory: c.category,
          vehicleRegNo: reg,
          vehicleName: v.vehicle_name || '',
          dueDate: c.dueDate,
          daysRemaining: c.daysRemaining,
          currentMileage: c.currentMileage ?? null,
          serviceDueMileage: c.serviceDueMileage ?? null,
          responsibleParty: target.responsibleParty,
          recipientType: target.recipientType,
          recipientId: target.recipientId,
          recipientName: target.recipientName,
          recipientPhone: target.recipientPhone,
          dispatchMode: 'cron_auto',
        },
        actorUserId || null
      )

      dispatchedCount++
      recentSet.add(dedupeKey)
      results.push({
        vehicleRegNo: reg,
        category: c.category,
        responsibleParty: dispatched.responsibleParty,
        recipientPhone: dispatched.recipientPhone,
        status: dispatched.status,
        waUrl: dispatched.waUrl,
      })
    }
  }

  return {
    success: true,
    todayColombo: todayYmd,
    checkedVehicles: (vehicles || []).length,
    alertsDetected,
    dispatchedCount,
    skippedDuplicateCount,
    results,
  }
}
