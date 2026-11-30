import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface ReminderKPIs {
  dueToday: number
  overdue: number
  upcoming: number
  snoozed: number
  completed: number
  dismissed: number
  critical: number
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export async function getReminderCenterSummary(supabase: SupabaseClient): Promise<ReminderKPIs> {
  const todayStr = getColomboTodayString()

  const { data: reminders } = await supabase
    .from('reminders')
    .select('id, due_at, status, priority, snoozed_until')

  const items = reminders || []

  let dueToday = 0
  let overdue = 0
  let upcoming = 0
  let snoozed = 0
  let completed = 0
  let dismissed = 0
  let critical = 0

  items.forEach((r) => {
    const dueDay = r.due_at ? r.due_at.slice(0, 10) : ''

    if (r.status === 'completed') completed++
    else if (r.status === 'dismissed' || r.status === 'cancelled') dismissed++
    else if (r.status === 'snoozed') snoozed++
    else {
      if (r.priority === 'critical') critical++

      if (dueDay === todayStr) dueToday++
      else if (dueDay && dueDay < todayStr) overdue++
      else upcoming++
    }
  })

  return {
    dueToday,
    overdue,
    upcoming,
    snoozed,
    completed,
    dismissed,
    critical,
  }
}

interface SystemReminderCandidate {
  reminder_number: string
  reminder_type: string
  entity_type: string
  entity_id: string
  title: string
  message: string
  priority: 'low' | 'normal' | 'high' | 'critical'
  due_at: string
  status: 'pending' | 'due' | 'overdue'
  source: 'system'
  dedupe_key: string
  snoozed_until?: null
  metadata: Record<string, unknown>
}

export async function syncSystemReminders(supabase: SupabaseClient) {
  const todayStr = getColomboTodayString()
  const nowIso = new Date().toISOString()
  const d7Future = addDaysIso(7)
  const d15Future = addDaysIso(15)
  const d30Future = addDaysIso(30)

  const [
    existingRes,
    invoicesRes,
    leadsRes,
    payoutsRes,
    fuelRes,
    insightsRes,
    ownerAgrRes,
    userAgrRes,
    vehiclesRes,
    maintRes,
  ] = await Promise.all([
    supabase
      .from('reminders')
      .select('dedupe_key, status, snoozed_until')
      .not('dedupe_key', 'is', null),
    supabase
      .from('invoices')
      .select(
        'id, invoice_number, currency, grand_total, balance_due, due_date, customer:customers(id, full_name, mobile, whatsapp)'
      )
      .gt('balance_due', 0)
      .lte('due_date', d7Future)
      .neq('status', 'cancelled'),
    supabase
      .from('crm_leads')
      .select('id, lead_number, prospect_name, mobile, whatsapp, follow_up_date, status')
      .not('follow_up_date', 'is', null)
      .in('status', ['new', 'contacted', 'quoted']),
    supabase
      .from('owner_payouts')
      .select('id, payout_number, period_end, net_payout, owner:vehicle_owners(id, full_name, mobile, whatsapp)')
      .in('status', ['pending', 'approved'])
      .gt('net_payout', 0),
    supabase
      .from('fuel_logs')
      .select('id, log_date, km_per_liter, vehicle:vehicles(vehicle_name, registration_number)')
      .not('km_per_liter', 'is', null)
      .lt('km_per_liter', 5)
      .gte('log_date', `${todayStr.slice(0, 7)}-01`)
      .limit(20),
    supabase
      .from('ai_insights')
      .select('id, insight_number, title, summary')
      .eq('priority', 'critical')
      .eq('status', 'new')
      .limit(10),
    supabase
      .from('owner_agreements')
      .select(
        'id, agreement_number, agreement_end_date, status, owner:vehicle_owners(id, full_name, mobile, whatsapp)'
      )
      .eq('is_archived', false)
      .in('status', ['active', 'signed'])
      .not('agreement_end_date', 'is', null)
      .lte('agreement_end_date', d15Future),
    supabase
      .from('rental_agreements')
      .select(
        'id, agreement_number, rental_end_at, status, vehicle_snapshot, customer:customers(id, full_name, mobile, whatsapp)'
      )
      .in('status', ['generated', 'signed', 'active'])
      .not('rental_end_at', 'is', null),
    supabase
      .from('vehicles')
      .select(
        'id, vehicle_name, registration_number, current_mileage, service_due_mileage, next_service_date, insurance_expiry, revenue_license_expiry, emission_test_expiry, owner_contact_name, owner_contact_phone, owner:vehicle_owners(id, full_name, mobile, whatsapp)'
      )
      .eq('is_archived', false),
    supabase
      .from('maintenance_tasks')
      .select(
        'id, task_number, title, scheduled_date, scheduled_mileage, status, vehicle:vehicles(id, vehicle_name, registration_number, current_mileage, owner_contact_phone)'
      )
      .in('status', ['scheduled', 'pending', 'in_progress']),
  ])

  const existingByKey = new Map<string, { status: string; snoozed_until: string | null }>()
  ;(existingRes.data || []).forEach((row) => {
    if (row.dedupe_key) {
      existingByKey.set(row.dedupe_key, { status: row.status, snoozed_until: row.snoozed_until })
    }
  })

  const candidates: SystemReminderCandidate[] = []

  const addCandidate = (c: SystemReminderCandidate) => {
    const prev = existingByKey.get(c.dedupe_key)
    if (prev) {
      if (prev.status === 'completed' || prev.status === 'dismissed' || prev.status === 'cancelled') {
        return
      }
      if (prev.status === 'snoozed' && prev.snoozed_until && prev.snoozed_until > nowIso) {
        return
      }
    }
    candidates.push(c)
  }

  // 1. Overdue & Upcoming Due Invoices
  ;(invoicesRes.data || []).forEach((inv: any) => {
    if (!inv.due_date) return
    const customer = Array.isArray(inv.customer) ? inv.customer[0] : inv.customer
    const isOverdue = inv.due_date < todayStr
    const isDueToday = inv.due_date === todayStr
    const currency = (inv.currency || 'LKR').toUpperCase()
    const formattedAmount = `${currency} ${Number(inv.balance_due || 0).toLocaleString()}`

    addCandidate({
      reminder_number: `REM-INV-${inv.invoice_number}`,
      reminder_type: 'invoice_overdue',
      entity_type: 'invoice',
      entity_id: inv.id,
      title: `${isOverdue ? 'Invoice Overdue' : 'Invoice Payment Due'}: ${inv.invoice_number}`,
      message: `Customer ${customer?.full_name || 'Customer'} has an unpaid balance of ${formattedAmount} (Due: ${inv.due_date}).`,
      priority: isOverdue ? 'critical' : isDueToday ? 'high' : 'normal',
      due_at: `${inv.due_date}T00:00:00.000Z`,
      status: isOverdue ? 'overdue' : isDueToday ? 'due' : 'pending',
      source: 'system',
      dedupe_key: `invoice_overdue:${inv.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: customer?.full_name || 'Customer',
        contact_phone: customer?.whatsapp || customer?.mobile || '',
        recipient_type: 'customer',
        recipient_id: customer?.id || null,
        amount: formattedAmount,
        due_date: inv.due_date,
        href: `/dashboard/invoices/${inv.id}/preview`,
      },
    })
  })

  // 2. Vehicle Compliance Expiries within 30 days (Insurance, Revenue License, Emission Test)
  ;(vehiclesRes.data || []).forEach((v: any) => {
    const owner = Array.isArray(v.owner) ? v.owner[0] : v.owner
    const contactName = owner?.full_name || v.owner_contact_name || 'Fleet Operations'
    const contactPhone = owner?.whatsapp || owner?.mobile || v.owner_contact_phone || ''
    const recipientType = owner?.id ? 'owner' : 'other'

    const checks = [
      {
        field: v.insurance_expiry,
        key: 'insurance',
        label: 'Insurance Policy',
        short: 'INS',
      },
      {
        field: v.revenue_license_expiry,
        key: 'revenue_license',
        label: 'Revenue License',
        short: 'REV',
      },
      {
        field: v.emission_test_expiry,
        key: 'emission_test',
        label: 'Emission Test Certificate',
        short: 'EMI',
      },
    ]

    checks.forEach((chk) => {
      if (!chk.field || chk.field > d30Future) return
      const isExpired = chk.field < todayStr
      const isUrgent = chk.field <= d7Future
      const reg = v.registration_number || v.vehicle_name || 'Vehicle'

      addCandidate({
        reminder_number: `REM-${chk.short}-${String(reg).replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)}`,
        reminder_type: 'vehicle_compliance',
        entity_type: 'vehicle',
        entity_id: v.id,
        title: `${chk.label} ${isExpired ? 'Expired' : 'Expiring'}: ${reg}`,
        message: `${v.vehicle_name || 'Vehicle'} (${reg}) ${chk.label} ${isExpired ? 'expired on' : 'expires on'} ${chk.field}.`,
        priority: isExpired ? 'critical' : isUrgent ? 'high' : 'normal',
        due_at: `${chk.field}T08:00:00.000Z`,
        status: isExpired ? 'overdue' : chk.field === todayStr ? 'due' : 'pending',
        source: 'system',
        dedupe_key: `vehicle_${chk.key}_expiry:${v.id}`,
        snoozed_until: null,
        metadata: {
          contact_name: contactName,
          contact_phone: contactPhone,
          recipient_type: recipientType,
          recipient_id: owner?.id || null,
          vehicle_reg_no: reg,
          due_date: chk.field,
          href: `/dashboard/vehicles/${v.id}`,
        },
      })
    })

    // Scheduled Service Due by Date (<= 15 days) or Mileage (<= 500 Km)
    const currKm = Number(v.current_mileage || 0)
    const dueKm = Number(v.service_due_mileage || 0)
    const dateDueSoon = Boolean(v.next_service_date && v.next_service_date <= d15Future)
    const mileageDueSoon = Boolean(dueKm > 0 && currKm >= dueKm - 500)

    if (dateDueSoon || mileageDueSoon) {
      const reg = v.registration_number || v.vehicle_name || 'Vehicle'
      const dueDate = v.next_service_date || todayStr
      const isOverdue =
        (v.next_service_date && v.next_service_date < todayStr) || (dueKm > 0 && currKm >= dueKm)

      addCandidate({
        reminder_number: `REM-SRV-${String(reg).replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)}`,
        reminder_type: 'maintenance_due',
        entity_type: 'vehicle',
        entity_id: v.id,
        title: `Vehicle Service Due: ${reg}`,
        message: `${v.vehicle_name || 'Vehicle'} (${reg}) is due for scheduled maintenance (${
          dueKm > 0 ? `Current ${currKm.toLocaleString()} Km / Target ${dueKm.toLocaleString()} Km` : `Date: ${dueDate}`
        }).`,
        priority: isOverdue ? 'high' : 'normal',
        due_at: `${dueDate}T08:30:00.000Z`,
        status: isOverdue ? 'overdue' : dueDate === todayStr ? 'due' : 'pending',
        source: 'system',
        dedupe_key: `vehicle_service_due:${v.id}`,
        snoozed_until: null,
        metadata: {
          contact_name: contactName,
          contact_phone: contactPhone,
          recipient_type: recipientType,
          recipient_id: owner?.id || null,
          vehicle_reg_no: reg,
          due_date: dueDate,
          href: `/dashboard/maintenance`,
        },
      })
    }
  })

  // 3. Maintenance Tasks Due (by Date <= 15d or Mileage <= 500 Km)
  ;(maintRes.data || []).forEach((task: any) => {
    const veh = Array.isArray(task.vehicle) ? task.vehicle[0] : task.vehicle
    const currKm = Number(veh?.current_mileage || 0)
    const schedKm = Number(task.scheduled_mileage || 0)
    const dateDue = Boolean(task.scheduled_date && task.scheduled_date <= d15Future)
    const kmDue = Boolean(schedKm > 0 && currKm >= schedKm - 500)
    if (!dateDue && !kmDue) return

    const dueDate = task.scheduled_date || todayStr
    const isOverdue = (task.scheduled_date && task.scheduled_date < todayStr) || (schedKm > 0 && currKm >= schedKm)
    const reg = veh?.registration_number || veh?.vehicle_name || 'Vehicle'

    addCandidate({
      reminder_number: `REM-MT-${task.task_number || task.id.slice(0, 8)}`,
      reminder_type: 'maintenance_due',
      entity_type: 'maintenance_task',
      entity_id: task.id,
      title: `Maintenance Due (${reg}): ${task.title}`,
      message: `Scheduled maintenance task ${task.task_number} for ${veh?.vehicle_name || reg} (${
        kmDue ? `${currKm.toLocaleString()} / ${schedKm.toLocaleString()} Km` : `Due: ${dueDate}`
      }).`,
      priority: isOverdue ? 'high' : 'normal',
      due_at: `${dueDate}T09:00:00.000Z`,
      status: isOverdue ? 'overdue' : dueDate === todayStr ? 'due' : 'pending',
      source: 'system',
      dedupe_key: `maintenance_task_due:${task.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: 'Fleet Workshop',
        contact_phone: veh?.owner_contact_phone || '',
        vehicle_reg_no: reg,
        due_date: dueDate,
        href: `/dashboard/maintenance`,
      },
    })
  })

  // 4. User Agreements Expiring within 15 days
  ;(userAgrRes.data || []).forEach((ra: any) => {
    const endDate = ra.rental_end_at ? String(ra.rental_end_at).slice(0, 10) : ''
    if (!endDate || endDate > d15Future) return

    const customer = Array.isArray(ra.customer) ? ra.customer[0] : ra.customer
    const vehSnap = ra.vehicle_snapshot || {}
    const reg = vehSnap.registration_number || 'Vehicle'
    const isOverdue = endDate < todayStr
    const isUrgent = endDate <= d7Future

    addCandidate({
      reminder_number: `REM-UAG-${ra.agreement_number}`,
      reminder_type: 'user_agreement_expiry',
      entity_type: 'rental_agreement',
      entity_id: ra.id,
      title: `User Agreement Expiry: ${ra.agreement_number}`,
      message: `Customer rental agreement ${ra.agreement_number} (${customer?.full_name || 'Customer'} • ${reg}) ends on ${endDate}.`,
      priority: isOverdue ? 'critical' : isUrgent ? 'high' : 'normal',
      due_at: `${endDate}T09:00:00.000Z`,
      status: isOverdue ? 'overdue' : endDate === todayStr ? 'due' : 'pending',
      source: 'system',
      dedupe_key: `user_agreement_expiry:${ra.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: customer?.full_name || 'Customer',
        contact_phone: customer?.whatsapp || customer?.mobile || '',
        recipient_type: 'customer',
        recipient_id: customer?.id || null,
        vehicle_reg_no: reg,
        due_date: endDate,
        href: `/dashboard/agreements/${ra.id}/preview`,
      },
    })
  })

  // 5. Owner Agreements Expiring within 15 days
  ;(ownerAgrRes.data || []).forEach((oag: any) => {
    const endDate = oag.agreement_end_date
    if (!endDate || endDate > d15Future) return

    const owner = Array.isArray(oag.owner) ? oag.owner[0] : oag.owner
    const isOverdue = endDate < todayStr
    const isUrgent = endDate <= d7Future

    addCandidate({
      reminder_number: `REM-OAG-${oag.agreement_number}`,
      reminder_type: 'owner_agreement_expiry',
      entity_type: 'owner_agreement',
      entity_id: oag.id,
      title: `Owner Agreement Expiry: ${oag.agreement_number}`,
      message: `Owner Agreement ${oag.agreement_number} for partner ${owner?.full_name || 'Vehicle Owner'} expires on ${endDate}.`,
      priority: isOverdue ? 'critical' : isUrgent ? 'high' : 'normal',
      due_at: `${endDate}T09:00:00.000Z`,
      status: isOverdue ? 'overdue' : endDate === todayStr ? 'due' : 'pending',
      source: 'system',
      dedupe_key: `owner_agreement_expiry:${oag.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: owner?.full_name || 'Vehicle Owner',
        contact_phone: owner?.whatsapp || owner?.mobile || '',
        recipient_type: 'owner',
        recipient_id: owner?.id || null,
        due_date: endDate,
        href: `/dashboard/agreements/owner/${oag.id}`,
      },
    })
  })

  // 6. CRM Lead Follow-ups
  ;(leadsRes.data || []).forEach((lead: any) => {
    if (!lead.follow_up_date) return
    const isOverdue = lead.follow_up_date < todayStr

    addCandidate({
      reminder_number: `REM-LEAD-${lead.lead_number}`,
      reminder_type: 'lead_followup',
      entity_type: 'lead',
      entity_id: lead.id,
      title: `Lead Follow-up: ${lead.lead_number} (${lead.prospect_name || 'Prospect'})`,
      message: `Scheduled CRM follow-up for enquiry ${lead.lead_number} (Due: ${lead.follow_up_date}).`,
      priority: isOverdue ? 'high' : 'normal',
      due_at: `${lead.follow_up_date}T09:00:00.000Z`,
      status: isOverdue ? 'overdue' : lead.follow_up_date === todayStr ? 'due' : 'pending',
      source: 'system',
      dedupe_key: `lead_followup:${lead.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: lead.prospect_name || 'Lead',
        contact_phone: lead.whatsapp || lead.mobile || '',
        recipient_type: 'lead',
        recipient_id: lead.id,
        due_date: lead.follow_up_date,
        href: `/dashboard/leads`,
      },
    })
  })

  // 7. Owner Settlement Payouts Due
  ;(payoutsRes.data || []).forEach((payout: any) => {
    const owner = Array.isArray(payout.owner) ? payout.owner[0] : payout.owner
    const isOverdue = payout.period_end && payout.period_end < todayStr
    const amountStr = `LKR ${Number(payout.net_payout || 0).toLocaleString()}`

    addCandidate({
      reminder_number: `REM-SET-${payout.payout_number}`,
      reminder_type: 'owner_payout_due',
      entity_type: 'owner_payout',
      entity_id: payout.id,
      title: `Owner Payout Due: ${payout.payout_number}`,
      message: `Pending payout of ${amountStr} for owner ${owner?.full_name || 'Partner'}.`,
      priority: isOverdue ? 'high' : 'normal',
      due_at: `${payout.period_end || todayStr}T00:00:00.000Z`,
      status: isOverdue ? 'overdue' : 'pending',
      source: 'system',
      dedupe_key: `owner_payout_due:${payout.id}`,
      snoozed_until: null,
      metadata: {
        contact_name: owner?.full_name || 'Vehicle Owner',
        contact_phone: owner?.whatsapp || owner?.mobile || '',
        recipient_type: 'owner',
        recipient_id: owner?.id || null,
        amount: amountStr,
        due_date: payout.period_end,
        href: `/dashboard/fleet/owners`,
      },
    })
  })

  // 8. Fuel Efficiency Anomalies
  ;(fuelRes.data || []).forEach((fuelLog: any) => {
    const veh = Array.isArray(fuelLog.vehicle) ? fuelLog.vehicle[0] : fuelLog.vehicle
    addCandidate({
      reminder_number: `REM-FUEL-${fuelLog.id.slice(0, 8)}`,
      reminder_type: 'fuel_efficiency_alert',
      entity_type: 'fuel_log',
      entity_id: fuelLog.id,
      title: `Fuel Efficiency Anomaly: ${veh?.vehicle_name || 'Vehicle'}`,
      message: `Low efficiency detected (${fuelLog.km_per_liter} KM/L) on ${fuelLog.log_date} for ${veh?.registration_number || 'vehicle'}.`,
      priority: 'high',
      due_at: `${fuelLog.log_date}T00:00:00.000Z`,
      status: 'pending',
      source: 'system',
      dedupe_key: `fuel_efficiency_alert:${fuelLog.id}`,
      snoozed_until: null,
      metadata: {
        vehicle_reg_no: veh?.registration_number || '',
        href: `/dashboard/fleet/fuel`,
      },
    })
  })

  // 9. Critical AI Management Insights
  ;(insightsRes.data || []).forEach((insight: any) => {
    addCandidate({
      reminder_number: `REM-${insight.insight_number || insight.id.slice(0, 8)}`,
      reminder_type: 'ai_critical_alert',
      entity_type: 'ai_insight',
      entity_id: insight.id,
      title: `Critical Management Insight: ${insight.title}`,
      message: insight.summary,
      priority: 'critical',
      due_at: `${todayStr}T00:00:00.000Z`,
      status: 'pending',
      source: 'system',
      dedupe_key: `ai_critical_insight:${insight.id}`,
      snoozed_until: null,
      metadata: {
        href: `/dashboard/ai-tools`,
      },
    })
  })

  if (candidates.length > 0) {
    await supabase.from('reminders').upsert(candidates, { onConflict: 'dedupe_key' })
  }

  return { success: true, syncedCount: candidates.length }
}
