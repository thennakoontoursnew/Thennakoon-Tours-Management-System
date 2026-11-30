'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  MessageSquareText,
  Send,
  Users,
  Settings,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  Smartphone,
} from 'lucide-react'
import { formatWhatsAppPhone } from '@/lib/utils/whatsapp'
import { dispatchSmsAction, SmsRecipientInput } from './sms-actions'

interface ContactRecord {
  id: string
  full_name: string
  mobile?: string | null
  whatsapp?: string | null
}

interface TemplateRecord {
  template_key: string
  template_name: string
  message_body: string
}

interface LogRecord {
  id: string
  recipient_type: string
  recipient_address: string
  subject: string | null
  message: string
  status: string
  metadata?: Record<string, unknown> | null
  created_at: string
}

interface SmsClientWrapperProps {
  templates: TemplateRecord[]
  customers: ContactRecord[]
  owners: ContactRecord[]
  drivers: ContactRecord[]
  recentLogs: LogRecord[]
  gatewayStatus: {
    enabled: boolean
    configured: boolean
    provider: string
    senderId: string
  }
  prefill?: { phone?: string; name?: string; message?: string }
}

function calculateSmsMetrics(text: string) {
  const len = text.length
  // Basic check if any non-ASCII char requires UCS-2 (70/67 chars per segment vs GSM-7 160/153)
  const isUnicode = /[^\x00-\x7F]/.test(text)
  const singleLimit = isUnicode ? 70 : 160
  const concatLimit = isUnicode ? 67 : 153
  const segments = len === 0 ? 1 : len <= singleLimit ? 1 : Math.ceil(len / concatLimit)
  return { length: len, singleLimit, segments, isUnicode }
}

export function SmsClientWrapper({
  templates,
  customers,
  owners,
  drivers,
  recentLogs,
  gatewayStatus,
  prefill,
}: SmsClientWrapperProps) {
  const router = useRouter()

  const [mode, setMode] = useState<'single' | 'bulk'>('single')
  const [audienceGroup, setAudienceGroup] = useState<'customer' | 'driver' | 'owner' | 'custom'>(
    prefill?.phone ? 'custom' : 'customer'
  )
  const [selectedSingleId, setSelectedSingleId] = useState<string>(customers[0]?.id || '')
  const [customPhone, setCustomPhone] = useState(prefill?.phone || '')

  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>(
    prefill?.message ? '__custom__' : templates[0]?.template_key || '__custom__'
  )
  const [messageBody, setMessageBody] = useState<string>(prefill?.message || templates[0]?.message_body || '')
  const [varName, setVarName] = useState(prefill?.name || '')
  const [varVehicleNo, setVarVehicleNo] = useState('')
  const [varAmount, setVarAmount] = useState('')
  const [varDates, setVarDates] = useState(new Date().toISOString().slice(0, 10))

  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'info' | 'error'
    text: string
    smsUri?: string
  } | null>(null)

  const handleGroupChange = (nextGroup: 'customer' | 'driver' | 'owner' | 'custom') => {
    setAudienceGroup(nextGroup)
    const pool =
      nextGroup === 'customer' ? customers : nextGroup === 'owner' ? owners : nextGroup === 'driver' ? drivers : []
    setSelectedSingleId(pool[0]?.id || '')
  }

  const handleTemplateSelect = (key: string) => {
    setSelectedTemplateKey(key)
    if (key === '__custom__') return
    const tmpl = templates.find((t) => t.template_key === key)
    if (tmpl) setMessageBody(tmpl.message_body)
  }

  const singlePool = useMemo(() => {
    if (audienceGroup === 'customer') return customers
    if (audienceGroup === 'owner') return owners
    if (audienceGroup === 'driver') return drivers
    return []
  }, [audienceGroup, customers, owners, drivers])

  const selectedSingleContact = singlePool.find((c) => c.id === selectedSingleId) || null

  const bulkRecipients: SmsRecipientInput[] = useMemo(() => {
    const groupType = audienceGroup === 'custom' ? 'customer' : audienceGroup
    const list =
      groupType === 'customer' ? customers : groupType === 'owner' ? owners : drivers
    return list
      .filter((c) => formatWhatsAppPhone(c.mobile || c.whatsapp).length >= 9)
      .map((c) => ({
        recipient_type: groupType,
        recipient_id: c.id,
        name: c.full_name,
        phone: String(c.mobile || c.whatsapp),
      }))
  }, [audienceGroup, customers, owners, drivers])

  const renderedText = useMemo(() => {
    let txt = messageBody || ''
    const displayName =
      mode === 'bulk'
        ? varName.trim() || 'Valued Client'
        : (varName || selectedSingleContact?.full_name || 'Valued Client').trim()

    const pairs: Record<string, string> = {
      '{{name}}': displayName,
      '{{vehicle_no}}': varVehicleNo.trim() || 'Vehicle',
      '{{amount}}': varAmount.trim() || 'LKR 0.00',
      '{{dates}}': varDates.trim() || new Date().toISOString().slice(0, 10),
      '{{CustomerName}}': displayName,
    }
    Object.entries(pairs).forEach(([tok, val]) => {
      txt = txt.split(tok).join(val)
    })
    return txt
  }, [messageBody, mode, varName, varVehicleNo, varAmount, varDates, selectedSingleContact])

  const metrics = calculateSmsMetrics(renderedText)

  const handleDispatch = async (launchDeviceSms: boolean) => {
    let recipients: SmsRecipientInput[] = []

    if (mode === 'single') {
      if (audienceGroup === 'custom') {
        recipients = [
          {
            recipient_type: 'other',
            recipient_id: null,
            name: varName.trim() || 'Recipient',
            phone: customPhone,
          },
        ]
      } else if (selectedSingleContact) {
        const rawPhone = selectedSingleContact.mobile || selectedSingleContact.whatsapp || ''
        recipients = [
          {
            recipient_type: audienceGroup,
            recipient_id: selectedSingleContact.id,
            name: selectedSingleContact.full_name,
            phone: rawPhone,
          },
        ]
      }
    } else {
      recipients = bulkRecipients
    }

    const validCount = recipients.filter((r) => formatWhatsAppPhone(r.phone).length >= 9).length
    if (validCount === 0) {
      setStatusBanner({
        type: 'error',
        text: 'Selected contact or group has no valid Sri Lankan mobile numbers.',
      })
      return
    }

    setSending(true)
    setStatusBanner(null)
    try {
      const res = await dispatchSmsAction({
        mode,
        recipients,
        templateKey: selectedTemplateKey,
        message: renderedText,
        segments: metrics.segments,
      })

      if (!res.success) {
        setStatusBanner({ type: 'error', text: res.error || 'Failed to dispatch SMS.' })
        return
      }

      if (launchDeviceSms && res.smsUri) {
        window.location.href = res.smsUri
      }

      setStatusBanner({
        type: res.gatewayUsed && (res.failedCount || 0) === 0 ? 'success' : 'info',
        text: res.gatewayUsed
          ? `Gateway dispatch finished: ${res.sentCount} sent, ${res.failedCount} failed.`
          : `SMS logged cleanly (${res.sentCount} recipient${(res.sentCount || 0) > 1 ? 's' : ''}) with instant device SMS launcher ready.`,
        smsUri: res.smsUri,
      })
      router.refresh()
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Gateway Config Notice */}
      <div
        className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
          gatewayStatus.configured
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
            : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300'
        }`}
      >
        <div className="flex items-start gap-3">
          {gatewayStatus.configured ? (
            <CheckCircle2 size={18} className="text-emerald-500 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-amber-500 shrink-0 mt-0.5" />
          )}
          <div>
            <span className="font-bold block">
              {gatewayStatus.configured
                ? `Live SMS Gateway Active (${gatewayStatus.provider} • Sender ID: ${gatewayStatus.senderId})`
                : 'SMS Gateway API Optional — Instant Device SMS & Audit Logging Ready'}
            </span>
            <span className="text-[11px] opacity-90">
              {gatewayStatus.configured
                ? 'Messages dispatch automatically via your configured SMS Gateway HTTP endpoint and log below.'
                : 'Send directly via device/web SMS app (sms: fallback) with full logging, or configure Dialog BizSMS / Mobitel / Notify.lk / Twilio keys in Company Settings.'}
            </span>
          </div>
        </div>

        <Link
          href="/dashboard/settings"
          className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-white flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <Settings size={13} /> Gateway Settings
        </Link>
      </div>

      {statusBanner && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : statusBanner.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
              : 'bg-blue-500/10 border-blue-500/20 text-blue-600 dark:text-blue-400'
          }`}
        >
          <span className="font-semibold">{statusBanner.text}</span>
          {statusBanner.smsUri && (
            <a
              href={statusBanner.smsUri}
              className="px-3 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px] inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
            >
              <Smartphone size={12} /> Open in Device SMS App
            </a>
          )}
        </div>
      )}

      {/* Composer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-xs">
          {/* Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  mode === 'single'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Single Recipient
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('bulk')
                  if (audienceGroup === 'custom') setAudienceGroup('customer')
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-all ${
                  mode === 'bulk'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Users size={13} /> Bulk Broadcast
              </button>
            </div>

            <div className="text-[11px] font-mono text-slate-400">
              {mode === 'bulk'
                ? `${bulkRecipients.length} target mobile numbers`
                : selectedSingleContact
                ? `+${formatWhatsAppPhone(selectedSingleContact.mobile || selectedSingleContact.whatsapp)}`
                : customPhone
                ? `+${formatWhatsAppPhone(customPhone)}`
                : 'Select contact'}
            </div>
          </div>

          {/* Recipient & Template Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Recipient Group
              </label>
              <select
                value={audienceGroup}
                onChange={(e) =>
                  handleGroupChange(e.target.value as 'customer' | 'driver' | 'owner' | 'custom')
                }
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="customer">Active Customers ({customers.length})</option>
                <option value="driver">Active Drivers ({drivers.length})</option>
                <option value="owner">Vehicle Owners ({owners.length})</option>
                {mode === 'single' && <option value="custom">Custom Mobile Number</option>}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                SMS Template
              </label>
              <select
                value={selectedTemplateKey}
                onChange={(e) => handleTemplateSelect(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                {templates.map((t) => (
                  <option key={t.template_key} value={t.template_key}>
                    {t.template_name}
                  </option>
                ))}
                <option value="__custom__">Custom SMS Text</option>
              </select>
            </div>
          </div>

          {mode === 'single' && (
            <div className="text-xs">
              {audienceGroup === 'custom' ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Mobile Phone Number *
                  </label>
                  <input
                    type="text"
                    value={customPhone}
                    onChange={(e) => setCustomPhone(e.target.value)}
                    placeholder="+94 77 123 4567"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Select Recipient
                  </label>
                  <select
                    value={selectedSingleId}
                    onChange={(e) => setSelectedSingleId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
                  >
                    {singlePool.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} ({c.mobile || c.whatsapp || 'No Phone'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Variable Quick Fill */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <input
              type="text"
              value={varName}
              onChange={(e) => setVarName(e.target.value)}
              placeholder="Name variable"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850"
            />
            <input
              type="text"
              value={varVehicleNo}
              onChange={(e) => setVarVehicleNo(e.target.value)}
              placeholder="Vehicle No"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850"
            />
            <input
              type="text"
              value={varAmount}
              onChange={(e) => setVarAmount(e.target.value)}
              placeholder="Amount (e.g. LKR 25,000)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850"
            />
            <input
              type="text"
              value={varDates}
              onChange={(e) => setVarDates(e.target.value)}
              placeholder="Dates / Period"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850"
            />
          </div>

          {/* Message Body */}
          <div>
            <textarea
              rows={4}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder="Write SMS body..."
              className="w-full p-3 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px]">
              <span
                className={`font-mono font-bold ${
                  metrics.segments > 1 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'
                }`}
              >
                {metrics.length} / {metrics.singleLimit} chars ({metrics.segments} SMS segment
                {metrics.segments > 1 ? 's' : ''}{metrics.isUnicode ? ' • Unicode' : ''})
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(renderedText)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1800)
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                {!gatewayStatus.configured && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleDispatch(true)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Smartphone size={14} />
                    <span>Log &amp; Open Device SMS</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => handleDispatch(false)}
                  className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send size={14} />
                  <span>
                    {sending
                      ? 'Sending...'
                      : gatewayStatus.configured
                      ? mode === 'bulk'
                        ? `Send Bulk SMS (${bulkRecipients.length})`
                        : 'Send via SMS Gateway'
                      : mode === 'bulk'
                      ? `Dispatch Bulk Log (${bulkRecipients.length})`
                      : 'Record & Queue SMS'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Rendered Preview Box */}
        <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider">
            <MessageSquareText size={16} />
            <span>Rendered SMS Preview</span>
          </div>
          <div className="p-4 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-sans text-slate-800 dark:text-slate-200 whitespace-pre-wrap min-h-[110px]">
            {renderedText || 'Enter SMS text to preview rendered message...'}
          </div>
          <div className="text-[11px] text-slate-500 space-y-1">
            <p>
              <strong>Sender ID:</strong> <span className="font-mono">{gatewayStatus.senderId}</span>
            </p>
            <p>
              <strong>Mode:</strong> {mode === 'bulk' ? `Bulk (${bulkRecipients.length} recipients)` : 'Single Recipient'}
            </p>
          </div>
        </div>
      </div>

      {/* SMS Sent History Log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
            <Clock size={15} className="text-amber-500" />
            <span>Sent SMS Dispatch History</span>
          </h2>
          <span className="text-xs text-slate-400">{recentLogs.length} recent records</span>
        </div>

        {recentLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 italic">No SMS dispatches logged yet.</div>
        ) : (
          <div className="space-y-2">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      +{log.recipient_address}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                      {log.recipient_type}
                    </span>
                    {log.subject && <span className="text-[11px] font-semibold">{log.subject}</span>}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-[11px] whitespace-pre-line">{log.message}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase inline-block ${
                      log.status === 'sent'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : log.status === 'failed'
                        ? 'bg-rose-500/10 text-rose-500'
                        : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                    }`}
                  >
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
