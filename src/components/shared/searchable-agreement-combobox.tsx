'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, FileCheck2, Search, X } from 'lucide-react'

interface PartyRel {
  full_name?: string | null
  mobile?: string | null
  whatsapp?: string | null
}

interface VehicleSnapshotMeta {
  id?: string | null
  vehicle_id?: string | null
  registration_number?: string | null
  vehicle_name?: string | null
  brand?: string | null
  model?: string | null
}

export interface SearchableAgreementOption {
  id: string
  agreement_number?: string | null
  booking_id?: string | null
  customer_id?: string | null
  vehicle_owner_id?: string | null
  agreement_type?: string | null
  agreement_date?: string | null
  rental_start_at?: string | null
  rental_end_at?: string | null
  agreement_start_date?: string | null
  agreement_end_date?: string | null
  status?: string | null
  customer_name?: string | null
  owner_name?: string | null
  vehicle_reg_no?: string | null
  vehicle_id?: string | null
  vehicle_ids?: string[] | null
  customer?: PartyRel | PartyRel[] | null
  vehicle_owner?: PartyRel | PartyRel[] | null
  vehicle_snapshot?: VehicleSnapshotMeta | null
}

interface SearchableAgreementComboboxProps {
  agreements: SearchableAgreementOption[]
  value: string
  onChange: (agreementId: string) => void
  vehicleId?: string | null
  vehicleRegNo?: string | null
  placeholder?: string
  triggerPlaceholder?: string
  emptyOptionLabel?: string
  required?: boolean
  disabled?: boolean
  className?: string
}

function unwrapParty(rel?: PartyRel | PartyRel[] | null): PartyRel | null {
  if (!rel) return null
  return Array.isArray(rel) ? rel[0] || null : rel
}

function getAgreementParty(a: SearchableAgreementOption): { name: string; phone: string } {
  const cust = unwrapParty(a.customer)
  const own = unwrapParty(a.vehicle_owner)
  const name = String(
    a.customer_name || a.owner_name || cust?.full_name || own?.full_name || ''
  ).trim()
  const phone = String(cust?.mobile || cust?.whatsapp || own?.mobile || '').trim()
  return { name, phone }
}

function getAgreementVehicleInfo(a: SearchableAgreementOption): {
  ids: string[]
  regNo: string
  modelLabel: string
} {
  const ids: string[] = []
  if (a.vehicle_id) ids.push(String(a.vehicle_id))
  if (Array.isArray(a.vehicle_ids)) {
    for (const vid of a.vehicle_ids) {
      if (vid) ids.push(String(vid))
    }
  }
  const snap = a.vehicle_snapshot
  if (snap?.id) ids.push(String(snap.id))
  if (snap?.vehicle_id) ids.push(String(snap.vehicle_id))

  const regNo = String(a.vehicle_reg_no || snap?.registration_number || '').trim()
  const modelLabel = String(
    snap?.vehicle_name || [snap?.brand, snap?.model].filter(Boolean).join(' ')
  ).trim()

  return { ids, regNo, modelLabel }
}

function formatAgreementRange(a: SearchableAgreementOption): string {
  const startRaw = a.rental_start_at || a.agreement_start_date || a.agreement_date
  const endRaw = a.rental_end_at || a.agreement_end_date
  const fmt = (raw?: string | null) => {
    if (!raw) return ''
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10)
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  }
  const s = fmt(startRaw)
  const e = fmt(endRaw)
  if (s && e) return `${s} -> ${e}`
  return s || e
}

export function SearchableAgreementCombobox({
  agreements,
  value,
  onChange,
  vehicleId,
  vehicleRegNo,
  placeholder = 'Search AGR / OWN #, customer/owner name, plate, dates...',
  triggerPlaceholder = '-- Optional: Link User / Owner Agreement --',
  emptyOptionLabel = '-- Not Linked to Agreement --',
  required = false,
  disabled = false,
  className = '',
}: SearchableAgreementComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showAllAgreements, setShowAllAgreements] = useState(false)
  const [highlightIdx, setHighlightIdx] = useState(0)

  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selectedAgreement = useMemo(
    () => agreements.find((a) => a.id === value) || null,
    [agreements, value]
  )

  const hasVehicleScope = Boolean(vehicleId || vehicleRegNo)

  const { visibleAgreements, hiddenByVehicleCount } = useMemo(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const normalizedReg = (vehicleRegNo || '').trim().toLowerCase()

    const matchingVehicle: SearchableAgreementOption[] = []
    const otherAgreements: SearchableAgreementOption[] = []

    for (const a of agreements) {
      const party = getAgreementParty(a)
      const vehInfo = getAgreementVehicleInfo(a)
      const dateStr = formatAgreementRange(a)

      if (tokens.length > 0) {
        const haystack = [
          a.agreement_number,
          party.name,
          party.phone,
          vehInfo.regNo,
          vehInfo.modelLabel,
          dateStr,
          a.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()

        if (!tokens.every((t) => haystack.includes(t))) {
          continue
        }
      }

      if (!hasVehicleScope || showAllAgreements) {
        matchingVehicle.push(a)
      } else {
        const matchesId = Boolean(vehicleId && vehInfo.ids.includes(vehicleId))
        const matchesReg = Boolean(
          normalizedReg && vehInfo.regNo && vehInfo.regNo.toLowerCase() === normalizedReg
        )
        const noVehicleMetadata = vehInfo.ids.length === 0 && !vehInfo.regNo

        if (matchesId || matchesReg || a.id === value || noVehicleMetadata) {
          matchingVehicle.push(a)
        } else {
          otherAgreements.push(a)
        }
      }
    }

    return {
      visibleAgreements: matchingVehicle,
      hiddenByVehicleCount: otherAgreements.length,
    }
  }, [agreements, searchQuery, hasVehicleScope, showAllAgreements, vehicleId, vehicleRegNo, value])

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
      if (visibleAgreements.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % visibleAgreements.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (visibleAgreements.length > 0) {
        setHighlightIdx((prev) => (prev - 1 + visibleAgreements.length) % visibleAgreements.length)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = visibleAgreements[highlightIdx]
      if (picked) handleSelect(picked.id)
    }
  }

  const selectedParty = selectedAgreement ? getAgreementParty(selectedAgreement) : null
  const selectedVeh = selectedAgreement ? getAgreementVehicleInfo(selectedAgreement) : null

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
          <FileCheck2 size={14} className="text-slate-400 shrink-0" />
          {selectedAgreement ? (
            <div className="truncate flex items-center gap-1.5">
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                {selectedAgreement.agreement_number || 'Agreement'}
              </span>
              {selectedParty?.name && (
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  • {selectedParty.name}
                </span>
              )}
              {selectedVeh?.regNo && (
                <span className="text-[11px] font-mono text-slate-500 hidden sm:inline shrink-0">
                  • {selectedVeh.regNo}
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
              aria-label="Clear selected agreement"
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
                  {showAllAgreements
                    ? 'Showing all agreements'
                    : `Filtered to selected vehicle${hiddenByVehicleCount > 0 ? ` (${hiddenByVehicleCount} other hidden)` : ''}`}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                  <input
                    type="checkbox"
                    checked={showAllAgreements}
                    onChange={(e) => {
                      setShowAllAgreements(e.target.checked)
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
                <FileCheck2 size={12} />
                <span>{emptyOptionLabel}</span>
              </button>
            )}

            {visibleAgreements.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400 space-y-2">
                <p>No agreements match {searchQuery ? `"${searchQuery}"` : 'this vehicle filter'}.</p>
                {hasVehicleScope && !showAllAgreements && hiddenByVehicleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllAgreements(true)}
                    className="text-[11px] font-bold text-amber-500 hover:underline cursor-pointer"
                  >
                    Show all {hiddenByVehicleCount} agreement(s)
                  </button>
                )}
              </div>
            ) : (
              visibleAgreements.map((a, idx) => {
                const party = getAgreementParty(a)
                const veh = getAgreementVehicleInfo(a)
                const dateRange = formatAgreementRange(a)
                const isSelected = a.id === value
                const isHighlighted = idx === highlightIdx

                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => handleSelect(a.id)}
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
                          {a.agreement_number || 'NO AGR#'}
                        </span>
                        {party.name && (
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {party.name}
                          </span>
                        )}
                        {a.status && (
                          <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            {a.status}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {veh.regNo && (
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {veh.regNo}
                          </span>
                        )}
                        {veh.modelLabel && <span>{veh.modelLabel}</span>}
                        {party.phone && <span className="font-mono">• {party.phone}</span>}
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
