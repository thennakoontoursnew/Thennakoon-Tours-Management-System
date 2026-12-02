'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export type AppToastType = 'success' | 'error' | 'info'

export interface AppToastItem {
  id: number
  type: AppToastType
  message: string
}

const TOAST_EVENT = 'thennakoon:toast'
let nextToastId = 1

/**
 * Fires a lightweight non-blocking application toast across dashboard client views.
 */
export function showToast(type: AppToastType, message: string) {
  if (typeof window === 'undefined' || !message) return
  window.dispatchEvent(
    new CustomEvent<AppToastItem>(TOAST_EVENT, {
      detail: { id: nextToastId++, type, message },
    })
  )
}

export const toast = {
  success: (message: string) => showToast('success', message),
  error: (message: string) => showToast('error', message),
  info: (message: string) => showToast('info', message),
}

export function AppToaster() {
  const [items, setItems] = useState<AppToastItem[]>([])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<AppToastItem>).detail
      if (!detail) return
      setItems((prev) => [...prev.slice(-3), detail])
      setTimeout(() => {
        setItems((prev) => prev.filter((it) => it.id !== detail.id))
      }, 4500)
    }
    window.addEventListener(TOAST_EVENT, handler)
    return () => window.removeEventListener(TOAST_EVENT, handler)
  }, [])

  if (items.length === 0) return null

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none print:hidden"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className={`pointer-events-auto p-3.5 rounded-xl border shadow-lg text-xs font-semibold flex items-start justify-between gap-3 backdrop-blur-sm ${
            item.type === 'success'
              ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : item.type === 'error'
              ? 'bg-rose-50/95 dark:bg-rose-950/95 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-slate-900/95 border-slate-700 text-slate-100'
          }`}
        >
          <div className="flex items-start gap-2 leading-relaxed">
            {item.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
            ) : item.type === 'error' ? (
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
            ) : (
              <Info size={15} className="shrink-0 mt-0.5" />
            )}
            <span>{item.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setItems((prev) => prev.filter((it) => it.id !== item.id))}
            className="text-current opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
