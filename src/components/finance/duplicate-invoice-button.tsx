'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Loader2 } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface DuplicateInvoiceButtonProps {
  invoiceId: string
  invoiceNumber?: string | null
  className?: string
  label?: string
}

export function DuplicateInvoiceButton({
  invoiceId,
  invoiceNumber,
  className,
  label = 'Duplicate Invoice',
}: DuplicateInvoiceButtonProps) {
  const router = useRouter()
  const [duplicating, setDuplicating] = useState(false)

  const handleDuplicate = async () => {
    if (duplicating) return
    setDuplicating(true)
    try {
      const res = await apiRequestJson<{ invoiceId?: string; invoiceNumber?: string }>(
        '/api/invoices',
        'POST',
        { action: 'duplicate', id: invoiceId }
      )
      if (!res.success || !res.invoiceId) {
        toast.error(res.error || 'Failed to duplicate invoice.')
        return
      }
      toast.success(
        res.invoiceNumber
          ? `Duplicated ${invoiceNumber || 'invoice'} as Draft ${res.invoiceNumber}.`
          : 'Invoice duplicated as a new Draft.'
      )
      router.push(`/dashboard/invoices/${res.invoiceId}`)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to duplicate invoice.')
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDuplicate}
      disabled={duplicating}
      title="Clone into a new Draft invoice with the next sequential number"
      className={
        className ||
        'px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer transition-colors'
      }
    >
      {duplicating ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
      <span>{duplicating ? 'Duplicating...' : label}</span>
    </button>
  )
}
