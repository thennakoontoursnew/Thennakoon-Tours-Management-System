'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import type { DocumentEntityType } from '@/lib/documents/document-types'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface SyncPcloudDocumentsButtonProps {
  entityType: DocumentEntityType
  entityId: string
  onSynced?: (importedCount: number) => void
  className?: string
  compact?: boolean
}

export function SyncPcloudDocumentsButton({
  entityType,
  entityId,
  onSynced,
  className = '',
  compact = false,
}: SyncPcloudDocumentsButtonProps) {
  const router = useRouter()
  const [syncing, setSyncing] = useState(false)

  const handleSync = async () => {
    if (syncing || !entityId) return
    setSyncing(true)
    try {
      const res = await apiRequestJson<{
        importedCount?: number
        totalFound?: number
        folderPath?: string
      }>('/api/documents/sync', 'POST', {
        entityType,
        entityId,
      })

      if (!res.success) {
        toast.error(res.error || 'Failed to sync documents from pCloud.')
        return
      }

      const importedCount = Number(res.importedCount || 0)
      const totalFound = Number(res.totalFound || 0)

      if (importedCount > 0) {
        toast.success(`Synced ${importedCount} new file(s) from pCloud`)
      } else if (totalFound > 0) {
        toast.info(`All ${totalFound} pCloud file(s) are already in sync.`)
      } else {
        toast.info('Synced 0 new file(s) — pCloud folder is currently empty.')
      }

      onSynced?.(importedCount)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unexpected error syncing pCloud folder.')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleSync}
      disabled={syncing}
      title="Scan entity pCloud folder and import newly placed files"
      className={`inline-flex items-center gap-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-bold transition-colors disabled:opacity-50 cursor-pointer ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      } ${className}`}
    >
      <RefreshCw size={compact ? 11 : 13} className={syncing ? 'animate-spin' : ''} />
      <span>{syncing ? 'Syncing pCloud...' : 'Sync from pCloud'}</span>
    </button>
  )
}
