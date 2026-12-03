'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Wrench,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  type CalendarEvent,
  fetchCalendarMonthEvents,
  getColomboTodayInfo,
} from '@/lib/dashboard/calendar-utils'

interface BookingCalendarWidgetProps {
  initialEvents: CalendarEvent[]
  showFullCalendarLink?: boolean
  maxPillsPerDay?: number
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function getEventPillClasses(evt: CalendarEvent): string {
  if (evt.event_type === 'maintenance') {
    return 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
  }
  switch (evt.status) {
    case 'confirmed':
    case 'ready':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
    case 'in_progress':
    case 'on_trip':
      return 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
    case 'pending':
      return 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
    case 'completed':
    case 'returned':
    case 'closed':
      return 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
  }
}

function getStatusBadgeClasses(evt: CalendarEvent): string {
  if (evt.event_type === 'maintenance') {
    return 'bg-rose-100 text-rose-700 border-rose-200'
  }
  switch (evt.status) {
    case 'confirmed':
    case 'ready':
      return 'bg-emerald-100 text-emerald-700 border-emerald-200'
    case 'in_progress':
    case 'on_trip':
      return 'bg-blue-100 text-blue-700 border-blue-200'
    case 'pending':
      return 'bg-amber-100 text-amber-800 border-amber-200'
    case 'completed':
    case 'returned':
    case 'closed':
      return 'bg-slate-100 text-slate-700 border-slate-300'
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return dateStr
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt)
}

export function BookingCalendarWidget({
  initialEvents,
  showFullCalendarLink = true,
  maxPillsPerDay = 3,
}: BookingCalendarWidgetProps) {
  const initialToday = useMemo(() => getColomboTodayInfo(), [])
  const [currentYear, setCurrentYear] = useState(initialToday.year)
  const [currentMonth, setCurrentMonth] = useState(initialToday.month)
  const [events, setEvents] = useState<CalendarEvent[]>(initialEvents || [])
  const [isLoadingMonth, setIsLoadingMonth] = useState(false)
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null)

  const monthName = MONTH_NAMES[(currentMonth - 1 + 12) % 12] || ''
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
  const firstDayOfWeek = new Date(currentYear, currentMonth - 1, 1).getDay()
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  const blanksArray = Array.from({ length: firstDayOfWeek }, (_, i) => i)

  const loadMonthEvents = async (year: number, month: number) => {
    setIsLoadingMonth(true)
    try {
      const supabase = createClient()
      const monthEvents = await fetchCalendarMonthEvents(supabase, year, month)
      setEvents(monthEvents)
    } catch (error) {
      console.error('Failed to fetch calendar month events:', error)
    } finally {
      setIsLoadingMonth(false)
    }
  }

  const navigateToMonth = (targetYear: number, targetMonth: number) => {
    setCurrentYear(targetYear)
    setCurrentMonth(targetMonth)
    setSelectedDateStr(null)
    void loadMonthEvents(targetYear, targetMonth)
  }

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      navigateToMonth(currentYear - 1, 12)
    } else {
      navigateToMonth(currentYear, currentMonth - 1)
    }
  }

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      navigateToMonth(currentYear + 1, 1)
    } else {
      navigateToMonth(currentYear, currentMonth + 1)
    }
  }

  const handleToday = () => {
    const today = getColomboTodayInfo()
    navigateToMonth(today.year, today.month)
    setSelectedDateStr(today.todayStr)
  }

  const getDateStrForDay = (day: number) =>
    `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  const getEventsForDateStr = (dateStr: string) =>
    events.filter((evt) => {
      if (!evt.start_date || !evt.end_date) return false
      return dateStr >= evt.start_date && dateStr <= evt.end_date
    })

  const selectedDayEvents = selectedDateStr ? getEventsForDateStr(selectedDateStr) : []

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-amber-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
            Booking Calendar
          </h2>
          <span className="text-xs font-semibold text-slate-500 ml-1">
            {monthName} {currentYear}
          </span>
          {isLoadingMonth && <Loader2 size={14} className="animate-spin text-amber-500 ml-1" />}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToday}
            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-400 hover:text-slate-950 transition-colors mr-1"
          >
            Today
          </button>
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronRight size={14} />
          </button>
          {showFullCalendarLink && (
            <Link
              href="/dashboard/bookings/calendar"
              className="ml-2 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              Full Calendar &rarr;
            </Link>
          )}
        </div>
      </div>

      {/* Status Legend */}
      <div className="flex flex-wrap items-center gap-3 mb-3 text-[10px] font-semibold text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500" /> Confirmed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-blue-500" /> Active / On Trip
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-500" /> Pending
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-slate-400" /> Completed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-500" /> Maintenance
        </span>
        <span className="ml-auto text-[10px] text-slate-400">
          {events.length} {events.length === 1 ? 'event' : 'events'} in {monthName}
        </span>
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div
            key={d}
            className="text-[10px] font-black text-slate-400 uppercase tracking-wider py-1"
          >
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {blanksArray.map((b) => (
          <div
            key={`blank-${b}`}
            className="min-h-[82px] rounded-xl bg-slate-50/50 dark:bg-slate-950/30 border border-slate-100/80 dark:border-slate-800/50"
          />
        ))}

        {daysArray.map((day) => {
          const dateStr = getDateStrForDay(day)
          const dayEvents = getEventsForDateStr(dateStr)
          const isToday = dateStr === initialToday.todayStr
          const isSelected = dateStr === selectedDateStr
          const visibleEvents = dayEvents.slice(0, maxPillsPerDay)
          const overflowCount = dayEvents.length - visibleEvents.length

          return (
            <div
              key={day}
              onClick={() => setSelectedDateStr(isSelected ? null : dateStr)}
              className={`min-h-[82px] p-1.5 rounded-xl border transition-all flex flex-col justify-between text-left cursor-pointer ${
                isSelected
                  ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-400'
                  : isToday
                  ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span
                  className={`text-[11px] font-bold leading-none ${
                    isToday
                      ? 'bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded-md'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {day}
                </span>
                {dayEvents.length > 0 && (
                  <span className="text-[9px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1 rounded">
                    {dayEvents.length}
                  </span>
                )}
              </div>

              <div className="space-y-0.5 overflow-hidden">
                {visibleEvents.map((evt) => {
                  const pillLabel = evt.registration_number
                    ? `${evt.booking_number} · ${evt.registration_number}`
                    : `${evt.booking_number} · ${evt.customer_name}`
                  const tooltip = `${evt.booking_number} — ${evt.customer_name} (${
                    evt.registration_number ? `${evt.registration_number} · ` : ''
                  }${evt.vehicle_name}) [${evt.start_date} to ${evt.end_date}]`
                  return (
                    <Link
                      key={`${dateStr}-${evt.id}`}
                      href={evt.href || `/dashboard/bookings/${evt.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className={`flex items-center gap-1 truncate text-[9px] font-bold px-1 py-0.5 rounded border transition-colors ${getEventPillClasses(
                        evt
                      )}`}
                      title={tooltip}
                    >
                      {evt.event_type === 'maintenance' && (
                        <Wrench size={9} className="shrink-0" />
                      )}
                      <span className="truncate">{pillLabel}</span>
                    </Link>
                  )
                })}
                {overflowCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedDateStr(dateStr)
                    }}
                    className="w-full text-left text-[9px] font-bold text-slate-500 hover:text-slate-900 px-1"
                  >
                    +{overflowCount} more
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Selected Day Schedule Panel */}
      {selectedDateStr && (
        <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {formatReadableDate(selectedDateStr)}
              </p>
              <p className="text-[11px] text-slate-500">
                {selectedDayEvents.length === 0
                  ? 'No bookings or maintenance scheduled for this date.'
                  : `${selectedDayEvents.length} scheduled ${
                      selectedDayEvents.length === 1 ? 'item' : 'items'
                    }`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDateStr(null)}
              aria-label="Close day schedule"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X size={14} />
            </button>
          </div>

          {selectedDayEvents.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {selectedDayEvents.map((evt) => (
                <div
                  key={`detail-${evt.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {evt.booking_number}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${getStatusBadgeClasses(
                          evt
                        )}`}
                      >
                        {evt.status.replace('_', ' ')}
                      </span>
                      {evt.registration_number && (
                        <span className="text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          {evt.registration_number}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                      {evt.customer_name} &bull; {evt.vehicle_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {evt.start_date} &rarr; {evt.end_date}
                      {evt.pickup_location ? ` • ${evt.pickup_location}` : ''}
                      {evt.dropoff_location ? ` → ${evt.dropoff_location}` : ''}
                    </p>
                  </div>
                  <Link
                    href={evt.href || `/dashboard/bookings/${evt.id}`}
                    className="inline-flex items-center gap-1 shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-400 text-slate-800 hover:text-slate-950 text-[11px] font-bold transition-colors"
                  >
                    <span>Open</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
