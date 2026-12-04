'use client'

import { useState } from 'react'
import { MessageCircle, Loader2, Check } from 'lucide-react'
import {
  sendFleetWhatsAppAlertAction,
  type SendFleetWhatsAppAlertInput,
  type SendFleetWhatsAppAlertResult,
} from '@/lib/actions/whatsapp-actions'

interface SendWhatsAppAlertButtonProps {
  payload: SendFleetWhatsAppAlertInput
  variant?: 'compact' | 'pill' | 'banner'
  label?: string
  onSent?: (result: SendFleetWhatsAppAlertResult) => void
}

export function SendWhatsAppAlertButton({
  payload,
  variant = 'pill',
  label = 'Send WhatsApp Alert',
  onSent,
}: SendWhatsAppAlertButtonProps) {
  const [sending, setSending] = useState(false)
  const [sentState, setSentState] = useState<'idle' | 'sent' | 'opened'>('idle')

  const handleClick = async () => {
    if (sending) return
    setSending(true)
    try {
      const res = await sendFleetWhatsAppAlertAction(payload)
      if (!res.success) {
        alert(res.error || 'Failed to send WhatsApp alert.')
        return
      }
      if (res.status === 'sent') {
        setSentState('sent')
      } else {
        setSentState('opened')
        if (res.waUrl) {
          window.open(res.waUrl, '_blank', 'noopener,noreferrer')
        }
      }
      onSent?.(res)
      window.setTimeout(() => setSentState('idle'), 4000)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to send WhatsApp alert.')
    } finally {
      setSending(false)
    }
  }

  const baseClass =
    variant === 'compact'
      ? 'px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0'
      : variant === 'banner'
        ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 shrink-0'
        : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0'

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={sending}
      className={baseClass}
      title={`Send WhatsApp alert to ${payload.recipientName || payload.responsibleParty || 'contact'}`}
    >
      {sending ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : sentState !== 'idle' ? (
        <Check className="w-3.5 h-3.5" />
      ) : (
        <MessageCircle className="w-3.5 h-3.5" />
      )}
      <span>
        {sending
          ? 'Sending...'
          : sentState === 'sent'
            ? 'Sent via API'
            : sentState === 'opened'
              ? 'WhatsApp Logged'
              : label}
      </span>
    </button>
  )
}
