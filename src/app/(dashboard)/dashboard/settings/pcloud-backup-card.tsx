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
  ShieldCheck,
} from 'lucide-react'
import type {
  PcloudAuthMode,
  PcloudConfigStatus,
  PcloudConnectionTestResult,
} from '@/lib/storage/pcloud-sync'

interface PcloudBackupCardProps {
  initialStatus: PcloudConfigStatus
}

function getAuthModeLabel(mode: PcloudAuthMode, hasStoredToken?: boolean): string {
  if (mode === 'oauth') return 'Connected via OAuth Token'
  if (mode === 'stored_token' || (mode === 'direct_auth' && hasStoredToken)) {
    return 'Connected via Saved Session Token'
  }
  if (mode === 'direct_auth') return 'Direct Auth (Verify Connection)'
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
  'Customers',
  'Owners',
  'Drivers',
  'Inspections',
  'Signatures',
]

export function PcloudBackupCard({ initialStatus }: PcloudBackupCardProps) {
  const [status, setStatus] = useState<PcloudConfigStatus>(initialStatus)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<PcloudConnectionTestResult | null>(null)
  const [showCodeEntry, setShowCodeEntry] = useState(false)
  const [verificationInput, setVerificationInput] = useState('')

  const runConnectionTest = async (codeOrToken?: string) => {
    if (testing) return
    setTesting(true)
    try {
      const trimmed = codeOrToken?.trim() || ''
      const normalized = trimmed.toLowerCase().startsWith('pcauth=')
        ? trimmed.slice(7).trim()
        : trimmed

      const response = await fetch('/api/settings/pcloud', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          normalized.length >= 20
            ? { action: 'save_token', token: normalized }
            : { action: 'test', code: trimmed || undefined }
        ),
      })
      const result = (await response.json()) as PcloudConnectionTestResult

      setTestResult(result)
      setStatus((prev) => ({
        ...prev,
        authMode: result.authMode,
        region: result.region,
        baseUrl: result.baseUrl,
        regionVerified: result.ok,
        hasStoredToken: result.hasStoredToken ?? prev.hasStoredToken,
        rootFolder: result.rootFolder,
      }))

      if (result.ok) {
        setShowCodeEntry(false)
        setVerificationInput('')
      } else if (
        result.needsCode ||
        /provide\s*['"]?code['"]?|verification code|access_token/i.test(result.error || '')
      ) {
        setShowCodeEntry(true)
      }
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

  const handleCodeOrTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!verificationInput.trim()) return
    await runConnectionTest(verificationInput)
  }

  const isConfigured = status.authMode !== 'not_configured' || status.hasStoredToken
  const isConnectedOrSaved =
    status.authMode === 'oauth' || status.authMode === 'stored_token' || status.regionVerified
  const badgeClasses = isConnectedOrSaved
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
          {testResult?.needsCode
            ? 'Verification Code Required'
            : getAuthModeLabel(status.authMode, status.hasStoredToken)}
        </span>
      </div>

      <div className="p-6 space-y-5">
        {/* Live Test Feedback */}
        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              testResult.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : testResult.needsCode
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 size={16} className="shrink-0 text-emerald-500 mt-0.5" />
            ) : (
              <AlertCircle
                size={16}
                className={`shrink-0 mt-0.5 ${
                  testResult.needsCode ? 'text-amber-500' : 'text-rose-500'
                }`}
              />
            )}
            <div className="space-y-1">
              <p className="font-bold">
                {testResult.ok
                  ? `Verified ${getAuthModeLabel(testResult.authMode, testResult.hasStoredToken)} (${testResult.region}) & synced ${folderCount || MIRROR_FOLDERS.length} categorized folders under ${testResult.rootFolder}`
                  : testResult.needsCode
                  ? `pCloud sent a verification code (${testResult.region} data center)`
                  : 'pCloud connection check failed'}
              </p>
              {testResult.ok ? (
                <p className="text-[11px] opacity-90">
                  {testResult.accountEmail
                    ? `Account: ${testResult.accountEmail}`
                    : 'API /userinfo verified'}
                  {` · Region: ${testResult.region} (${testResult.baseUrl})`}
                  {usedLabel && totalLabel ? ` · Storage: ${usedLabel} / ${totalLabel}` : ''}
                  {testResult.hasStoredToken ? ' · Long-lived session token saved to database' : ''}
                </p>
              ) : (
                <p className="text-[11px] opacity-90">{testResult.error}</p>
              )}
            </div>
          </div>
        )}

        {/* Verification Code or Direct Session Token Form */}
        {showCodeEntry && (
          <form
            onSubmit={handleCodeOrTokenSubmit}
            className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <label
                  htmlFor="pcloud-verification-input"
                  className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5"
                >
                  <ShieldCheck size={14} className="text-amber-500" />
                  <span>pCloud Email Verification Code or Session Auth Token</span>
                </label>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Enter the 6-digit email verification code sent to{' '}
                  <span className="font-semibold">
                    {status.configuredEmailMasked || 'your pCloud email'}
                  </span>
                  , OR paste a pCloud web <code className="font-mono">pcauth</code> session token
                  directly to validate via <code className="font-mono">/userinfo?auth=...</code> and
                  save automatically.
                </p>
              </div>
              {!testResult?.needsCode && (
                <button
                  type="button"
                  onClick={() => setShowCodeEntry(false)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                >
                  Hide
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="pcloud-verification-input"
                type="text"
                autoComplete="off"
                value={verificationInput}
                onChange={(e) => setVerificationInput(e.target.value)}
                placeholder="Enter 6-digit code OR paste pcauth session token..."
                className="flex-1 bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs font-mono focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={testing || !verificationInput.trim()}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-xs disabled:opacity-50 transition-colors"
              >
                {testing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ShieldCheck size={14} />
                )}
                <span>{testing ? 'Verifying...' : 'Verify & Connect'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Configuration Summary Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <KeyRound size={12} className="text-amber-500" />
              <span>Auth Mode</span>
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {getAuthModeLabel(status.authMode, status.hasStoredToken)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {status.hasStoredToken
                ? `Saved token for ${status.configuredEmailMasked || 'pCloud account'}`
                : status.authMode === 'oauth'
                ? 'Using PCLOUD_ACCESS_TOKEN'
                : status.configuredEmailMasked || 'Set credentials or paste session token'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Globe size={12} className="text-amber-500" />
              <span>Active Region</span>
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>
                {status.region === 'EU' ? 'EU (Europe Data Center)' : 'US (United States)'}
              </span>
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
            <div className="text-[11px] text-slate-500">Pre-creates all {MIRROR_FOLDERS.length} backup directories</div>
          </div>
        </div>

        {/* Mirrored Folder Map & Actions */}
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!showCodeEntry && (
              <button
                type="button"
                onClick={() => setShowCodeEntry(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-amber-400 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
              >
                <ShieldCheck size={13} className="text-amber-500" />
                <span>Enter Code / Session Token</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => runConnectionTest()}
              disabled={testing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer shadow-xs disabled:opacity-50 transition-colors"
            >
              {testing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>{testing ? 'Testing pCloud...' : 'Test pCloud Connection'}</span>
            </button>
          </div>
        </div>

        {!isConfigured && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
            Configure <code className="font-mono font-bold">PCLOUD_ACCESS_TOKEN</code>, set{' '}
            <code className="font-mono font-bold">PCLOUD_EMAIL</code> +{' '}
            <code className="font-mono font-bold">PCLOUD_PASSWORD</code>, or click{' '}
            <strong>Enter Code / Session Token</strong> to save a pCloud <code className="font-mono">pcauth</code>{' '}
            session token directly to your Settings database.
          </div>
        )}
      </div>
    </div>
  )
}
