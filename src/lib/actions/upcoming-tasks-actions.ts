'use server'

import { createClient } from '@/lib/supabase/server'
import {
  FLEET_ALERT_DATE_WINDOW_DAYS,
  FLEET_ALERT_MILEAGE_WINDOW_KM,
  resolveVehicleAlertTarget,
  type OwnerAgreementResponsibilityRow,
} from '@/lib/fleet/fleet-alerts-utils'
import type { SendFleetWhatsAppAlertInput } from '@/lib/actions/whatsapp-actions'
import type { FleetAlertCategory } from '@/lib/utils/whatsapp'
import { isOwnerRole } from '@/lib/auth/owner-guard'

export type UpcomingTaskCategory =
  | 'approval'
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
  whatsappAlert?: SendFleetWhatsAppAlertInput
}

export interface UpcomingTasksCounts {
  total: number
  critical: number
  urgent: number
  soon: number
  upcoming: number
  urgentOrCritical: number
  approval: number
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
      approval: 0,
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
  vehicle_owner_id: string | null
  status: string | null
  agreement_end_date: string | null
  is_extended: boolean | null
  maintenance_responsibility: string | null
  insurance_responsibility: string | null
  repair_responsibility: string | null
  license_document_responsibility: string | null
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

interface VehicleOwnerContactRow {
  id: string
  full_name: string | null
  mobile: string | null
  whatsapp: string | null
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
    | {
        id: string
        vehicle_name: string | null
        registration_number: string | null
        current_mileage: number | null
        ownership_type: string | null
        vehicle_owner_id: string | null
        owner_contact_name: string | null
        owner_contact_phone: string | null
        owner: VehicleOwnerContactRow | VehicleOwnerContactRow[] | null
      }
    | {
        id: string
        vehicle_name: string | null
        registration_number: string | null
        current_mileage: number | null
        ownership_type: string | null
        vehicle_owner_id: string | null
        owner_contact_name: string | null
        owner_contact_phone: string | null
        owner: VehicleOwnerContactRow | VehicleOwnerContactRow[] | null
      }[]
    | null
}

interface VehicleComplianceRow {
  id: string
  vehicle_name: string | null
  registration_number: string | null
  ownership_type: string | null
  vehicle_owner_id: string | null
  owner_contact_name: string | null
  owner_contact_phone: string | null
  next_service_date: string | null
  service_due_mileage: number | null
  current_mileage: number | null
  insurance_expiry: string | null
  revenue_license_expiry: string | null
  emission_test_expiry: string | null
  owner: VehicleOwnerContactRow | VehicleOwnerContactRow[] | null
}

interface CompanyContactRow {
  company_name: string | null
  fleet_manager_whatsapp: string | null
  whatsapp_number: string | null
  phone_primary: string | null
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
  if (days <= 7) {
    return {
      urgency: days <= 2 ? 'urgent' : 'soon',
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
      .select('role, is_active')
      .eq('id', user.id)
      .maybeSingle()

    const role = profile?.role ?? 'viewer'
    const callerIsOwner = isOwnerRole({ role: profile?.role, is_active: profile?.is_active })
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
      companyRes,
      approvalsRes,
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
        .select(
          'id, agreement_number, vehicle_owner_id, status, agreement_end_date, is_extended, maintenance_responsibility, insurance_responsibility, repair_responsibility, license_document_responsibility, vehicle_owner:vehicle_owners(full_name, company_name)'
        )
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
          'id, task_number, vehicle_id, title, task_type, priority, status, scheduled_date, scheduled_mileage, vehicle:vehicles(id, vehicle_name, registration_number, current_mileage, ownership_type, vehicle_owner_id, owner_contact_name, owner_contact_phone, owner:vehicle_owners(id, full_name, mobile, whatsapp))'
        )
        .in('status', ['pending', 'scheduled', 'in_progress', 'overdue'])
        .limit(100),
      supabase
        .from('vehicles')
        .select(
          'id, vehicle_name, registration_number, ownership_type, vehicle_owner_id, owner_contact_name, owner_contact_phone, next_service_date, service_due_mileage, current_mileage, insurance_expiry, revenue_license_expiry, emission_test_expiry, owner:vehicle_owners(id, full_name, mobile, whatsapp)'
        )
        .eq('is_archived', false)
        .limit(100),
      supabase
        .from('company_settings')
        .select('company_name, fleet_manager_whatsapp, whatsapp_number, phone_primary')
        .limit(1)
        .maybeSingle(),
      callerIsOwner
        ? supabase
            .from('edit_approval_requests')
            .select('id, entity_type, entity_label, requested_by_name, change_reason, proposed_changes, created_at')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(40)
        : Promise.resolve({ data: null, error: null }),
    ])

    const tasks: UpcomingTaskItem[] = []
    const cs = (companyRes.data as CompanyContactRow | null) || null

    if (callerIsOwner && Array.isArray(approvalsRes.data)) {
      for (const req of approvalsRes.data as Array<{
        id: string
        entity_type: string
        entity_label: string | null
        requested_by_name: string | null
        change_reason: string
        proposed_changes: Record<string, unknown> | null
        created_at: string
      }>) {
        const fieldCount = Object.keys(req.proposed_changes || {}).length
        tasks.push({
          id: `approval-${req.id}`,
          category: 'approval',
          urgency: 'critical',
          title: `Edit Approval Needed: ${req.entity_label || req.entity_type}`,
          subtitle: `By ${req.requested_by_name || 'Staff'} (${fieldCount} field${fieldCount === 1 ? '' : 's'}) — "${req.change_reason}"`,
          dueDate: toColomboYmd(req.created_at),
          dueLabel: 'Pending Owner Approval',
          metaBadge: `${req.entity_type.replace(/_/g, ' ').toUpperCase()} EDIT`,
          actionLabel: 'Review Edit',
          actionHref: '/dashboard/audit-logs?tab=approvals',
        })
      }
    }

    const agreementByOwner = new Map<string, OwnerAgreementResponsibilityRow>()
    for (const oa of ((ownerAgreementsRes.data ?? []) as OwnerAgreementRow[])) {
      if (oa.vehicle_owner_id && !agreementByOwner.has(oa.vehicle_owner_id)) {
        agreementByOwner.set(oa.vehicle_owner_id, {
          vehicle_owner_id: oa.vehicle_owner_id,
          maintenance_responsibility: oa.maintenance_responsibility,
          insurance_responsibility: oa.insurance_responsibility,
          repair_responsibility: oa.repair_responsibility,
          license_document_responsibility: oa.license_document_responsibility,
          status: oa.status,
        })
      }
    }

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

    // 6a. Maintenance Tasks Scheduled / In Progress / Due within 14d or 1,000km
    const vehiclesWithOpenTask = new Set<string>()
    for (const mt of ((maintenanceRes.data ?? []) as MaintenanceTaskRow[])) {
      const veh = unwrapSingle(mt.vehicle)
      const schedYmd = toColomboYmd(mt.scheduled_date)
      const days = schedYmd ? diffDaysYmd(schedYmd, today) : null
      const currKm = veh?.current_mileage !== null && veh?.current_mileage !== undefined ? Number(veh.current_mileage) : null
      const schedKm = mt.scheduled_mileage !== null && mt.scheduled_mileage !== undefined ? Number(mt.scheduled_mileage) : null
      const kmLeft = currKm !== null && schedKm !== null && schedKm > 0 ? schedKm - currKm : null

      const withinWindow =
        mt.status === 'in_progress' ||
        mt.status === 'overdue' ||
        (days !== null && days <= FLEET_ALERT_DATE_WINDOW_DAYS) ||
        (kmLeft !== null && kmLeft <= FLEET_ALERT_MILEAGE_WINDOW_KM)

      if (!withinWindow) continue

      if (mt.vehicle_id) {
        vehiclesWithOpenTask.add(mt.vehicle_id)
      }

      let urgency: UpcomingTaskUrgency = 'upcoming'
      let dueLabel = 'Scheduled'

      if (mt.status === 'overdue' || (days !== null && days < 0) || (kmLeft !== null && kmLeft <= 0)) {
        urgency = mt.status === 'in_progress' ? 'urgent' : 'critical'
        dueLabel =
          mt.status === 'in_progress'
            ? `In Progress (${schedYmd || 'Active'})`
            : kmLeft !== null && kmLeft <= 0
              ? `Mileage Overdue (${Math.abs(kmLeft)} km)`
              : `Overdue ${days !== null ? Math.abs(days) : 0}d`
      } else if (mt.status === 'in_progress') {
        urgency = 'urgent'
        dueLabel = schedYmd ? `In Progress · ${schedYmd}` : 'In Progress'
      } else if (days === 0) {
        urgency = 'urgent'
        dueLabel = 'Scheduled Today'
      } else if ((days !== null && days <= 7) || (kmLeft !== null && kmLeft <= 500)) {
        urgency = 'urgent'
        dueLabel = days !== null ? (days === 1 ? 'Due Tomorrow' : `In ${days}d`) : `${kmLeft} km left`
      } else {
        urgency = 'soon'
        dueLabel = days !== null ? `In ${days}d` : `${kmLeft} km left`
      }

      const taskCode = mt.task_number || mt.id.slice(0, 8)
      const reg = veh?.registration_number || veh?.vehicle_name || 'Vehicle'
      const vName = veh?.vehicle_name || ''
      const ownerObj = unwrapSingle(veh?.owner)
      const ag = veh?.vehicle_owner_id ? agreementByOwner.get(veh.vehicle_owner_id) || null : null

      const target = resolveVehicleAlertTarget({
        alertCategory: 'maintenance',
        ownershipType: veh?.ownership_type,
        ownerId: ownerObj?.id || veh?.vehicle_owner_id,
        ownerName: ownerObj?.full_name,
        ownerWhatsapp: ownerObj?.whatsapp,
        ownerMobile: ownerObj?.mobile,
        ownerContactName: veh?.owner_contact_name,
        ownerContactPhone: veh?.owner_contact_phone,
        agreement: ag,
        fleetManagerWhatsapp: cs?.fleet_manager_whatsapp,
        companyWhatsapp: cs?.whatsapp_number || cs?.phone_primary,
        companyName: cs?.company_name,
      })

      tasks.push({
        id: `maint-${mt.id}`,
        category: 'maintenance',
        urgency,
        title: `Maintenance: ${mt.title || mt.task_type || taskCode}`,
        subtitle: `${taskCode} · ${reg}${vName && reg !== vName ? ` (${vName})` : ''} · Resp: ${target.responsibleParty}`,
        dueDate: schedYmd,
        dueLabel,
        metaBadge: `MAINT · ${target.responsibleParty.toUpperCase()}`,
        actionLabel: 'View Maintenance',
        actionHref: '/dashboard/maintenance',
        whatsappAlert: {
          vehicleId: veh?.id || mt.vehicle_id,
          entityType: 'maintenance_task',
          entityId: mt.id,
          alertCategory: 'maintenance',
          vehicleRegNo: reg,
          vehicleName: vName,
          dueDate: schedYmd,
          daysRemaining: days,
          currentMileage: currKm,
          serviceDueMileage: schedKm,
          taskTitle: mt.title || mt.task_type || taskCode,
          responsibleParty: target.responsibleParty,
          recipientType: target.recipientType,
          recipientId: target.recipientId,
          recipientName: target.recipientName,
          recipientPhone: target.recipientPhone,
        },
      })
    }

    // 6b. Vehicle Service (<= 14d or <= 1,000km) & Insurance / Revenue License / Emission Test Expiries (<= 14d)
    for (const veh of ((vehiclesRes.data ?? []) as VehicleComplianceRow[])) {
      const reg = veh.registration_number || veh.vehicle_name || 'Vehicle'
      const vName = veh.vehicle_name || ''
      const vehLabel = `${reg}${vName && reg !== vName ? ` (${vName})` : ''}`
      const ownerObj = unwrapSingle(veh.owner)
      const ag = veh.vehicle_owner_id ? agreementByOwner.get(veh.vehicle_owner_id) || null : null
      const currKm = veh.current_mileage !== null && veh.current_mileage !== undefined ? Number(veh.current_mileage) : null
      const dueKm = veh.service_due_mileage !== null && veh.service_due_mileage !== undefined ? Number(veh.service_due_mileage) : null

      const serviceYmd = toColomboYmd(veh.next_service_date)
      const serviceDays = serviceYmd ? diffDaysYmd(serviceYmd, today) : null
      const remainingKm = currKm !== null && dueKm !== null && dueKm > 0 ? dueKm - currKm : null

      const isDateDue = serviceDays !== null && serviceDays <= FLEET_ALERT_DATE_WINDOW_DAYS
      const isKmDue = remainingKm !== null && remainingKm <= FLEET_ALERT_MILEAGE_WINDOW_KM

      if ((isDateDue || isKmDue) && !vehiclesWithOpenTask.has(veh.id)) {
        const svcTarget = resolveVehicleAlertTarget({
          alertCategory: 'service',
          ownershipType: veh.ownership_type,
          ownerId: ownerObj?.id || veh.vehicle_owner_id,
          ownerName: ownerObj?.full_name,
          ownerWhatsapp: ownerObj?.whatsapp,
          ownerMobile: ownerObj?.mobile,
          ownerContactName: veh.owner_contact_name,
          ownerContactPhone: veh.owner_contact_phone,
          agreement: ag,
          fleetManagerWhatsapp: cs?.fleet_manager_whatsapp,
          companyWhatsapp: cs?.whatsapp_number || cs?.phone_primary,
          companyName: cs?.company_name,
        })

        let svcUrgency: UpcomingTaskUrgency = 'soon'
        let svcDueLabel = 'Service Due'

        if ((serviceDays !== null && serviceDays < 0) || (remainingKm !== null && remainingKm <= 0)) {
          svcUrgency = 'critical'
          svcDueLabel =
            remainingKm !== null && remainingKm <= 0
              ? `Service Overdue (${Math.abs(remainingKm).toLocaleString()} km)`
              : `Service Overdue ${Math.abs(serviceDays ?? 0)}d`
        } else if (serviceDays === 0) {
          svcUrgency = 'urgent'
          svcDueLabel = 'Service Due Today'
        } else if ((serviceDays !== null && serviceDays <= 7) || (remainingKm !== null && remainingKm <= 500)) {
          svcUrgency = 'urgent'
          svcDueLabel =
            remainingKm !== null && remainingKm <= 500
              ? `${remainingKm.toLocaleString()} km to service`
              : `Service in ${serviceDays}d`
        } else {
          svcUrgency = 'soon'
          svcDueLabel =
            isKmDue && remainingKm !== null
              ? `${remainingKm.toLocaleString()} km to service`
              : `Service in ${serviceDays}d`
        }

        tasks.push({
          id: `veh-service-${veh.id}`,
          category: 'maintenance',
          urgency: svcUrgency,
          title: `Service Due: ${vehLabel}`,
          subtitle: `${serviceYmd ? `Date ${serviceYmd}` : 'Mileage trigger'}${currKm !== null && dueKm ? ` · ${currKm.toLocaleString()} / ${dueKm.toLocaleString()} km` : ''} · Resp: ${svcTarget.responsibleParty}`,
          dueDate: serviceYmd || today,
          dueLabel: svcDueLabel,
          metaBadge: `SERVICE · ${svcTarget.responsibleParty.toUpperCase()}`,
          actionLabel: 'Schedule Service',
          actionHref: `/dashboard/vehicles/${veh.id}`,
          whatsappAlert: {
            vehicleId: veh.id,
            entityType: 'vehicle',
            entityId: veh.id,
            alertCategory: 'service',
            vehicleRegNo: reg,
            vehicleName: vName,
            dueDate: serviceYmd,
            daysRemaining: serviceDays,
            currentMileage: currKm,
            serviceDueMileage: dueKm,
            responsibleParty: svcTarget.responsibleParty,
            recipientType: svcTarget.recipientType,
            recipientId: svcTarget.recipientId,
            recipientName: svcTarget.recipientName,
            recipientPhone: svcTarget.recipientPhone,
          },
        })
      }

      const complianceChecks: Array<{ category: FleetAlertCategory; label: string; ymd: string | null }> = [
        { category: 'insurance', label: 'Insurance Expiry', ymd: toColomboYmd(veh.insurance_expiry) },
        { category: 'revenue_license', label: 'Revenue License Expiry', ymd: toColomboYmd(veh.revenue_license_expiry) },
        { category: 'emission_test', label: 'Emission Test Expiry', ymd: toColomboYmd(veh.emission_test_expiry) },
      ]

      for (const check of complianceChecks) {
        if (!check.ymd) continue
        const days = diffDaysYmd(check.ymd, today)
        if (days > FLEET_ALERT_DATE_WINDOW_DAYS) continue

        const classified = classifyDays(days, {
          overduePrefix: 'Expired',
          todayLabel: 'Expires Today',
          tomorrowLabel: 'Expires Tomorrow',
          futurePrefix: 'Expires in',
        })
        const target = resolveVehicleAlertTarget({
          alertCategory: check.category,
          ownershipType: veh.ownership_type,
          ownerId: ownerObj?.id || veh.vehicle_owner_id,
          ownerName: ownerObj?.full_name,
          ownerWhatsapp: ownerObj?.whatsapp,
          ownerMobile: ownerObj?.mobile,
          ownerContactName: veh.owner_contact_name,
          ownerContactPhone: veh.owner_contact_phone,
          agreement: ag,
          fleetManagerWhatsapp: cs?.fleet_manager_whatsapp,
          companyWhatsapp: cs?.whatsapp_number || cs?.phone_primary,
          companyName: cs?.company_name,
        })

        tasks.push({
          id: `veh-${check.category}-${veh.id}`,
          category: 'maintenance',
          urgency: classified.urgency === 'upcoming' ? 'soon' : classified.urgency,
          title: `${check.label}: ${vehLabel}`,
          subtitle: `Renewal due ${check.ymd} · Resp: ${target.responsibleParty}`,
          dueDate: check.ymd,
          dueLabel: classified.dueLabel,
          metaBadge: `${check.category.replace('_', ' ').toUpperCase()} · ${target.responsibleParty.toUpperCase()}`,
          actionLabel: 'View Vehicle',
          actionHref: `/dashboard/vehicles/${veh.id}`,
          whatsappAlert: {
            vehicleId: veh.id,
            entityType: 'vehicle',
            entityId: veh.id,
            alertCategory: check.category,
            vehicleRegNo: reg,
            vehicleName: vName,
            dueDate: check.ymd,
            daysRemaining: days,
            responsibleParty: target.responsibleParty,
            recipientType: target.recipientType,
            recipientId: target.recipientId,
            recipientName: target.recipientName,
            recipientPhone: target.recipientPhone,
          },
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
      approval: 0,
      handover: 1,
      return: 2,
      payment: 3,
      agreement: 4,
      lead: 5,
      maintenance: 6,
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
      approval: tasks.filter((t) => t.category === 'approval').length,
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
