'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Car, Check, ChevronDown, Search, X } from 'lucide-react'
import type { VehicleAvailabilityStatus } from '@/lib/fleet/vehicle-availability'

export interface SearchableVehicleOption {
  id: string
  vehicle_code?: string | null
  vehicle_name?: string | null
  make?: string | null
  brand?: string | null
  model?: string | null
  registration_number?: string | null
  license_plate?: string | null
  reg_no?: string | null
  category_name?: string | null
  category?: string | null
  fuel_type?: string | null
  transmission?: string | null
  status?: string | null
  holding_type?: string | null
  daily_rate?: number | null
  monthly_rate?: number | null
  selling_daily_rate_with_driver?: number | null
  current_mileage?: number | null
  tracker_id?: string | null
}

interface SearchableVehicleComboboxProps {
  id?: string
  vehicles: SearchableVehicleOption[]
  value: string
  onChange: (vehicleId: string) => void
  availabilityMap?: Record<string, VehicleAvailabilityStatus>
  availableOnly?: boolean
  showUnavailable?: boolean
  placeholder?: string
  triggerPlaceholder?: string
  emptyOptionLabel?: string
  required?: boolean
  disabled?: boolean
  hasConflict?: boolean
  hasError?: boolean
  className?: string
}

function getVehicleReg(v: SearchableVehicleOption): string {
  return String(v.registration_number || v.license_plate || v.reg_no || '').trim()
}

function getVehicleTitle(v: SearchableVehicleOption): string {
  const makeModel = [v.make || v.brand, v.model].filter(Boolean).join(' ').trim()
  const baseName = String(v.vehicle_name || '').trim()
  if (baseName && makeModel && !baseName.toLowerCase().includes(makeModel.toLowerCase())) {
    return `${baseName} (${makeModel})`
  }
  return baseName || makeModel || 'Vehicle'
}

function matchesVehicleTokens(v: SearchableVehicleOption, query: string): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  const tokens = trimmed.split(/\s+/).filter(Boolean)
  const haystack = [
    getVehicleReg(v),
    v.vehicle_name,
    v.make,
    v.brand,
    v.model,
    v.vehicle_code,
    v.category_name,
    v.category,
    v.fuel_type,
    v.transmission,
    v.tracker_id,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return tokens.every((token) => haystack.includes(token))
}

export function SearchableVehicleCombobox({
  id,
  vehicles,
  value,
  onChange,
  availabilityMap,
  availableOnly,
  showUnavailable = false,
  placeholder = 'Search vehicle by Reg No, Model, Code, Fuel...',
  triggerPlaceholder = '-- Choose Fleet Vehicle --',
  emptyOptionLabel = '-- Custom / Clear Vehicle --',
  required = false,
  disabled = false,
  hasConflict = false,
  hasError = false,
  className = '',
}: SearchableVehicleComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightIdx, setHighlightIdx] = useState(0)
  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const enforceAvailableOnly =
    availableOnly !== undefined
      ? availableOnly
      : Boolean(availabilityMap) && !showUnavailable

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === value) || null,
    [vehicles, value]
  )

  const { visibleItems, hiddenMatchingUnavailableCount } = useMemo(() => {
    const available: Array<{ vehicle: SearchableVehicleOption; isAvailable: boolean; reason: string | null }> = []
    const unavailable: Array<{ vehicle: SearchableVehicleOption; isAvailable: boolean; reason: string | null }> = []

    for (const v of vehicles) {
      if (!matchesVehicleTokens(v, searchQuery)) continue
      const availEntry = availabilityMap?.[v.id]
      const isAvail = !availEntry || availEntry.isAvailable
      const reason = availEntry && !availEntry.isAvailable ? availEntry.primaryReason : null
      if (isAvail) {
        available.push({ vehicle: v, isAvailable: true, reason: null })
      } else {
        unavailable.push({ vehicle: v, isAvailable: false, reason })
      }
    }

    if (enforceAvailableOnly) {
      return {
        visibleItems: available,
        hiddenMatchingUnavailableCount: unavailable.length,
      }
    }

    return {
      visibleItems: [...available, ...unavailable],
      hiddenMatchingUnavailableCount: 0,
    }
  }, [vehicles, searchQuery, availabilityMap, enforceAvailableOnly])

  const selectableItems = useMemo(
    () => visibleItems.filter((item) => item.isAvailable),
    [visibleItems]
  )

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const openDropdown = () => {
    if (disabled) return
    setHighlightIdx(0)
    setIsOpen(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const handleSelect = (vehicleId: string) => {
    onChange(vehicleId)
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
      if (selectableItems.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % selectableItems.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (selectableItems.length > 0) {
        setHighlightIdx((prev) => (prev - 1 + selectableItems.length) % selectableItems.length)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = selectableItems[highlightIdx]
      if (picked) {
        handleSelect(picked.vehicle.id)
      }
    }
  }

  const selectedAvailEntry = selectedVehicle ? availabilityMap?.[selectedVehicle.id] : undefined
  const selectedIsConflict =
    hasConflict || Boolean(selectedAvailEntry && !selectedAvailEntry.isAvailable)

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
        id={id}
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onClick={openDropdown}
        onKeyDown={handleKeyDown}
        className={`w-full px-3 py-2 bg-white dark:bg-slate-800 rounded-xl text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          hasError
            ? 'border-rose-500 ring-2 ring-rose-500/25'
            : selectedIsConflict
            ? 'border-amber-500 ring-1 ring-amber-500/40'
            : isOpen
            ? 'border-amber-400 ring-2 ring-amber-400/20'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Car
            size={14}
            className={`shrink-0 ${selectedIsConflict ? 'text-amber-500' : 'text-slate-400'}`}
          />
          {selectedVehicle ? (
            <div className="truncate flex items-center gap-1.5">
              {getVehicleReg(selectedVehicle) && (
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  {getVehicleReg(selectedVehicle)}
                </span>
              )}
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {getVehicleTitle(selectedVehicle)}
              </span>
              {Number(selectedVehicle.daily_rate || 0) > 0 && (
                <span className="text-[11px] font-mono text-slate-500 hidden sm:inline shrink-0">
                  • LKR {Number(selectedVehicle.daily_rate).toLocaleString()}/d
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 truncate font-medium">
              {triggerPlaceholder}
            </span>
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
              aria-label="Clear selected vehicle"
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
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
        <div className="absolute z-50 mt-1.5 w-full min-w-[290px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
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
          </div>

          <div id={listboxId} role="listbox" className="max-h-64 overflow-y-auto divide-y divide-slate-100/80 dark:divide-slate-800/70">
            {value && (
              <button
                type="button"
                onClick={() => handleSelect('')}
                className="w-full px-3 py-2 text-left text-[11px] font-semibold text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {emptyOptionLabel}
              </button>
            )}

            {visibleItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                No available vehicles match &quot;{searchQuery}&quot;.
              </div>
            ) : (
              visibleItems.map((entry) => {
                const { vehicle: v, isAvailable, reason } = entry
                const reg = getVehicleReg(v)
                const title = getVehicleTitle(v)
                const isSelected = v.id === value
                const selectableIdx = isAvailable
                  ? selectableItems.findIndex((s) => s.vehicle.id === v.id)
                  : -1
                const isHighlighted = isAvailable && selectableIdx === highlightIdx
                const isOnCall =
                  v.status === 'available_on_call' || v.holding_type === 'owner_held'
                const specs = [v.category_name || v.category, v.fuel_type, v.transmission]
                  .filter(Boolean)
                  .join(' • ')

                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!isAvailable}
                    aria-disabled={!isAvailable}
                    onClick={() => {
                      if (isAvailable) handleSelect(v.id)
                    }}
                    className={`w-full px-3 py-2.5 text-left transition-colors flex items-start justify-between gap-2 ${
                      !isAvailable
                        ? 'opacity-55 bg-slate-50 dark:bg-slate-900 cursor-not-allowed'
                        : isHighlighted
                        ? 'bg-amber-500/10 cursor-pointer'
                        : isSelected
                        ? 'bg-amber-500/5 cursor-pointer'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/80 cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {reg && (
                          <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                            {reg}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {title}
                        </span>
                        {v.vehicle_code && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {v.vehicle_code}
                          </span>
                        )}
                        {isOnCall && (
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400">
                            On-Call
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {Number(v.daily_rate || 0) > 0 && (
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            LKR {Number(v.daily_rate).toLocaleString()}/day
                          </span>
                        )}
                        {Number(v.monthly_rate || 0) > 0 && (
                          <span className="font-mono text-[10px] text-slate-400">
                            ({Number(v.monthly_rate).toLocaleString()}/mo)
                          </span>
                        )}
                        {specs && <span className="text-[10px] text-slate-400">• {specs}</span>}
                      </div>

                      {!isAvailable && reason && (
                        <div className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                          <AlertTriangle size={11} />
                          <span>UNAVAILABLE: {reason}</span>
                        </div>
                      )}
                    </div>

                    {isSelected && (
                      <Check size={14} className="text-amber-500 shrink-0 mt-1" />
                    )}
                  </button>
                )
              })
            )}
          </div>

          {hiddenMatchingUnavailableCount > 0 && (
            <div className="px-3 py-2 bg-amber-500/10 border-t border-amber-500/20 text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle size={12} className="shrink-0" />
              <span>
                {hiddenMatchingUnavailableCount} matching vehicle
                {hiddenMatchingUnavailableCount === 1 ? ' is' : 's are'} unavailable for these dates
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
