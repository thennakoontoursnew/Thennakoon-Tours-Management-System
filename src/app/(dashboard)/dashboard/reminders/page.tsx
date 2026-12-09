import { createClient } from '@/lib/supabase/server'
import { getReminderCenterSummary, syncSystemReminders } from '@/lib/reminders/reminder-service'
import { RemindersClientWrapper } from './reminders-client-wrapper'

export const metadata = {
  title: 'Reminder Center — Thennakoon Tours Management System',
}

interface PageProps {
  searchParams: Promise<{ status?: string; type?: string }>
}

export default async function RemindersPage({ searchParams }: PageProps) {
  const { status, type } = await searchParams
  const supabase = await createClient()

  // Trigger automated scanning for Vehicle Compliance, Agreements, Maintenance, Invoices & Leads
  await syncSystemReminders(supabase)

  let query = supabase.from('reminders').select('*').order('due_at', { ascending: true })
  if (status && status !== 'all') query = query.eq('status', status)
  if (type && type !== 'all') query = query.eq('reminder_type', type)

  const [kpis, { data: reminders }, { data: vehicles }] = await Promise.all([
    getReminderCenterSummary(supabase),
    query,
    supabase
      .from('vehicles')
      .select('id, vehicle_code, vehicle_name, brand, model, registration_number, status, fuel_type, transmission')
      .eq('is_archived', false)
      .order('registration_number', { ascending: true }),
  ])

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Reminder Center</h1>
          <p className="text-slate-500 text-xs mt-1">
            Automated alerts for Vehicle Insurance / Revenue License / Emission Tests (30d), Agreements (15d), Overdue Invoices, Maintenance &amp; Manual Staff Reminders.
          </p>
        </div>
      </div>

      {/* Reminder KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Due Today</span>
          <span className="font-mono font-black text-amber-500 text-xl">{kpis.dueToday}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-500 block">Overdue</span>
          <span className="font-mono font-black text-rose-500 text-xl">{kpis.overdue}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Upcoming</span>
          <span className="font-mono font-black text-blue-500 text-xl">{kpis.upcoming}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-indigo-500 block">Snoozed</span>
          <span className="font-mono font-black text-indigo-500 text-xl">{kpis.snoozed}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Completed</span>
          <span className="font-mono font-black text-emerald-500 text-xl">{kpis.completed}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Dismissed</span>
          <span className="font-mono font-black text-slate-400 text-xl">{kpis.dismissed}</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-600 block">Critical</span>
          <span className="font-mono font-black text-rose-600 text-xl">{kpis.critical}</span>
        </div>
      </div>

      {/* Interactive Filter + Alerts List + Quick Actions */}
      <RemindersClientWrapper
        reminders={reminders || []}
        vehicles={vehicles || []}
        initialStatus={status || 'all'}
        initialType={type || 'all'}
      />
    </div>
  )
}
