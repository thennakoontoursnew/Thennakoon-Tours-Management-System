'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Calendar, Check, ChevronDown, FileText, Search, X } from 'lucide-react'

interface RelationContact {
  full_name?: string | null
  mobile?: string | null
  whatsapp?: string | null
}

interface BookingVehicleRel {
  vehicle_id?: string | null
  vehicle?:
    | {
        id?: string | null
        vehicle_name?: string | null
        brand?: string | null
        model?: string | null
        registration_number?: string | null
      }
    | Array<{
        id?: string | null
        vehicle_name?: string | null
        brand?: string | null
        model?: string | null
        registration_number?: string | null
      }>
    | null
}

export interface SearchableBookingOption {
  id: string
  booking_number?: string | null
  customer_id?: string | null
  rental_start_at?: string | null
  rental_end_at?: string | null
  status?: string | null
  vehicle_id?: string | null
  vehicle_label?: string | null
  customer_name?: string | null
  customer_phone?: string | null
  customer?: RelationContact | RelationContact[] | null
  booking_vehicles?: BookingVehicleRel[] | null
  grand_total?: number | null
  balance_due?: number | null
  refundable_deposit?: number | null
  currency?: string | null
}

interface SearchableBookingComboboxProps {
  bookings: SearchableBookingOption[]
  value: string
  onChange: (bookingId: string) => void
  vehicleId?: string | null
  vehicleRegNo?: string | null
  placeholder?: string
  triggerPlaceholder?: string
  emptyOptionLabel?: string
  required?: boolean
  disabled?: boolean
  className?: string
}

function unwrapOne<T>(rel?: T | T[] | null): T | null {
  if (!rel) return null
  return Array.isArray(rel) ? rel[0] || null : rel
}

function getBookingCustomer(b: SearchableBookingOption): { name: string; phone: string } {
  const c = unwrapOne(b.customer)
  const name = String(b.customer_name || c?.full_name || '').trim()
  const phone = String(b.customer_phone || c?.mobile || c?.whatsapp || '').trim()
  return { name, phone }
}

function getBookingVehiclesMeta(b: SearchableBookingOption): {
  ids: string[]
  regs: string[]
  models: string[]
  summaryLabel: string
} {
  const ids: string[] = []
  const regs: string[] = []
  const models: string[] = []
  const labels: string[] = []

  if (b.vehicle_id) ids.push(String(b.vehicle_id))

  for (const bv of b.booking_vehicles || []) {
    if (bv?.vehicle_id) ids.push(String(bv.vehicle_id))
    const veh = unwrapOne(bv?.vehicle)
    if (veh) {
      if (veh.id) ids.push(String(veh.id))
      if (veh.registration_number) regs.push(String(veh.registration_number))
      const modelName = String(
        veh.vehicle_name || [veh.brand, veh.model].filter(Boolean).join(' ')
      ).trim()
      if (modelName) models.push(modelName)
      const combined = [veh.registration_number, modelName].filter(Boolean).join(' ')
      if (combined) labels.push(combined)
    }
  }

  if (labels.length === 0 && b.vehicle_label) {
    labels.push(String(b.vehicle_label))
  }

  return {
    ids,
    regs,
    models,
    summaryLabel: labels.join(', '),
  }
}

function formatShortRange(start?: string | null, end?: string | null): string {
  const fmt = (raw?: string | null) => {
    if (!raw) return ''
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10)
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  }
  const s = fmt(start)
  const e = fmt(end)
  if (s && e) return `${s} -> ${e}`
  return s || e
}

export function SearchableBookingCombobox({
  bookings,
  value,
  onChange,
  vehicleId,
  vehicleRegNo,
  placeholder = 'Search booking #, customer name, phone, plate, model...',
  triggerPlaceholder = '-- Optional: Link Booking Reference --',
  emptyOptionLabel = '-- Not Linked to Booking --',
  required = false,
  disabled = false,
  className = '',
}: SearchableBookingComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showAllBookings, setShowAllBookings] = useState(false)
  const [highlightIdx, setHighlightIdx] = useState(0)

  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === value) || null,
    [bookings, value]
  )

  const hasVehicleScope = Boolean(vehicleId || vehicleRegNo)

  const { visibleBookings, hiddenByVehicleCount } = useMemo(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const normalizedReg = (vehicleRegNo || '').trim().toLowerCase()

    const matchingVehicle: SearchableBookingOption[] = []
    const otherBookings: SearchableBookingOption[] = []

    for (const b of bookings) {
      const cust = getBookingCustomer(b)
      const vehMeta = getBookingVehiclesMeta(b)
      const dateStr = formatShortRange(b.rental_start_at, b.rental_end_at)

      if (tokens.length > 0) {
        const haystack = [
          b.booking_number,
          cust.name,
          cust.phone,
          vehMeta.summaryLabel,
          ...vehMeta.regs,
          ...vehMeta.models,
          b.vehicle_label,
          b.status,
          dateStr,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()

        if (!tokens.every((t) => haystack.includes(t))) {
          continue
        }
      }

      if (!hasVehicleScope || showAllBookings) {
        matchingVehicle.push(b)
      } else {
        const matchesId = Boolean(vehicleId && vehMeta.ids.includes(vehicleId))
        const matchesReg = Boolean(
          normalizedReg &&
            (vehMeta.regs.some((r) => r.toLowerCase() === normalizedReg) ||
              (b.vehicle_label || '').toLowerCase().includes(normalizedReg))
        )
        const noVehicleMetadata =
          vehMeta.ids.length === 0 && vehMeta.regs.length === 0 && !b.vehicle_label

        if (matchesId || matchesReg || (b.id === value) || noVehicleMetadata) {
          matchingVehicle.push(b)
        } else {
          otherBookings.push(b)
        }
      }
    }

    return {
      visibleBookings: matchingVehicle,
      hiddenByVehicleCount: otherBookings.length,
    }
  }, [bookings, searchQuery, hasVehicleScope, showAllBookings, vehicleId, vehicleRegNo, value])

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const openDropdown = () => {
    if (disabled) return
    setHighlightIdx(0)
    setIsOpen(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const handleSelect = (id: string) => {
    onChange(id)
    setIsOpen(false)
    setSearchQuery('')
    setHighlightIdx(0)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openDropdown()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setIsOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (visibleBookings.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % visibleBookings.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (visibleBookings.length > 0) {
        setHighlightIdx((prev) => (prev - 1 + visibleBookings.length) % visibleBookings.length)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = visibleBookings[highlightIdx]
      if (picked) handleSelect(picked.id)
    }
  }

  const selectedCust = selectedBooking ? getBookingCustomer(selectedBooking) : null
  const selectedVehMeta = selectedBooking ? getBookingVehiclesMeta(selectedBooking) : null

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {required && (
        <input
          type="text"
          value={value}
          onChange={() => {}}
          required
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only pointer-events-none"
        />
      )}

      <div
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onClick={openDropdown}
        onKeyDown={handleKeyDown}
        className={`w-full px-3 py-2 bg-white dark:bg-slate-900 rounded-xl text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          isOpen
            ? 'border-amber-400 ring-2 ring-amber-400/20'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Calendar size={14} className="text-slate-400 shrink-0" />
          {selectedBooking ? (
            <div className="truncate flex items-center gap-1.5">
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                {selectedBooking.booking_number || 'Booking'}
              </span>
              {selectedCust?.name && (
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  • {selectedCust.name}
                </span>
              )}
              {selectedVehMeta?.summaryLabel && (
                <span className="text-[11px] text-slate-500 hidden sm:inline truncate">
                  • {selectedVehMeta.summaryLabel}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 truncate font-medium">{triggerPlaceholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {value && !disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
              }}
              aria-label="Clear selected booking"
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown
            size={14}
            className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 mt-1.5 w-full min-w-[300px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850 space-y-1.5">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setHighlightIdx(0)
                }}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="w-full pl-8 pr-7 py-1.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-amber-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {hasVehicleScope && (
              <label className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 px-1 cursor-pointer">
                <span>
                  {showAllBookings
                    ? 'Showing all fleet bookings'
                    : `Filtered to selected vehicle${hiddenByVehicleCount > 0 ? ` (${hiddenByVehicleCount} other hidden)` : ''}`}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                  <input
                    type="checkbox"
                    checked={showAllBookings}
                    onChange={(e) => {
                      setShowAllBookings(e.target.checked)
                      setHighlightIdx(0)
                    }}
                    className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                  />
                  Show all
                </span>
              </label>
            )}
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="max-h-64 overflow-y-auto divide-y divide-slate-100/80 dark:divide-slate-800/70"
          >
            {value && (
              <button
                type="button"
                onClick={() => handleSelect('')}
                className="w-full px-3 py-2 text-left text-[11px] font-semibold text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1.5"
              >
                <FileText size={12} />
                <span>{emptyOptionLabel}</span>
              </button>
            )}

            {visibleBookings.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400 space-y-2">
                <p>No bookings match {searchQuery ? `"${searchQuery}"` : 'this vehicle filter'}.</p>
                {hasVehicleScope && !showAllBookings && hiddenByVehicleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllBookings(true)}
                    className="text-[11px] font-bold text-amber-500 hover:underline cursor-pointer"
                  >
                    Show all {hiddenByVehicleCount} booking(s)
                  </button>
                )}
              </div>
            ) : (
              visibleBookings.map((b, idx) => {
                const cust = getBookingCustomer(b)
                const vehMeta = getBookingVehiclesMeta(b)
                const dateRange = formatShortRange(b.rental_start_at, b.rental_end_at)
                const isSelected = b.id === value
                const isHighlighted = idx === highlightIdx

                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleSelect(b.id)}
                    className={`w-full px-3 py-2.5 text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                      isHighlighted
                        ? 'bg-amber-500/10'
                        : isSelected
                        ? 'bg-amber-500/5'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                          {b.booking_number || 'NO BK#'}
                        </span>
                        {cust.name && (
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {cust.name}
                          </span>
                        )}
                        {b.status && (
                          <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {b.status}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {cust.phone && <span className="font-mono">{cust.phone}</span>}
                        {vehMeta.summaryLabel && (
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            • {vehMeta.summaryLabel}
                          </span>
                        )}
                        {dateRange && <span className="text-[10px]">• {dateRange}</span>}
                      </div>
                    </div>
                    {isSelected && <Check size={14} className="text-amber-500 shrink-0 mt-1" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
