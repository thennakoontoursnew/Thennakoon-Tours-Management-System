'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, ChevronDown, Loader2, Search, User, UserPlus, X } from 'lucide-react'

export interface SearchableCustomerOption {
  id: string
  customer_code?: string | null
  full_name?: string | null
  name?: string | null
  first_name?: string | null
  last_name?: string | null
  company_name?: string | null
  company?: string | null
  mobile?: string | null
  phone?: string | null
  phone_number?: string | null
  whatsapp?: string | null
  nic?: string | null
  passport_number?: string | null
  identifier_no?: string | null
  email?: string | null
  address_line_1?: string | null
  address?: string | null
  driving_license_number?: string | null
  signature_url?: string | null
}

interface SearchableCustomerComboboxProps {
  id?: string
  customers: SearchableCustomerOption[]
  value: string
  onChange: (customerId: string, customerObj?: SearchableCustomerOption | null) => void
  onQuickAddClick?: () => void
  placeholder?: string
  emptyOptionLabel?: string
  allowClear?: boolean
  required?: boolean
  disabled?: boolean
  hasError?: boolean
  enableServerSearch?: boolean
  className?: string
}

function getCustomerName(c: SearchableCustomerOption): string {
  return (
    String(
      c.full_name ||
        c.name ||
        `${c.first_name || ''} ${c.last_name || ''}`.trim() ||
        'Unnamed Customer'
    ).trim()
  )
}

function getCustomerPhone(c: SearchableCustomerOption): string {
  return String(c.mobile || c.phone || c.phone_number || '').trim()
}

function getCustomerIdNo(c: SearchableCustomerOption): string {
  return String(c.nic || c.passport_number || c.identifier_no || '').trim()
}

function matchesCustomerTokens(c: SearchableCustomerOption, query: string): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  const tokens = trimmed.split(/\s+/).filter(Boolean)
  const haystack = [
    c.customer_code,
    getCustomerName(c),
    getCustomerPhone(c),
    c.whatsapp,
    c.nic,
    c.passport_number,
    c.identifier_no,
    c.company_name || c.company,
    c.email,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return tokens.every((token) => haystack.includes(token))
}

export function SearchableCustomerCombobox({
  id,
  customers,
  value,
  onChange,
  onQuickAddClick,
  placeholder = 'Search by Name, Mobile, WhatsApp, NIC, Company or Code...',
  emptyOptionLabel = '-- Clear Selected Customer --',
  allowClear = true,
  required = false,
  disabled = false,
  hasError = false,
  enableServerSearch = true,
  className = '',
}: SearchableCustomerComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightIdx, setHighlightIdx] = useState(0)
  const [remoteCustomers, setRemoteCustomers] = useState<SearchableCustomerOption[]>([])
  const [isSearchingServer, setIsSearchingServer] = useState(false)
  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const mergedCustomers = useMemo(() => {
    const byId = new Map<string, SearchableCustomerOption>()
    for (const c of customers || []) {
      if (c?.id) byId.set(c.id, c)
    }
    for (const rc of remoteCustomers) {
      if (rc?.id && !byId.has(rc.id)) byId.set(rc.id, rc)
    }
    return Array.from(byId.values())
  }, [customers, remoteCustomers])

  const selectedCustomer = useMemo(
    () => mergedCustomers.find((c) => c.id === value) || null,
    [mergedCustomers, value]
  )

  const filteredCustomers = useMemo(() => {
    return mergedCustomers.filter((c) => matchesCustomerTokens(c, searchQuery)).slice(0, 50)
  }, [mergedCustomers, searchQuery])

  useEffect(() => {
    if (!enableServerSearch || !isOpen) return
    const trimmed = searchQuery.trim()
    if (trimmed.length < 2) {
      return
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setIsSearchingServer(true)
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(trimmed)}&limit=25`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok) return
        const data = (await res.json()) as {
          success?: boolean
          customers?: SearchableCustomerOption[]
        }
        if (data.success && Array.isArray(data.customers)) {
          setRemoteCustomers(data.customers)
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingServer(false)
        }
      }
    }, 200)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery, enableServerSearch, isOpen])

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

  const handleSelect = (customer: SearchableCustomerOption | null) => {
    onChange(customer ? customer.id : '', customer)
    setIsOpen(false)
    setSearchQuery('')
    setHighlightIdx(0)
    setIsSearchingServer(false)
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
      if (filteredCustomers.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % filteredCustomers.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filteredCustomers.length > 0) {
        setHighlightIdx(
          (prev) => (prev - 1 + filteredCustomers.length) % filteredCustomers.length
        )
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = filteredCustomers[highlightIdx]
      if (picked) {
        handleSelect(picked)
      }
    }
  }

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
        className={`w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          hasError
            ? 'border-rose-500 ring-2 ring-rose-500/25'
            : isOpen
            ? 'border-amber-400 ring-2 ring-amber-400/20'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <User size={14} className="shrink-0 text-slate-400" />
          {selectedCustomer ? (
            <div className="truncate flex items-center gap-1.5">
              {selectedCustomer.customer_code && (
                <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  [{selectedCustomer.customer_code}]
                </span>
              )}
              <span className="font-bold truncate">{getCustomerName(selectedCustomer)}</span>
              {getCustomerPhone(selectedCustomer) && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  • {getCustomerPhone(selectedCustomer)}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 truncate font-medium">
              -- Search & Choose Customer --
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {value && allowClear && !disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleSelect(null)
              }}
              aria-label="Clear selected customer"
              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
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
                  const val = e.target.value
                  setSearchQuery(val)
                  setHighlightIdx(0)
                  if (val.trim().length < 2) setIsSearchingServer(false)
                }}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="w-full pl-8 pr-7 py-1.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-amber-400"
              />
              {isSearchingServer ? (
                <Loader2
                  size={12}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-amber-500 animate-spin"
                />
              ) : searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="max-h-64 overflow-y-auto divide-y divide-slate-100/80 dark:divide-slate-800/70"
          >
            {value && allowClear && (
              <button
                type="button"
                onClick={() => handleSelect(null)}
                className="w-full px-3 py-2 text-left text-[11px] font-semibold text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {emptyOptionLabel}
              </button>
            )}

            {filteredCustomers.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400 space-y-2">
                <div>No customers match &quot;{searchQuery}&quot;.</div>
              </div>
            ) : (
              filteredCustomers.map((c, idx) => {
                const name = getCustomerName(c)
                const phone = getCustomerPhone(c)
                const idNo = getCustomerIdNo(c)
                const company = c.company_name || c.company
                const isSelected = c.id === value
                const isHighlighted = idx === highlightIdx

                const details: string[] = []
                if (phone) details.push(phone)
                if (c.whatsapp && c.whatsapp !== phone) details.push(`WA: ${c.whatsapp}`)
                if (idNo) details.push(`ID: ${idNo}`)

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelect(c)}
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
                        {c.customer_code && (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 shrink-0">
                            {c.customer_code}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {name}
                        </span>
                        {company && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate">
                            {company}
                          </span>
                        )}
                      </div>
                      {details.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {details.join(' • ')}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check size={14} className="text-amber-500 shrink-0 mt-1" />}
                  </button>
                )
              })
            )}
          </div>

          <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850">
            {onQuickAddClick ? (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  onQuickAddClick()
                }}
                className="w-full px-3 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <UserPlus size={13} />
                <span>+ Add New Customer</span>
              </button>
            ) : (
              <Link
                href="/dashboard/customers/new"
                onClick={() => setIsOpen(false)}
                className="w-full px-3 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus size={13} />
                <span>+ Add New Customer</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
