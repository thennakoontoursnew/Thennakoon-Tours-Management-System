'use server'

import { createClient } from '@/lib/supabase/server'

export type UpcomingTaskCategory =
  | 'handover'
  | 'return'
  | 'payment'
  | 'agreement'
  | 'lead'
  | 'maintenance'

export type UpcomingTaskUrgency = 'critical' | 'urgent' | 'soon' | 'upcoming'

export interface UpcomingTaskItem {
  id: string
  category: UpcomingTaskCategory
  urgency: UpcomingTaskUrgency
  title: string
  subtitle: string
  dueDate: string | null
  dueLabel: string
  metaBadge?: string
  actionLabel: string
  actionHref: string
}

export interface UpcomingTasksCounts {
  total: number
  critical: number
  urgent: number
  soon: number
  upcoming: number
  urgentOrCritical: number
  handover: number
  return: number
  payment: number
  agreement: number
  lead: number
  maintenance: number
}

export interface UpcomingTasksResult {
  tasks: UpcomingTaskItem[]
  counts: UpcomingTasksCounts
  todayColombo: string
  generatedAt: string
}

const COLOMBO_TIMEZONE = 'Asia/Colombo'

function getColomboTodayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COLOMBO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function toColomboYmd(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed
  }
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COLOMBO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed)
}

function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const [ty, tm, td] = targetYmd.split('-').map(Number)
  const [by, bm, bd] = baseYmd.split('-').map(Number)
  const targetMs = Date.UTC(ty, tm - 1, td)
  const baseMs = Date.UTC(by, bm - 1, bd)
  return Math.round((targetMs - baseMs) / 86_400_000)
}

function formatMoney(currency: string | null | undefined, amount: number): string {
  const cur = currency || 'LKR'
  return `${cur} ${Math.round(amount).toLocaleString('en-US')}`
}

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

function emptyResult(todayColombo: string): UpcomingTasksResult {
  return {
    tasks: [],
    counts: {
      total: 0,
      critical: 0,
      urgent: 0,
      soon: 0,
      upcoming: 0,
      urgentOrCritical: 0,
      handover: 0,
      return: 0,
      payment: 0,
      agreement: 0,
      lead: 0,
      maintenance: 0,
    },
    todayColombo,
    generatedAt: new Date().toISOString(),
  }
}

interface BookingVehicleRow {
  vehicle:
    | { vehicle_name: string | null; registration_number: string | null }
    | { vehicle_name: string | null; registration_number: string | null }[]
    | null
}

interface BookingRow {
  id: string
  booking_number: string | null
  status: string | null
  rental_start_at: string | null
  rental_end_at: string | null
  actual_pickup_at: string | null
  actual_return_at: string | null
  pickup_location: string | null
  dropoff_location: string | null
  customer: { full_name: string | null; mobile: string | null } | { full_name: string | null; mobile: string | null }[] | null
  booking_vehicles: BookingVehicleRow[] | null
}

interface InspectionRow {
  booking_id: string | null
  inspection_type: string | null
  status: string | null
}

interface InvoiceRow {
  id: string
  invoice_number: string | null
  status: string | null
  due_date: string | null
  invoice_date: string | null
  currency: string | null
  balance_due: number | null
  customer: { full_name: string | null } | { full_name: string | null }[] | null
}

interface RentalAgreementRow {
  id: string
  agreement_number: string | null
  status: string | null
  rental_end_at: string | null
  is_extended: boolean | null
  customer: { full_name: string | null } | { full_name: string | null }[] | null
  booking: { booking_number: string | null } | { booking_number: string | null }[] | null
}

interface OwnerAgreementRow {
  id: string
  agreement_number: string | null
  status: string | null
  agreement_end_date: string | null
  is_extended: boolean | null
  vehicle_owner:
    | { full_name: string | null; company_name: string | null }
    | { full_name: string | null; company_name: string | null }[]
    | null
}

interface CrmLeadRow {
  id: string
  lead_number: string | null
  prospect_name: string | null
  mobile: string | null
  source: string | null
  interested_vehicle_name: string | null
  status: string | null
  priority: string | null
  follow_up_date: string | null
  pickup_date: string | null
}

interface MaintenanceTaskRow {
  id: string
  task_number: string | null
  vehicle_id: string | null
  title: string | null
  task_type: string | null
  priority: string | null
  status: string | null
  scheduled_date: string | null
  scheduled_mileage: number | null
  vehicle:
    | { vehicle_name: string | null; registration_number: string | null; current_mileage: number | null }
    | { vehicle_name: string | null; registration_number: string | null; current_mileage: number | null }[]
    | null
}

interface VehicleComplianceRow {
  id: string
  vehicle_name: string | null
  registration_number: string | null
  next_service_date: string | null
  service_due_mileage: number | null
  current_mileage: number | null
  insurance_expiry: string | null
  revenue_license_expiry: string | null
}

function classifyDays(
  days: number,
  labels: { overduePrefix: string; todayLabel: string; tomorrowLabel: string; futurePrefix: string }
): { urgency: UpcomingTaskUrgency; dueLabel: string } {
  if (days < 0) {
    return {
      urgency: 'critical',
      dueLabel: `${labels.overduePrefix} ${Math.abs(days)}d`,
    }
  }
  if (days === 0) {
    return {
      urgency: 'urgent',
      dueLabel: labels.todayLabel,
    }
  }
  if (days <= 2) {
    return {
      urgency: 'soon',
      dueLabel: days === 1 ? labels.tomorrowLabel : `${labels.futurePrefix} ${days}d`,
    }
  }
  return {
    urgency: 'upcoming',
    dueLabel: `${labels.futurePrefix} ${days}d`,
  }
}

export async function getUpcomingActionTasks(): Promise<UpcomingTasksResult> {
  const today = getColomboTodayYmd()

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return emptyResult(today)
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const role = profile?.role ?? 'viewer'
    const staffRoles = new Set(['owner', 'admin', 'manager', 'booking_staff', 'finance_staff', 'viewer'])
    if (!staffRoles.has(role)) {
      return emptyResult(today)
    }

    const canSeeFinance = ['owner', 'admin', 'manager', 'booking_staff', 'finance_staff', 'viewer'].includes(role)
    const canSeeCrm = ['owner', 'admin', 'manager', 'booking_staff', 'viewer'].includes(role)

    const [
      bookingsRes,
      inspectionsRes,
      invoicesRes,
      rentalAgreementsRes,
      ownerAgreementsRes,
      leadsRes,
      maintenanceRes,
      vehiclesRes,
    ] = await Promise.all([
      supabase
        .from('bookings')
        .select(
          'id, booking_number, status, rental_start_at, rental_end_at, actual_pickup_at, actual_return_at, pickup_location, dropoff_location, customer:customers(full_name, mobile), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))'
        )
        .eq('is_archived', false)
        .in('status', ['pending', 'confirmed', 'ready', 'in_progress', 'on_trip', 'returned'])
        .limit(100),
      supabase
        .from('vehicle_inspections')
        .select('booking_id, inspection_type, status')
        .in('inspection_type', ['pre_handover', 'return'])
        .limit(200),
      canSeeFinance
        ? supabase
            .from('invoices')
            .select('id, invoice_number, status, due_date, invoice_date, currency, balance_due, customer:customers(full_name)')
            .eq('is_archived', false)
            .gt('balance_due', 0)
            .in('status', ['issued', 'partially_paid', 'overdue', 'unpaid', 'draft'])
            .limit(100)
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('rental_agreements')
        .select('id, agreement_number, status, rental_end_at, is_extended, customer:customers(full_name), booking:bookings(booking_number)')
        .in('status', ['active', 'signed'])
        .limit(100),
      supabase
        .from('owner_agreements')
        .select('id, agreement_number, status, agreement_end_date, is_extended, vehicle_owner:vehicle_owners(full_name, company_name)')
        .eq('is_archived', false)
        .in('status', ['active', 'signed'])
        .limit(100),
      canSeeCrm
        ? supabase
            .from('crm_leads')
            .select('id, lead_number, prospect_name, mobile, source, interested_vehicle_name, status, priority, follow_up_date, pickup_date')
            .not('status', 'in', '("won","lost","converted","archived")')
            .limit(100)
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('maintenance_tasks')
        .select(
          'id, task_number, vehicle_id, title, task_type, priority, status, scheduled_date, scheduled_mileage, vehicle:vehicles(vehicle_name, registration_number, current_mileage)'
        )
        .in('status', ['pending', 'scheduled', 'in_progress', 'overdue'])
        .limit(100),
      supabase
        .from('vehicles')
        .select('id, vehicle_name, registration_number, next_service_date, service_due_mileage, current_mileage, insurance_expiry, revenue_license_expiry')
        .eq('is_archived', false)
        .limit(100),
    ])

    const tasks: UpcomingTaskItem[] = []

    const inspectionsByBooking = new Map<string, Set<string>>()
    for (const row of ((inspectionsRes.data ?? []) as InspectionRow[])) {
      if (!row.booking_id || !row.inspection_type) continue
      const set = inspectionsByBooking.get(row.booking_id) ?? new Set<string>()
      set.add(row.inspection_type)
      inspectionsByBooking.set(row.booking_id, set)
    }

    // 1 & 2. Bookings: Handovers & Returns
    for (const booking of ((bookingsRes.data ?? []) as BookingRow[])) {
      const customer = unwrapSingle(booking.customer)
      const customerName = customer?.full_name || 'Walk-in / Customer'
      const firstVehicleRow = booking.booking_vehicles?.[0]
      const vehicle = unwrapSingle(firstVehicleRow?.vehicle)
      const vehicleLabel = vehicle
        ? `${vehicle.registration_number || ''} ${vehicle.vehicle_name || ''}`.trim()
        : 'Vehicle Unassigned'
      const bookingCode = booking.booking_number || booking.id.slice(0, 8)
      const status = booking.status || ''
      const completedInspections = inspectionsByBooking.get(booking.id)

      if (['pending', 'confirmed', 'ready'].includes(status) && !booking.actual_pickup_at) {
        const startYmd = toColomboYmd(booking.rental_start_at)
        if (startYmd) {
          const days = diffDaysYmd(startYmd, today)
          if (days <= 7) {
            const { urgency, dueLabel } = classifyDays(days, {
              overduePrefix: 'Handover Overdue',
              todayLabel: 'Handover Today',
              tomorrowLabel: 'Handover Tomorrow',
              futurePrefix: 'Handover in',
            })
            const hasPreHandover = completedInspections?.has('pre_handover') ?? false
            tasks.push({
              id: `handover-${booking.id}`,
              category: 'handover',
              urgency,
              title: `Handover: ${bookingCode} — ${customerName}`,
              subtitle: `${vehicleLabel}${booking.pickup_location ? ` · Pickup: ${booking.pickup_location}` : ''}${!hasPreHandover ? ' · Pre-handover check pending' : ''}`,
              dueDate: startYmd,
              dueLabel,
              metaBadge: status.toUpperCase(),
              actionLabel: 'Complete Handover',
              actionHref: `/dashboard/bookings/${booking.id}`,
            })
          }
        }
      }

      if (['in_progress', 'on_trip'].includes(status) && !booking.actual_return_at) {
        const endYmd = toColomboYmd(booking.rental_end_at)
        if (endYmd) {
          const days = diffDaysYmd(endYmd, today)
          if (days <= 7) {
            const { urgency, dueLabel } = classifyDays(days, {
              overduePrefix: 'Return Overdue',
              todayLabel: 'Return Due Today',
              tomorrowLabel: 'Return Tomorrow',
              futurePrefix: 'Return in',
            })
            tasks.push({
              id: `return-${booking.id}`,
              category: 'return',
              urgency,
              title: `Return Due: ${bookingCode} — ${customerName}`,
              subtitle: `${vehicleLabel}${booking.dropoff_location ? ` · Drop-off: ${booking.dropoff_location}` : ''}`,
              dueDate: endYmd,
              dueLabel,
              metaBadge: status.replace('_', ' ').toUpperCase(),
              actionLabel: 'Record Return',
              actionHref: `/dashboard/bookings/${booking.id}`,
            })
          }
        }
      }
    }

    // 3. Unpaid / Partially Paid Invoices
    for (const inv of ((invoicesRes.data ?? []) as InvoiceRow[])) {
      const balance = Number(inv.balance_due ?? 0)
      if (balance <= 0) continue

      const status = inv.status || 'issued'
      const dueYmd = toColomboYmd(inv.due_date) || toColomboYmd(inv.invoice_date)
      const days = dueYmd ? diffDaysYmd(dueYmd, today) : null

      // Skip far-future drafts (>7 days out) to avoid noisy unpaid alerts on tentative drafts
      if (status === 'draft' && (days === null || days > 7)) {
        continue
      }

      let urgency: UpcomingTaskUrgency = 'upcoming'
      let dueLabel = dueYmd ? `Due ${dueYmd}` : 'Payment Pending'

      if (status === 'overdue' || (days !== null && days < 0)) {
        urgency = 'critical'
        dueLabel = days !== null && days < 0 ? `Overdue ${Math.abs(days)}d` : 'Overdue'
      } else if (days === 0) {
        urgency = 'urgent'
        dueLabel = 'Payment Due Today'
      } else if (days !== null && days <= 7) {
        urgency = days <= 2 ? 'soon' : 'upcoming'
        dueLabel = days === 1 ? 'Due Tomorrow' : `Due in ${days}d`
      }

      const customer = unwrapSingle(inv.customer)
      const customerName = customer?.full_name || 'Customer'
      const invCode = inv.invoice_number || inv.id.slice(0, 8)

      tasks.push({
        id: `invoice-${inv.id}`,
        category: 'payment',
        urgency,
        title: `Payment Pending: ${invCode} — ${customerName}`,
        subtitle: `Balance ${formatMoney(inv.currency, balance)} · Status: ${status.replace('_', ' ')}`,
        dueDate: dueYmd,
        dueLabel,
        metaBadge: formatMoney(inv.currency, balance),
        actionLabel: status === 'draft' ? 'Review Invoice' : 'Record Payment',
        actionHref: `/dashboard/invoices/${inv.id}`,
      })
    }

    // 4a. User Rental Agreements Expiring Soon (<= 7 days)
    for (const ag of ((rentalAgreementsRes.data ?? []) as RentalAgreementRow[])) {
      const endYmd = toColomboYmd(ag.rental_end_at)
      if (!endYmd) continue
      const days = diffDaysYmd(endYmd, today)
      if (days > 7) continue

      const { urgency, dueLabel } = classifyDays(days, {
        overduePrefix: 'Expired',
        todayLabel: 'Expires Today',
        tomorrowLabel: 'Expires Tomorrow',
        futurePrefix: 'Expires in',
      })
      const customer = unwrapSingle(ag.customer)
      const booking = unwrapSingle(ag.booking)
      const agCode = ag.agreement_number || ag.id.slice(0, 8)

      tasks.push({
        id: `agreement-${ag.id}`,
        category: 'agreement',
        urgency,
        title: `Rental Agreement: ${agCode} — ${customer?.full_name || 'Lessee'}`,
        subtitle: `${booking?.booking_number ? `Booking ${booking.booking_number} · ` : ''}End date ${endYmd}`,
        dueDate: endYmd,
        dueLabel,
        metaBadge: ag.is_extended ? 'EXTENDED' : 'EXPIRING',
        actionLabel: 'Extend Agreement',
        actionHref: `/dashboard/agreements/${ag.id}/preview`,
      })
    }

    // 4b. Owner Agreements Expiring Soon (<= 7 days)
    for (const oa of ((ownerAgreementsRes.data ?? []) as OwnerAgreementRow[])) {
      const endYmd = toColomboYmd(oa.agreement_end_date)
      if (!endYmd) continue
      const days = diffDaysYmd(endYmd, today)
      if (days > 7) continue

      const { urgency, dueLabel } = classifyDays(days, {
        overduePrefix: 'Expired',
        todayLabel: 'Expires Today',
        tomorrowLabel: 'Expires Tomorrow',
        futurePrefix: 'Expires in',
      })
      const owner = unwrapSingle(oa.vehicle_owner)
      const ownerLabel = owner?.company_name || owner?.full_name || 'Vehicle Owner'
      const oaCode = oa.agreement_number || oa.id.slice(0, 8)

      tasks.push({
        id: `owner-agreement-${oa.id}`,
        category: 'agreement',
        urgency,
        title: `Owner Agreement: ${oaCode} — ${ownerLabel}`,
        subtitle: `Fleet owner contract ends ${endYmd}`,
        dueDate: endYmd,
        dueLabel,
        metaBadge: 'OWNER AGREEMENT',
        actionLabel: 'Review Agreement',
        actionHref: `/dashboard/agreements/owner/${oa.id}`,
      })
    }

    // 5. CRM Leads Needing Follow-Up
    for (const lead of ((leadsRes.data ?? []) as CrmLeadRow[])) {
      const followUpYmd = toColomboYmd(lead.follow_up_date)
      const pickupYmd = toColomboYmd(lead.pickup_date)
      const targetYmd = followUpYmd || pickupYmd
      const days = targetYmd ? diffDaysYmd(targetYmd, today) : null

      if (followUpYmd && days !== null && days > 7) {
        continue
      }

      let urgency: UpcomingTaskUrgency = 'soon'
      let dueLabel = 'Follow-up Required'

      if (followUpYmd && days !== null) {
        const classified = classifyDays(days, {
          overduePrefix: 'Follow-up Overdue',
          todayLabel: 'Follow-up Today',
          tomorrowLabel: 'Follow-up Tomorrow',
          futurePrefix: 'Follow-up in',
        })
        urgency = classified.urgency
        dueLabel = classified.dueLabel
      } else if (lead.priority === 'urgent' || lead.priority === 'high' || lead.status === 'new') {
        urgency = 'urgent'
        dueLabel = lead.status === 'new' ? 'New Enquiry — Contact Now' : 'High-Priority Follow-up'
      }

      const leadCode = lead.lead_number || lead.id.slice(0, 8)
      const statusLabel = (lead.status || 'new').replace('_', ' ')

      tasks.push({
        id: `lead-${lead.id}`,
        category: 'lead',
        urgency,
        title: `Lead Follow-Up: ${lead.prospect_name || leadCode}`,
        subtitle: `${leadCode} · ${statusLabel}${lead.interested_vehicle_name ? ` · ${lead.interested_vehicle_name}` : ''}${lead.mobile ? ` · ${lead.mobile}` : ''}`,
        dueDate: targetYmd,
        dueLabel,
        metaBadge: statusLabel.toUpperCase(),
        actionLabel: 'Follow Up Lead',
        actionHref: '/dashboard/leads',
      })
    }

    // 6a. Maintenance Tasks Scheduled / In Progress / Due Soon
    const vehiclesWithOpenTask = new Set<string>()
    for (const mt of ((maintenanceRes.data ?? []) as MaintenanceTaskRow[])) {
      if (mt.vehicle_id) {
        vehiclesWithOpenTask.add(mt.vehicle_id)
      }
      const veh = unwrapSingle(mt.vehicle)
      const schedYmd = toColomboYmd(mt.scheduled_date)
      const days = schedYmd ? diffDaysYmd(schedYmd, today) : null

      if (days !== null && days > 7 && mt.status !== 'in_progress' && mt.status !== 'overdue') {
        continue
      }

      let urgency: UpcomingTaskUrgency = 'upcoming'
      let dueLabel = 'Scheduled'

      if (mt.status === 'overdue' || (days !== null && days < 0)) {
        urgency = mt.status === 'in_progress' ? 'urgent' : 'critical'
        dueLabel =
          mt.status === 'in_progress'
            ? `In Progress (Started ${schedYmd})`
            : days !== null && days < 0
              ? `Overdue ${Math.abs(days)}d`
              : 'Overdue'
      } else if (mt.status === 'in_progress') {
        urgency = 'urgent'
        dueLabel = schedYmd ? `In Progress · ${schedYmd}` : 'In Progress'
      } else if (days === 0) {
        urgency = 'urgent'
        dueLabel = 'Scheduled Today'
      } else if (days !== null && days <= 7) {
        urgency = days <= 2 ? 'soon' : 'upcoming'
        dueLabel = days === 1 ? 'Due Tomorrow' : `In ${days}d`
      } else if (mt.priority === 'urgent' || mt.priority === 'high') {
        urgency = 'urgent'
        dueLabel = 'High Priority'
      }

      const taskCode = mt.task_number || mt.id.slice(0, 8)
      const vehLabel = veh
        ? `${veh.registration_number || ''} ${veh.vehicle_name || ''}`.trim()
        : 'Fleet Vehicle'

      tasks.push({
        id: `maint-${mt.id}`,
        category: 'maintenance',
        urgency,
        title: `Maintenance: ${mt.title || mt.task_type || taskCode}`,
        subtitle: `${taskCode} · ${vehLabel}`,
        dueDate: schedYmd,
        dueLabel,
        metaBadge: (mt.status || 'scheduled').replace('_', ' ').toUpperCase(),
        actionLabel: 'View Maintenance',
        actionHref: '/dashboard/maintenance',
      })
    }

    // 6b. Vehicle Service / Compliance Expiries within 7 days (not already covered by an open maintenance task for service)
    for (const veh of ((vehiclesRes.data ?? []) as VehicleComplianceRow[])) {
      const vehLabel = `${veh.registration_number || ''} ${veh.vehicle_name || ''}`.trim() || 'Vehicle'

      const serviceYmd = toColomboYmd(veh.next_service_date)
      if (serviceYmd && !vehiclesWithOpenTask.has(veh.id)) {
        const days = diffDaysYmd(serviceYmd, today)
        if (days <= 7) {
          const { urgency, dueLabel } = classifyDays(days, {
            overduePrefix: 'Service Overdue',
            todayLabel: 'Service Due Today',
            tomorrowLabel: 'Service Tomorrow',
            futurePrefix: 'Service in',
          })
          tasks.push({
            id: `veh-service-${veh.id}`,
            category: 'maintenance',
            urgency,
            title: `Vehicle Service Due: ${vehLabel}`,
            subtitle: `Next service date ${serviceYmd}`,
            dueDate: serviceYmd,
            dueLabel,
            metaBadge: 'SERVICE DUE',
            actionLabel: 'Schedule Service',
            actionHref: '/dashboard/maintenance',
          })
        }
      } else if (
        veh.service_due_mileage !== null &&
        veh.current_mileage !== null &&
        !vehiclesWithOpenTask.has(veh.id)
      ) {
        const remainingKm = veh.service_due_mileage - veh.current_mileage
        if (remainingKm <= 500) {
          tasks.push({
            id: `veh-km-${veh.id}`,
            category: 'maintenance',
            urgency: remainingKm <= 0 ? 'critical' : 'soon',
            title: `Mileage Service Due: ${vehLabel}`,
            subtitle: `Current ${veh.current_mileage.toLocaleString()} km / Due ${veh.service_due_mileage.toLocaleString()} km`,
            dueDate: today,
            dueLabel: remainingKm <= 0 ? `Overdue ${Math.abs(remainingKm)} km` : `${remainingKm} km left`,
            metaBadge: 'MILEAGE DUE',
            actionLabel: 'Schedule Service',
            actionHref: '/dashboard/maintenance',
          })
        }
      }

      const complianceChecks: Array<{ key: string; label: string; ymd: string | null }> = [
        { key: 'insurance', label: 'Insurance Expiry', ymd: toColomboYmd(veh.insurance_expiry) },
        { key: 'license', label: 'Revenue License Expiry', ymd: toColomboYmd(veh.revenue_license_expiry) },
      ]

      for (const check of complianceChecks) {
        if (!check.ymd) continue
        const days = diffDaysYmd(check.ymd, today)
        if (days > 7) continue
        const { urgency, dueLabel } = classifyDays(days, {
          overduePrefix: 'Expired',
          todayLabel: 'Expires Today',
          tomorrowLabel: 'Expires Tomorrow',
          futurePrefix: 'Expires in',
        })
        tasks.push({
          id: `veh-${check.key}-${veh.id}`,
          category: 'maintenance',
          urgency,
          title: `${check.label}: ${vehLabel}`,
          subtitle: `Renewal date ${check.ymd}`,
          dueDate: check.ymd,
          dueLabel,
          metaBadge: check.key.toUpperCase(),
          actionLabel: 'View Vehicle',
          actionHref: `/dashboard/vehicles/${veh.id}`,
        })
      }
    }

    const urgencyRank: Record<UpcomingTaskUrgency, number> = {
      critical: 0,
      urgent: 1,
      soon: 2,
      upcoming: 3,
    }
    const categoryRank: Record<UpcomingTaskCategory, number> = {
      handover: 0,
      return: 1,
      payment: 2,
      agreement: 3,
      lead: 4,
      maintenance: 5,
    }

    tasks.sort((a, b) => {
      const urgDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency]
      if (urgDiff !== 0) return urgDiff
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate)
      }
      if (a.dueDate && !b.dueDate) return -1
      if (!a.dueDate && b.dueDate) return 1
      return categoryRank[a.category] - categoryRank[b.category]
    })

    const counts: UpcomingTasksCounts = {
      total: tasks.length,
      critical: tasks.filter((t) => t.urgency === 'critical').length,
      urgent: tasks.filter((t) => t.urgency === 'urgent').length,
      soon: tasks.filter((t) => t.urgency === 'soon').length,
      upcoming: tasks.filter((t) => t.urgency === 'upcoming').length,
      urgentOrCritical: tasks.filter((t) => t.urgency === 'critical' || t.urgency === 'urgent').length,
      handover: tasks.filter((t) => t.category === 'handover').length,
      return: tasks.filter((t) => t.category === 'return').length,
      payment: tasks.filter((t) => t.category === 'payment').length,
      agreement: tasks.filter((t) => t.category === 'agreement').length,
      lead: tasks.filter((t) => t.category === 'lead').length,
      maintenance: tasks.filter((t) => t.category === 'maintenance').length,
    }

    return {
      tasks,
      counts,
      todayColombo: today,
      generatedAt: new Date().toISOString(),
    }
  } catch (error) {
    console.error('Error aggregating upcoming action tasks:', error)
    return emptyResult(today)
  }
}
