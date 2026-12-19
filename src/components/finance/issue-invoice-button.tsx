'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

export function IssueInvoiceButton({
  invoiceId,
  invoiceNumber,
}: {
  invoiceId: string
  invoiceNumber?: string | null
}) {
  const router = useRouter()
  const [issuing, setIssuing] = useState(false)

  const handleIssue = async () => {
    if (issuing) return
    setIssuing(true)
    try {
      const res = await apiRequestJson('/api/invoices', 'PATCH', {
        action: 'issue',
        id: invoiceId,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to issue invoice.')
        return
      }
      toast.success(
        invoiceNumber ? `Invoice ${invoiceNumber} issued.` : 'Invoice issued successfully.'
      )
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to issue invoice.')
    } finally {
      setIssuing(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleIssue}
      disabled={issuing}
      className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-500 flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-60 transition-colors"
    >
      {issuing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
      <span>{issuing ? 'Issuing...' : 'Issue Invoice'}</span>
    </button>
  )
}
