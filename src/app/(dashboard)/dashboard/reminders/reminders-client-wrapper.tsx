'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Plus,
  CheckCircle,
  XCircle,
  Clock,
  MessageCircle,
  MessageSquareText,
  Search,
  ExternalLink,
  BellRing,
} from 'lucide-react'
import { NewReminderModal } from '@/components/reminders/new-reminder-modal'
import type { SearchableVehicleOption } from '@/components/shared/searchable-vehicle-combobox'
import { formatWhatsAppPhone } from '@/lib/utils/whatsapp'
import type { FleetAlertCategory } from '@/lib/utils/whatsapp'
import { toast } from '@/components/ui/app-toast'
import {
  sendFleetWhatsAppAlertAction,
  triggerFleetAlertsSweepAction,
} from '@/lib/actions/whatsapp-actions'
import {
  createManualReminderAction,
  markReminderCompleteAction,
  snoozeReminderAction,
  dismissReminderAction,
  logCommunicationAction,
} from './reminder-actions'

interface ReminderRecord {
  id: string
  reminder_number: string
  reminder_type: string
  entity_type: string | null
  entity_id: string | null
  title: string
  message: string
  priority: string
  due_at: string
  status: string
  source: string
  snoozed_until?: string | null
  metadata?: Record<string, unknown> | null
}

interface RemindersClientWrapperProps {
  reminders: ReminderRecord[]
  vehicles?: SearchableVehicleOption[]
  initialStatus?: string
  initialType?: string
}

const REMINDER_TYPE_LABELS: Record<string, string> = {
  vehicle_compliance: 'Vehicle Compliance',
  user_agreement_expiry: 'User Agreement Expiry',
  owner_agreement_expiry: 'Owner Agreement Expiry',
  invoice_overdue: 'Overdue / Due Invoice',
  maintenance_due: 'Scheduled Maintenance',
  lead_followup: 'Lead Follow-up',
  owner_payout_due: 'Owner Payout Due',
  fuel_efficiency_alert: 'Fuel Anomaly',
  ai_critical_alert: 'AI Critical Alert',
  payment_followup: 'Payment Follow-up',
  booking_pickup: 'Booking Pickup',
  vehicle_inspection: 'Vehicle Inspection',
  general: 'General Task',
}

export function RemindersClientWrapper({
  reminders,
  vehicles = [],
  initialStatus = 'all',
  initialType = 'all',
}: RemindersClientWrapperProps) {
  const router = useRouter()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const [typeFilter, setTypeFilter] = useState(initialType)
  const [searchTerm, setSearchTerm] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [runningSweep, setRunningSweep] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)

  const filteredReminders = useMemo(() => {
    return (reminders || []).filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (typeFilter !== 'all' && r.reminder_type !== typeFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const hay = `${r.reminder_number} ${r.title} ${r.message} ${r.reminder_type}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [reminders, statusFilter, typeFilter, searchTerm])

  const handleComplete = async (id: string) => {
    setBusyId(id)
    try {
      const res = await markReminderCompleteAction(id)
      if (!res?.success) {
        toast.error(res?.error || 'Action failed.')
        return
      }
      toast.success('Reminder marked completed.')
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleSnooze = async (id: string, days: number) => {
    setBusyId(id)
    try {
      const res = await snoozeReminderAction(id, days)
      if (!res?.success) {
        toast.error(res?.error || 'Snooze failed.')
        return
      }
      setBanner(`Reminder snoozed for ${days} day${days > 1 ? 's' : ''}.`)
      toast.success(`Reminder snoozed for ${days} day${days > 1 ? 's' : ''}.`)
      setTimeout(() => setBanner(null), 3500)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Snooze failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleDismiss = async (id: string) => {
    setBusyId(id)
    try {
      const res = await dismissReminderAction(id)
      if (!res?.success) {
        toast.error(res?.error || 'Dismiss failed.')
        return
      }
      toast.success('Reminder dismissed.')
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Dismiss failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleRunDailyFleetCheck = async () => {
    if (runningSweep) return
    setRunningSweep(true)
    try {
      const res = await triggerFleetAlertsSweepAction()
      setBanner(
        `Daily fleet alert check completed (${res.checkedVehicles} vehicles): ${res.alertsDetected} alert(s) found, ${res.dispatchedCount} WhatsApp log(s) dispatched (${res.skippedDuplicateCount} already sent within 24h).`
      )
      router.refresh()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Fleet alert check failed')
    } finally {
      setRunningSweep(false)
    }
  }

  const handleWhatsAppReminder = async (r: ReminderRecord) => {
    const meta = (r.metadata || {}) as Record<string, unknown>
    const phone = String(meta.contact_phone || '')
    const contactName = String(meta.contact_name || 'Valued Client')

    if (r.reminder_type === 'vehicle_compliance' || r.reminder_type === 'maintenance_due') {
      setBusyId(r.id)
      try {
        const rawCat = String(meta.alert_category || 'maintenance')
        const alertCategory: FleetAlertCategory =
          rawCat === 'insurance' ||
          rawCat === 'revenue_license' ||
          rawCat === 'emission_test' ||
          rawCat === 'service' ||
          rawCat === 'maintenance'
            ? rawCat
            : 'maintenance'

        const res = await sendFleetWhatsAppAlertAction({
          vehicleId: meta.vehicle_id ? String(meta.vehicle_id) : r.entity_type === 'vehicle' ? r.entity_id : null,
          entityType: r.entity_type,
          entityId: r.entity_id,
          alertCategory,
          vehicleRegNo: String(meta.vehicle_reg_no || r.title),
          vehicleName: String(meta.vehicle_name || ''),
          dueDate: meta.due_date ? String(meta.due_date) : r.due_at ? r.due_at.slice(0, 10) : null,
          daysRemaining: typeof meta.days_remaining === 'number' ? meta.days_remaining : null,
          currentMileage: typeof meta.current_mileage === 'number' ? meta.current_mileage : null,
          serviceDueMileage: typeof meta.service_due_mileage === 'number' ? meta.service_due_mileage : null,
          taskTitle: meta.task_title ? String(meta.task_title) : null,
          responsibleParty: meta.responsible_party ? String(meta.responsible_party) : undefined,
          recipientId: meta.recipient_id ? String(meta.recipient_id) : null,
          recipientName: contactName,
          recipientPhone: phone || null,
        })
        if (!res.success) {
          alert(res.error || 'Failed to dispatch WhatsApp alert')
          return
        }
        if (res.status !== 'sent' && res.waUrl) {
          window.open(res.waUrl, '_blank', 'noopener,noreferrer')
        }
        setBanner(
          `Fleet WhatsApp alert logged (${res.responsibleParty}: ${res.recipientName}${res.recipientPhone ? ` / +${res.recipientPhone}` : ''}).`
        )
        setTimeout(() => setBanner(null), 5000)
        router.refresh()
      } finally {
        setBusyId(null)
      }
      return
    }

    const defaultText = `Hello ${contactName},\n\nReminder from Thennakoon Tours (Pvt) Ltd regarding: ${r.title}.\n${r.message}\n\nThank you!`

    const normalized = formatWhatsAppPhone(phone)
    if (normalized) {
      await logCommunicationAction({
        channel: 'whatsapp',
        recipient_type: String(meta.recipient_type || 'customer'),
        recipient_id: meta.recipient_id ? String(meta.recipient_id) : null,
        recipient_address: normalized,
        template_key: r.reminder_type,
        subject: r.title,
        message: defaultText,
        entity_type: r.entity_type,
        entity_id: r.entity_id,
        status: 'opened',
      })
      window.open(`https://wa.me/${normalized}?text=${encodeURIComponent(defaultText)}`, '_blank')
      setBanner(`WhatsApp chat opened & logged for ${contactName} (+${normalized}).`)
      setTimeout(() => setBanner(null), 4000)
    } else {
      const qs = new URLSearchParams({
        name: contactName,
        message: defaultText,
      })
      router.push(`/dashboard/communication/whatsapp?${qs.toString()}`)
    }
  }

  const handleSmsReminder = (r: ReminderRecord) => {
    const meta = (r.metadata || {}) as Record<string, unknown>
    const phone = String(meta.contact_phone || '')
    const contactName = String(meta.contact_name || '')
    const defaultText = `Thennakoon Tours Reminder: ${r.title}. ${r.message}`
    const qs = new URLSearchParams({
      ...(phone ? { phone } : {}),
      ...(contactName ? { name: contactName } : {}),
      message: defaultText,
    })
    router.push(`/dashboard/communication/sms?${qs.toString()}`)
  }

  return (
    <>
      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing size={15} />
            <span>{banner}</span>
          </div>
          <button onClick={() => setBanner(null)} className="text-[11px] font-bold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar & New Button */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search title, vehicle no, ref..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="due">Due Today</option>
            <option value="overdue">Overdue</option>
            <option value="snoozed">Snoozed</option>
            <option value="completed">Completed</option>
            <option value="dismissed">Dismissed</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="all">All Alert Categories</option>
            <option value="vehicle_compliance">Vehicle Compliance (30d)</option>
            <option value="user_agreement_expiry">User Agreement Expiry (15d)</option>
            <option value="owner_agreement_expiry">Owner Agreement Expiry (15d)</option>
            <option value="invoice_overdue">Overdue / Unpaid Invoices</option>
            <option value="maintenance_due">Scheduled Maintenance</option>
            <option value="lead_followup">Lead Follow-up</option>
            <option value="owner_payout_due">Owner Payout Due</option>
            <option value="general">General Staff Task</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunDailyFleetCheck}
            disabled={runningSweep}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <MessageCircle size={15} />
            <span>{runningSweep ? 'Checking Fleet...' : 'Run Daily Fleet WhatsApp Check'}</span>
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus size={16} />
            <span>New Staff Reminder</span>
          </button>
        </div>
      </div>

      {/* Reminders List / Cards Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {filteredReminders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                  <th className="py-3 px-4">Ref No</th>
                  <th className="py-3 px-4">Title &amp; Alert Details</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Notify &amp; Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                {filteredReminders.map((r) => {
                  const meta = (r.metadata || {}) as Record<string, unknown>
                  const linkHref = meta.href ? String(meta.href) : null
                  const contactPhone = meta.contact_phone ? String(meta.contact_phone) : ''
                  const isBusy = busyId === r.id

                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-amber-500 whitespace-nowrap">
                        {r.reminder_number}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">{r.title}</span>
                          {linkHref && (
                            <Link
                              href={linkHref}
                              className="text-amber-500 hover:text-amber-600 shrink-0"
                              title="Open related record"
                            >
                              <ExternalLink size={12} />
                            </Link>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{r.message}</div>
                        {contactPhone && (
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            Contact: {String(meta.contact_name || '')} ({contactPhone})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold whitespace-nowrap">
                        {REMINDER_TYPE_LABELS[r.reminder_type] || r.reminder_type.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 uppercase font-bold text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded ${
                            r.priority === 'critical'
                              ? 'bg-rose-500/10 text-rose-500'
                              : r.priority === 'high'
                              ? 'bg-amber-500/10 text-amber-500'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {r.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {r.due_at ? new Date(r.due_at).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.status === 'completed'
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : r.status === 'overdue'
                              ? 'bg-rose-500/10 text-rose-500'
                              : r.status === 'snoozed'
                              ? 'bg-indigo-500/10 text-indigo-500'
                              : 'bg-amber-500/10 text-amber-500'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleWhatsAppReminder(r)}
                            className="px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="1-Click Send WhatsApp Alert"
                          >
                            <MessageCircle size={12} />
                            <span>
                              {r.reminder_type === 'vehicle_compliance' || r.reminder_type === 'maintenance_due'
                                ? 'Send WhatsApp Alert'
                                : 'WhatsApp'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSmsReminder(r)}
                            className="px-2 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="1-Click Send SMS Reminder"
                          >
                            <MessageSquareText size={12} />
                            <span>SMS</span>
                          </button>

                          {r.status !== 'completed' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSnooze(r.id, 3)}
                                className="p-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 cursor-pointer disabled:opacity-40"
                                title="Snooze 3 Days"
                              >
                                <Clock size={14} />
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleComplete(r.id)}
                                className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 cursor-pointer disabled:opacity-40"
                                title="Mark Completed"
                              >
                                <CheckCircle size={14} />
                              </button>
                            </>
                          )}

                          {r.status !== 'dismissed' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDismiss(r.id)}
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 cursor-pointer disabled:opacity-40"
                              title="Dismiss"
                            >
                              <XCircle size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-slate-400 italic">
            No reminders match the active filter. All operational alerts are clear!
          </div>
        )}
      </div>

      <NewReminderModal
        isOpen={isModalOpen}
        vehicles={vehicles}
        onClose={() => setIsModalOpen(false)}
        onSubmit={async (reminderData) => {
          const res = await createManualReminderAction(reminderData)
          if (!res?.success) {
            toast.error(res?.error || 'Failed to create reminder.')
            return res
          }
          toast.success('Staff reminder created.')
          router.refresh()
          return res
        }}
      />
    </>
  )
}
