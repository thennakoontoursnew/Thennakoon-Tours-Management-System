'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  MessageSquare,
  Send,
  Copy,
  Check,
  Search,
  Users,
  UserCog,
  Car,
  Phone,
  Clock,
} from 'lucide-react'
import { formatWhatsAppPhone } from '@/lib/utils/whatsapp'
import { logCommunicationAction } from '../../reminders/reminder-actions'

interface ContactRecord {
  id: string
  full_name: string
  mobile?: string | null
  whatsapp?: string | null
  customer_code?: string | null
  owner_number?: string | null
  driver_code?: string | null
}

interface TemplateRecord {
  id?: string
  template_key: string
  template_name: string
  message_body: string
}

interface LogRecord {
  id: string
  recipient_type: string
  recipient_address: string
  template_key: string | null
  subject: string | null
  message: string
  status: string
  created_at: string
}

interface WhatsAppClientWrapperProps {
  templates: TemplateRecord[]
  customers: ContactRecord[]
  owners: ContactRecord[]
  drivers: ContactRecord[]
  recentLogs: LogRecord[]
  prefill?: {
    phone?: string
    name?: string
    message?: string
    vehicle?: string
    amount?: string
    dates?: string
  }
}

type AudienceType = 'customer' | 'owner' | 'driver' | 'custom'

export function WhatsAppClientWrapper({
  templates,
  customers,
  owners,
  drivers,
  recentLogs,
  prefill,
}: WhatsAppClientWrapperProps) {
  const router = useRouter()

  const initialAudience: AudienceType = prefill?.phone ? 'custom' : 'customer'
  const [audience, setAudience] = useState<AudienceType>(initialAudience)
  const [searchQuery, setSearchQuery] = useState('')

  const [selectedContactId, setSelectedContactId] = useState<string>(customers[0]?.id || '')
  const [customPhone, setCustomPhone] = useState(prefill?.phone || '')
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>(
    prefill?.message ? '__custom__' : templates[0]?.template_key || 'booking_confirmation'
  )
  const [customMessage, setCustomMessage] = useState<string>(prefill?.message || '')

  // Dynamic Sri Lankan template variable inputs
  const [varName, setVarName] = useState(prefill?.name || '')
  const [varVehicleNo, setVarVehicleNo] = useState(prefill?.vehicle || '')
  const [varAmount, setVarAmount] = useState(prefill?.amount || '')
  const [varDates, setVarDates] = useState(prefill?.dates || new Date().toISOString().slice(0, 10))

  const [copied, setCopied] = useState(false)
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const currentContacts = useMemo(() => {
    const list =
      audience === 'customer'
        ? customers
        : audience === 'owner'
        ? owners
        : audience === 'driver'
        ? drivers
        : []
    if (!searchQuery.trim()) return list
    const q = searchQuery.toLowerCase()
    return list.filter((c) => {
      const text = `${c.full_name} ${c.mobile || ''} ${c.whatsapp || ''} ${c.customer_code || ''} ${
        c.owner_number || ''
      } ${c.driver_code || ''}`.toLowerCase()
      return text.includes(q)
    })
  }, [audience, customers, owners, drivers, searchQuery])

  const selectedContact = useMemo(() => {
    const pool =
      audience === 'customer' ? customers : audience === 'owner' ? owners : audience === 'driver' ? drivers : []
    return pool.find((c) => c.id === selectedContactId) || null
  }, [audience, customers, owners, drivers, selectedContactId])

  const activeTemplate = useMemo(
    () => templates.find((t) => t.template_key === selectedTemplateKey) || null,
    [templates, selectedTemplateKey]
  )

  const handleAudienceSwitch = (next: AudienceType) => {
    setAudience(next)
    setSearchQuery('')
    const pool = next === 'customer' ? customers : next === 'owner' ? owners : next === 'driver' ? drivers : []
    setSelectedContactId(pool[0]?.id || '')
  }

  const effectiveName = (varName || selectedContact?.full_name || 'Valued Client').trim()
  const effectivePhoneRaw =
    audience === 'custom' ? customPhone : selectedContact?.whatsapp || selectedContact?.mobile || ''
  const normalizedPhone = formatWhatsAppPhone(effectivePhoneRaw)

  const renderedMessage = useMemo(() => {
    let msg =
      selectedTemplateKey === '__custom__'
        ? customMessage
        : customMessage || activeTemplate?.message_body || ''

    const replVehicle = varVehicleNo.trim() || 'Assigned Vehicle'
    const replAmount = varAmount.trim() || 'LKR 0.00'
    const replDates = varDates.trim() || new Date().toISOString().slice(0, 10)

    const replacements: Record<string, string> = {
      '{{name}}': effectiveName,
      '{{vehicle_no}}': replVehicle,
      '{{amount}}': replAmount,
      '{{dates}}': replDates,
      '{{CustomerName}}': effectiveName,
      '{{VehicleName}}': replVehicle,
      '{{RegistrationNumber}}': replVehicle,
      '{{RentalStart}}': replDates,
      '{{RentalEnd}}': replDates,
      '{{Amount}}': replAmount,
      '{{BalanceDue}}': replAmount,
      '{{DueDate}}': replDates,
      '{{BookingNumber}}': 'TT-BK-REF',
      '{{QuotationNumber}}': 'TT-QT-REF',
      '{{InvoiceNumber}}': 'TT-IN-REF',
      '{{ReceiptNumber}}': 'RCT-REF',
    }

    Object.entries(replacements).forEach(([token, value]) => {
      msg = msg.split(token).join(value)
    })

    return msg
  }, [selectedTemplateKey, customMessage, activeTemplate, effectiveName, varVehicleNo, varAmount, varDates])

  const handleOpenWhatsApp = async () => {
    if (!normalizedPhone) {
      alert('Please select a contact with a valid Sri Lankan Mobile / WhatsApp number or enter one manually.')
      return
    }
    if (!renderedMessage.trim()) {
      alert('Message text cannot be empty.')
      return
    }

    setSending(true)
    try {
      await logCommunicationAction({
        channel: 'whatsapp',
        recipient_type: audience === 'custom' ? 'other' : audience,
        recipient_id: selectedContact?.id || null,
        recipient_address: normalizedPhone,
        template_key: selectedTemplateKey === '__custom__' ? 'custom_message' : selectedTemplateKey,
        subject: activeTemplate?.template_name || 'WhatsApp Message',
        message: renderedMessage,
        status: 'opened',
        metadata: {
          recipient_name: effectiveName,
          raw_phone: effectivePhoneRaw,
        },
      })

      const url = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(renderedMessage)}`
      window.open(url, '_blank')
      setToast(`Logged & opened WhatsApp for ${effectiveName} (+${normalizedPhone}).`)
      setTimeout(() => setToast(null), 4000)
      router.refresh()
    } finally {
      setSending(false)
    }
  }

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(renderedMessage)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="underline text-[11px] font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Composer */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-xs">
          {/* Audience Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <button
              type="button"
              onClick={() => handleAudienceSwitch('customer')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                audience === 'customer'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Users size={14} /> Customers ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => handleAudienceSwitch('owner')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                audience === 'owner'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserCog size={14} /> Vehicle Owners ({owners.length})
            </button>
            <button
              type="button"
              onClick={() => handleAudienceSwitch('driver')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                audience === 'driver'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Car size={14} /> Drivers ({drivers.length})
            </button>
            <button
              type="button"
              onClick={() => handleAudienceSwitch('custom')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                audience === 'custom'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Phone size={14} /> Direct Number
            </button>
          </div>

          {/* Search & Contact Selection */}
          {audience === 'custom' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Recipient Phone Number *
                </label>
                <input
                  type="text"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="0771234567 or +94771234567"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Message Template
                </label>
                <select
                  value={selectedTemplateKey}
                  onChange={(e) => {
                    setSelectedTemplateKey(e.target.value)
                    if (e.target.value !== '__custom__') setCustomMessage('')
                  }}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                >
                  {templates.map((t) => (
                    <option key={t.template_key} value={t.template_key}>
                      {t.template_name}
                    </option>
                  ))}
                  <option value="__custom__">Custom Blank Message</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Instant Search Contact
                  </label>
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value)
                        const q = e.target.value.toLowerCase()
                        const pool =
                          audience === 'customer' ? customers : audience === 'owner' ? owners : drivers
                        const firstMatch = pool.find((c) =>
                          `${c.full_name} ${c.mobile || ''} ${c.whatsapp || ''}`.toLowerCase().includes(q)
                        )
                        if (firstMatch) setSelectedContactId(firstMatch.id)
                      }}
                      placeholder="Search by name, phone, code..."
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Message Template
                  </label>
                  <select
                    value={selectedTemplateKey}
                    onChange={(e) => {
                      setSelectedTemplateKey(e.target.value)
                      if (e.target.value !== '__custom__') setCustomMessage('')
                    }}
                    className="w-full p-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                  >
                    {templates.map((t) => (
                      <option key={t.template_key} value={t.template_key}>
                        {t.template_name}
                      </option>
                    ))}
                    <option value="__custom__">Custom Blank Message</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Select Recipient ({currentContacts.length} matched)
                </label>
                <select
                  value={selectedContactId}
                  onChange={(e) => setSelectedContactId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                >
                  {currentContacts.length === 0 ? (
                    <option value="">No matching contacts found</option>
                  ) : (
                    currentContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} — {c.whatsapp || c.mobile || 'No Phone'}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          )}

          {/* Auto-Fill Variable Overrides */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 space-y-2.5 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 block">
              Template Variables Auto-Fill
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[10px] text-slate-500 font-semibold block mb-1">{'{{name}}'}</label>
                <input
                  type="text"
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder={selectedContact?.full_name || 'Contact Name'}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold block mb-1">{'{{vehicle_no}}'}</label>
                <input
                  type="text"
                  value={varVehicleNo}
                  onChange={(e) => setVarVehicleNo(e.target.value)}
                  placeholder="e.g. WP CBA-7890"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold block mb-1">{'{{amount}}'}</label>
                <input
                  type="text"
                  value={varAmount}
                  onChange={(e) => setVarAmount(e.target.value)}
                  placeholder="e.g. LKR 45,000"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold block mb-1">{'{{dates}}'}</label>
                <input
                  type="text"
                  value={varDates}
                  onChange={(e) => setVarDates(e.target.value)}
                  placeholder="Dates / Period"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Editable Body */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Message Content (Editable)
              </label>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                Target: {normalizedPhone ? `+${normalizedPhone}` : 'No valid phone'}
              </span>
            </div>
            <textarea
              rows={5}
              value={selectedTemplateKey === '__custom__' ? customMessage : customMessage || activeTemplate?.message_body || ''}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Write your WhatsApp message..."
              className="w-full p-3 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-mono leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              <span>{copied ? 'Copied!' : 'Copy Rendered Text'}</span>
            </button>

            <button
              type="button"
              disabled={sending || !normalizedPhone}
              onClick={handleOpenWhatsApp}
              className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-xl text-xs shadow-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send size={15} />
              <span>{sending ? 'Logging...' : 'Send via WhatsApp'}</span>
            </button>
          </div>
        </div>

        {/* Live Preview */}
        <div className="space-y-6">
          <div className="bg-emerald-950/15 dark:bg-emerald-950/30 border border-emerald-500/20 rounded-2xl p-6 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider">
                <MessageSquare size={16} />
                <span>Live WhatsApp Preview</span>
              </div>
              {normalizedPhone && (
                <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded">
                  wa.me/{normalizedPhone}
                </span>
              )}
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-sans leading-relaxed shadow-2xs min-h-[120px]">
              {renderedMessage || 'Select a template or enter a message to preview...'}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Sri Lankan local formats (<span className="font-mono">07XXXXXXXX</span>) automatically normalize to <span className="font-mono">947XXXXXXXX</span> and every click is recorded in communication history.
            </p>
          </div>
        </div>
      </div>

      {/* Logged History */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
            <Clock size={15} className="text-emerald-500" />
            <span>Recent WhatsApp Dispatch History</span>
          </h2>
          <span className="text-xs text-slate-400">{recentLogs.length} recent logs</span>
        </div>

        {recentLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 italic">
            No WhatsApp communications logged yet. Send a message above to start tracking.
          </div>
        ) : (
          <div className="space-y-2">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      +{log.recipient_address}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                      {log.recipient_type}
                    </span>
                    {log.subject && <span className="font-semibold text-slate-700 dark:text-slate-200">{log.subject}</span>}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 whitespace-pre-line text-[11px]">{log.message}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase inline-block">
                    {log.status}
                  </span>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {new Date(log.created_at).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
