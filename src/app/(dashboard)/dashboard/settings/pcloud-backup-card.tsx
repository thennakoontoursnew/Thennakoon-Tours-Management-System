'use client'

import { useState } from 'react'
import {
  Cloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FolderTree,
  Globe,
  KeyRound,
  RefreshCw,
} from 'lucide-react'
import { testPcloudConnectionAction } from './settings-actions'
import type {
  PcloudAuthMode,
  PcloudConfigStatus,
  PcloudConnectionTestResult,
} from '@/lib/storage/pcloud-sync'

interface PcloudBackupCardProps {
  initialStatus: PcloudConfigStatus
}

function getAuthModeLabel(mode: PcloudAuthMode): string {
  if (mode === 'oauth') return 'Connected via OAuth Token'
  if (mode === 'direct_auth') return 'Connected via Direct Auth'
  return 'Not Configured'
}

function formatBytesToReadable(bytes?: number | null): string | null {
  if (typeof bytes !== 'number' || bytes < 0) return null
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(2)} GB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(1)} MB`
}

const MIRROR_FOLDERS = [
  'Invoices',
  'Receipts',
  'Quotations',
  'Agreements/User',
  'Agreements/Owner',
  'Vouchers',
  'Vehicles',
  'Inspections',
  'Signatures',
]

export function PcloudBackupCard({ initialStatus }: PcloudBackupCardProps) {
  const [status, setStatus] = useState<PcloudConfigStatus>(initialStatus)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<PcloudConnectionTestResult | null>(null)

  const handleTestConnection = async () => {
    if (testing) return
    setTesting(true)
    try {
      const result = await testPcloudConnectionAction()
      setTestResult(result)
      setStatus((prev) => ({
        ...prev,
        authMode: result.authMode,
        region: result.region,
        baseUrl: result.baseUrl,
        regionVerified: result.ok,
        rootFolder: result.rootFolder,
      }))
    } catch (err: unknown) {
      setTestResult({
        ok: false,
        authMode: status.authMode,
        region: status.region,
        baseUrl: status.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        error: err instanceof Error ? err.message : 'Failed to verify pCloud connection.',
        testedAt: new Date().toISOString(),
      })
    } finally {
      setTesting(false)
    }
  }

  const isConfigured = status.authMode !== 'not_configured'
  const badgeClasses = isConfigured
    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'

  const usedLabel = formatBytesToReadable(testResult?.usedQuotaBytes)
  const totalLabel = formatBytesToReadable(testResult?.totalQuotaBytes)
  const folderCount = testResult?.createdFolders?.length ?? 0

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-sm">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-2 h-5 bg-amber-400 rounded-full" />
          <div>
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Cloud size={16} className="text-amber-500" />
              <span>pCloud Hybrid Cloud Backup & Sync</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Primary files stay fast on Supabase Storage with automatic categorized backups on pCloud.
            </p>
          </div>
        </div>
        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${badgeClasses}`}>
          {getAuthModeLabel(status.authMode)}
        </span>
      </div>

      <div className="p-6 space-y-5">
        {/* Live Test Feedback */}
        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              testResult.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 size={16} className="shrink-0 text-emerald-500 mt-0.5" />
            ) : (
              <AlertCircle size={16} className="shrink-0 text-rose-500 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-bold">
                {testResult.ok
                  ? `Verified ${getAuthModeLabel(testResult.authMode)} (${testResult.region}) & synced ${folderCount || MIRROR_FOLDERS.length} categorized folders under ${testResult.rootFolder}`
                  : 'pCloud connection check failed'}
              </p>
              {testResult.ok ? (
                <p className="text-[11px] opacity-90">
                  {testResult.accountEmail ? `Account: ${testResult.accountEmail}` : 'API /userinfo verified'}
                  {` · Region: ${testResult.region} (${testResult.baseUrl})`}
                  {usedLabel && totalLabel ? ` · Storage: ${usedLabel} / ${totalLabel}` : ''}
                </p>
              ) : (
                <p className="text-[11px] opacity-90">{testResult.error}</p>
              )}
            </div>
          </div>
        )}

        {/* Configuration Summary Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <KeyRound size={12} className="text-amber-500" />
              <span>Auth Mode</span>
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {getAuthModeLabel(status.authMode)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {status.authMode === 'oauth'
                ? 'Using PCLOUD_ACCESS_TOKEN'
                : status.configuredEmailMasked || 'Set PCLOUD_EMAIL & PCLOUD_PASSWORD'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Globe size={12} className="text-amber-500" />
              <span>Active Region</span>
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>{status.region === 'EU' ? 'EU (Europe Data Center)' : 'US (United States)'}</span>
              {status.regionVerified && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold uppercase">
                  Verified
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">{status.baseUrl}</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <FolderTree size={12} className="text-amber-500" />
              <span>Root Backup Folder</span>
            </div>
            <div className="text-xs font-bold font-mono text-slate-900 dark:text-white truncate">
              {status.rootFolder}
            </div>
            <div className="text-[11px] text-slate-500">Pre-creates all 9 backup directories</div>
          </div>
        </div>

        {/* Mirrored Folder Map & Test Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Mirrored paths:</span>
            {MIRROR_FOLDERS.map((folder) => (
              <span
                key={folder}
                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[10px] font-semibold"
              >
                /{folder}
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer shadow-xs disabled:opacity-50 transition-colors"
          >
            {testing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            <span>{testing ? 'Testing pCloud...' : 'Test pCloud Connection'}</span>
          </button>
        </div>

        {!isConfigured && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
            Configure <code className="font-mono font-bold">PCLOUD_ACCESS_TOKEN</code> (OAuth) or{' '}
            <code className="font-mono font-bold">PCLOUD_EMAIL</code> +{' '}
            <code className="font-mono font-bold">PCLOUD_PASSWORD</code> (Direct Auth) along with{' '}
            <code className="font-mono font-bold">PCLOUD_REGION</code> (<code className="font-mono">US</code> /{' '}
            <code className="font-mono">EU</code>) and <code className="font-mono font-bold">PCLOUD_ROOT_FOLDER</code>{' '}
            in your environment settings to activate background sync.
          </div>
        )}
      </div>
    </div>
  )
}
