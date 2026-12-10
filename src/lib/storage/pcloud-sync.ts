import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Server-only pCloud backup & mirroring service supporting:
 * 1. `PCLOUD_ACCESS_TOKEN` (tries `Authorization: Bearer` then falls back to `?auth=` for `pcauth` tokens)
 * 2. Persisted long-lived `pcloud_auth_token` + `pcloud_verified_region` in `public.company_settings`
 * 3. Direct credential auth (`PCLOUD_EMAIL` + `PCLOUD_PASSWORD` + optional `verificationCode`)
 * with automatic EU ↔ US data center fallback and 12-hour in-memory caching.
 */

export type PcloudRegion = 'EU' | 'US'
export type PcloudAuthMode = 'oauth' | 'stored_token' | 'direct_auth' | 'not_configured'

export const PCLOUD_ENDPOINTS: Record<PcloudRegion, string> = {
  US: 'https://api.pcloud.com',
  EU: 'https://eapi.pcloud.com',
}

export const PCLOUD_STANDARD_SUBFOLDERS = [
  'Invoices',
  'Receipts',
  'Quotations',
  'Agreements/User',
  'Agreements/Owner',
  'Vouchers',
  'Customers',
  'Owners',
  'Vehicles',
  'Drivers',
  'Inspections',
  'Signatures',
] as const

export interface PcloudStoredSettingsInput {
  pcloud_auth_token?: string | null
  pcloud_verified_region?: string | null
}

export interface PcloudConfigStatus {
  authMode: PcloudAuthMode
  region: PcloudRegion
  baseUrl: string
  regionVerified: boolean
  hasStoredToken: boolean
  rootFolder: string
  configuredEmailMasked: string | null
  hasAccessToken: boolean
  hasCredentials: boolean
}

export interface PcloudMirrorInput {
  buffer: Buffer | Uint8Array
  filename: string
  subfolder: string
  contentType?: string
  timeoutMs?: number
}

export interface PcloudMirrorResult {
  synced: boolean
  mode?: 'bearer' | 'auth'
  region?: PcloudRegion
  path?: string
  fileId?: number | string
  publicLink?: string | null
  needsCode?: boolean
  reason?:
    | 'not_configured'
    | 'auth_failed'
    | 'verification_code_required'
    | 'folder_error'
    | 'upload_error'
    | 'invalid_input'
  error?: string
}

export interface PcloudConnectionTestResult {
  ok: boolean
  authMode: PcloudAuthMode
  region: PcloudRegion
  baseUrl: string
  rootFolder: string
  folderCreated: boolean
  hasStoredToken?: boolean
  needsCode?: boolean
  createdFolders?: string[]
  accountEmail?: string | null
  usedQuotaBytes?: number | null
  totalQuotaBytes?: number | null
  error?: string
  testedAt: string
}

type ResolvedPcloudAuth =
  | {
      ok: true
      mode: 'bearer' | 'auth'
      token: string
      region: PcloudRegion
      baseUrl: string
      source: 'oauth'
    }
  | {
      ok: true
      mode: 'auth'
      token: string
      region: PcloudRegion
      baseUrl: string
      source: 'memory' | 'stored_token' | 'direct_login'
    }
  | {
      ok: false
      reason: 'not_configured' | 'auth_failed' | 'verification_code_required'
      needsCode?: boolean
      error: string
      region: PcloudRegion
      baseUrl: string
    }

interface CachedDirectAuth {
  cacheKey: string
  token: string
  region: PcloudRegion
  baseUrl: string
  expiresAt: number
}

interface CachedTokenResolution {
  tokenKey: string
  mode: 'bearer' | 'auth'
  region: PcloudRegion
  baseUrl: string
}

interface PcloudMetadataEntry {
  fileid?: number | string
  folderid?: number | string
  name?: string
  path?: string
  size?: number
  contenttype?: string
  isfolder?: boolean
  created?: string
  modified?: string
  contents?: PcloudMetadataEntry[]
}

interface PcloudApiResponse {
  result?: number
  error?: string
  auth?: string
  email?: string
  userid?: number
  quota?: number
  usedquota?: number
  hosts?: string[]
  path?: string
  link?: string
  code?: string
  metadata?: PcloudMetadataEntry[] | PcloudMetadataEntry
}

export interface PcloudListedFileItem {
  fileId: string
  name: string
  path: string
  size: number
  contentType: string | null
  modified?: string | null
  created?: string | null
}

export interface PcloudListedFolderItem {
  folderId: string
  name: string
  path: string
}

export interface PcloudListFolderResult {
  ok: boolean
  exists: boolean
  folderPath: string
  folderId?: number
  files: PcloudListedFileItem[]
  folders: PcloudListedFolderItem[]
  error?: string
}

export interface PcloudDirectUploadSession {
  ok: true
  uploadUrl: string
  uploadUrlWithParams: string
  baseUrl: string
  region: PcloudRegion
  mode: 'bearer' | 'auth'
  authToken: string
  folderId: number
  folderPath: string
  targetFilePath: string | null
  safeFilename: string | null
}

const DIRECT_AUTH_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const REQUEST_TIMEOUT_MS = 25_000

const globalForPcloud = globalThis as unknown as {
  __pcloudDirectAuthCache?: CachedDirectAuth | null
  __pcloudOauthResolvedEndpoint?: CachedTokenResolution | null
  __pcloudPendingCodeRegion?: PcloudRegion | null
  __pcloudDbTokenMissing?: boolean
  __pcloudInFlightAuth?: Promise<ResolvedPcloudAuth> | null
}

function getTrimmedEnv(name: string): string {
  return (process.env[name] || '').trim()
}

function normalizeRegion(raw?: string | null): PcloudRegion {
  return raw?.trim().toUpperCase() === 'EU' ? 'EU' : 'US'
}

function getConfiguredEndpoint(): { region: PcloudRegion; baseUrl: string } {
  const region = normalizeRegion(getTrimmedEnv('PCLOUD_REGION'))
  return { region, baseUrl: PCLOUD_ENDPOINTS[region] }
}

function getAlternateEndpoint(region: PcloudRegion): { region: PcloudRegion; baseUrl: string } {
  const altRegion: PcloudRegion = region === 'EU' ? 'US' : 'EU'
  return { region: altRegion, baseUrl: PCLOUD_ENDPOINTS[altRegion] }
}

function resolveRootFolder(): string {
  const raw = getTrimmedEnv('PCLOUD_ROOT_FOLDER') || '/Thennakoon_Tours_System'
  const cleanedSegments = raw
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..')
  if (cleanedSegments.length === 0) return '/Thennakoon_Tours_System'
  return `/${cleanedSegments.join('/')}`
}

export function resolvePcloudRootFolder(): string {
  return resolveRootFolder()
}

function maskEmail(email: string | undefined): string | null {
  const trimmed = email?.trim()
  if (!trimmed || !trimmed.includes('@')) return null
  const [local, domain] = trimmed.split('@')
  const visible = local.slice(0, 2)
  return `${visible}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`
}

function normalizeFolderSegments(pathValue: string): string[] {
  return pathValue
    .split('/')
    .map((seg) => seg.replace(/[\\<>:"|?*]/g, '_').trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
}

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop()?.trim() || ''
  const cleaned = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : `file-${Date.now()}.bin`
}

function sanitizeEntitySegment(raw?: string | null, fallback = 'General'): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return fallback
  const cleaned = trimmed
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : fallback
}

const ENTITY_ROOT_FOLDER_MAP = {
  customer: 'Customers',
  owner: 'Owners',
  vehicle: 'Vehicles',
  driver: 'Drivers',
} as const

/**
 * Builds canonical per-entity pCloud subfolder and filename paths under `/Thennakoon_Tours_System/`:
 * - Customers/<Customer_Code_or_Sanitized_Name>/<Document_Type>_<FileName>
 * - Owners/<Owner_Code_or_Sanitized_Name>/<Document_Type>_<FileName>
 * - Vehicles/<Registration_No>/<Document_Type>_<FileName>
 * - Drivers/<Driver_Code_or_Sanitized_Name>/<Document_Type>_<FileName>
 */
export function buildEntityPcloudLocation(params: {
  entityType: 'customer' | 'owner' | 'vehicle' | 'driver'
  entityFolderLabel?: string | null
  documentType: string
  originalFilename: string
}): { subfolder: string; filename: string; expectedPath: string } {
  const topFolder = ENTITY_ROOT_FOLDER_MAP[params.entityType] || 'Documents'
  const entitySegment = sanitizeEntitySegment(params.entityFolderLabel, params.entityType)
  const docTypeSegment = sanitizeEntitySegment(params.documentType, 'document')
  const safeOriginal = sanitizeFilename(params.originalFilename)
  const filename = safeOriginal.toLowerCase().startsWith(`${docTypeSegment.toLowerCase()}_`)
    ? safeOriginal
    : `${docTypeSegment}_${safeOriginal}`
  const subfolder = `${topFolder}/${entitySegment}`
  const rootFolder = resolveRootFolder()
  return {
    subfolder,
    filename,
    expectedPath: `${rootFolder}/${subfolder}/${filename}`,
  }
}

function normalizeSessionTokenInput(rawInput: string): string {
  const trimmed = rawInput.trim()
  if (trimmed.toLowerCase().startsWith('pcauth=')) {
    return trimmed.slice(7).trim()
  }
  return trimmed
}

/**
 * Distinguishes long pCloud session/`pcauth` tokens (>= 20 chars) from short 6-10 char 2FA email codes.
 */
export function isLikelyPcloudSessionToken(rawInput?: string | null): boolean {
  if (!rawInput) return false
  const cleaned = normalizeSessionTokenInput(rawInput)
  return cleaned.length >= 20
}

function isLoginOrAuthError(data: PcloudApiResponse | null): boolean {
  if (!data) return false
  if (data.result === 1000 || data.result === 2000 || data.result === 2094) return true
  return (
    typeof data.error === 'string' &&
    /log in failed|invalid authentication|invalid 'access_token'|access_token/i.test(data.error)
  )
}

function isVerificationCodeRequiredError(data: PcloudApiResponse | null): boolean {
  if (!data) return false
  const msg = typeof data.error === 'string' ? data.error : ''
  if (/provide\s*['"]?code['"]?|verification code|two[- ]?factor|2fa/i.test(msg)) {
    return true
  }
  return data.result === 2064 || data.result === 2074
}

async function getSettingsDbClient() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createAdminClient()
  }
  return await createClient()
}

async function loadStoredPcloudCredentials(): Promise<{
  token: string
  region: PcloudRegion
  baseUrl: string
} | null> {
  try {
    const dbClient = await getSettingsDbClient()
    const { data, error } = await dbClient
      .from('company_settings')
      .select('pcloud_auth_token, pcloud_verified_region')
      .limit(1)
      .maybeSingle()

    if (error) {
      return null
    }

    const token = typeof data?.pcloud_auth_token === 'string' ? data.pcloud_auth_token.trim() : ''
    if (!token) {
      globalForPcloud.__pcloudDbTokenMissing = true
      return null
    }

    const region = data?.pcloud_verified_region
      ? normalizeRegion(data.pcloud_verified_region)
      : getConfiguredEndpoint().region
    globalForPcloud.__pcloudDbTokenMissing = false
    return {
      token,
      region,
      baseUrl: PCLOUD_ENDPOINTS[region],
    }
  } catch {
    return null
  }
}

async function persistStoredPcloudCredentials(token: string, region: PcloudRegion): Promise<void> {
  try {
    const dbClient = await getSettingsDbClient()
    const { data: existing, error: selErr } = await dbClient
      .from('company_settings')
      .select('id')
      .limit(1)
      .maybeSingle()

    if (selErr) return

    const now = new Date().toISOString()
    if (existing?.id) {
      await dbClient
        .from('company_settings')
        .update({
          pcloud_auth_token: token,
          pcloud_verified_region: region,
          updated_at: now,
        })
        .eq('id', existing.id)
    } else {
      await dbClient.from('company_settings').insert({
        company_name: 'Thennakoon Tours',
        pcloud_auth_token: token,
        pcloud_verified_region: region,
        updated_at: now,
      })
    }
    globalForPcloud.__pcloudDbTokenMissing = false
  } catch {
    // Graceful fallback if migration columns are pending or caller lacks DB write access
  }
}

async function clearStoredPcloudToken(): Promise<void> {
  try {
    const dbClient = await getSettingsDbClient()
    const { data: existing } = await dbClient
      .from('company_settings')
      .select('id')
      .limit(1)
      .maybeSingle()

    if (existing?.id) {
      await dbClient
        .from('company_settings')
        .update({
          pcloud_auth_token: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
    }
    globalForPcloud.__pcloudDbTokenMissing = true
  } catch {
    // Non-fatal
  }
}

/** Clears cached pCloud auth session tokens from server module memory. */
export function invalidatePcloudAuthCache(): void {
  globalForPcloud.__pcloudDirectAuthCache = null
}

/** Returns non-secret pCloud configuration metadata safe for Settings UI rendering. */
export function getPcloudConfigStatus(
  storedSettings?: PcloudStoredSettingsInput | null
): PcloudConfigStatus {
  const configured = getConfiguredEndpoint()
  const rootFolder = resolveRootFolder()
  const accessToken = normalizeSessionTokenInput(getTrimmedEnv('PCLOUD_ACCESS_TOKEN'))
  const email = getTrimmedEnv('PCLOUD_EMAIL')
  const password = getTrimmedEnv('PCLOUD_PASSWORD')

  const hasAccessToken = accessToken.length > 0
  const hasCredentials = email.length > 0 && password.length > 0
  const storedDbToken = storedSettings?.pcloud_auth_token?.trim() || ''
  const cached = globalForPcloud.__pcloudDirectAuthCache
  const hasMemoryToken = Boolean(cached && Date.now() < cached.expiresAt)
  const hasStoredToken = storedDbToken.length > 0 || hasMemoryToken

  let authMode: PcloudAuthMode = 'not_configured'
  let region = configured.region
  let baseUrl = configured.baseUrl
  let regionVerified = false

  if (storedDbToken) {
    authMode = 'stored_token'
    region = storedSettings?.pcloud_verified_region
      ? normalizeRegion(storedSettings.pcloud_verified_region)
      : configured.region
    baseUrl = PCLOUD_ENDPOINTS[region]
    regionVerified = true
  } else if (cached && Date.now() < cached.expiresAt) {
    authMode = 'stored_token'
    region = cached.region
    baseUrl = cached.baseUrl
    regionVerified = true
  } else if (hasAccessToken) {
    const tokenCached = globalForPcloud.__pcloudOauthResolvedEndpoint
    authMode = tokenCached?.mode === 'auth' ? 'stored_token' : 'oauth'
    if (tokenCached && tokenCached.tokenKey === accessToken) {
      region = tokenCached.region
      baseUrl = tokenCached.baseUrl
      regionVerified = true
    }
  } else if (hasCredentials) {
    authMode = 'direct_auth'
  }

  return {
    authMode,
    region,
    baseUrl,
    regionVerified,
    hasStoredToken,
    rootFolder,
    configuredEmailMasked: hasCredentials ? maskEmail(email) : null,
    hasAccessToken,
    hasCredentials,
  }
}

/**
 * Resolves active pCloud authentication in priority order:
 * 1. `PCLOUD_ACCESS_TOKEN` (supports both OAuth `Bearer` and `pcauth` query `?auth=` tokens)
 * 2. Stored `pcloud_auth_token` + `pcloud_verified_region` in `company_settings` (cached 12h in memory)
 * 3. Direct login (`PCLOUD_EMAIL` + `PCLOUD_PASSWORD` + optional `verificationCode`) with EU ↔ US fallback
 */
export async function resolvePcloudAuth(options?: {
  forceRefresh?: boolean
  skipStoredToken?: boolean
  verificationCode?: string
}): Promise<ResolvedPcloudAuth> {
  if (typeof window !== 'undefined') {
    return {
      ok: false,
      reason: 'not_configured',
      error: 'pCloud server sync cannot execute in a browser environment.',
      region: 'US',
      baseUrl: PCLOUD_ENDPOINTS.US,
    }
  }

  const preferred = getConfiguredEndpoint()
  const accessToken = normalizeSessionTokenInput(getTrimmedEnv('PCLOUD_ACCESS_TOKEN'))
  const trimmedCode = options?.verificationCode?.trim() || ''

  // 1a. Stored / cached direct session token overrides unverified env token when verified or when no env token
  const email = getTrimmedEnv('PCLOUD_EMAIL')
  const password = getTrimmedEnv('PCLOUD_PASSWORD')
  const memoryCacheKey = email || 'stored_token'

  const cached = globalForPcloud.__pcloudDirectAuthCache
  if (
    !options?.forceRefresh &&
    !trimmedCode &&
    cached &&
    (cached.cacheKey === memoryCacheKey || cached.cacheKey === 'stored_token') &&
    Date.now() < cached.expiresAt
  ) {
    return {
      ok: true,
      mode: 'auth',
      token: cached.token,
      region: cached.region,
      baseUrl: cached.baseUrl,
      source: 'memory',
    }
  }

  if (!options?.forceRefresh && !options?.skipStoredToken && !trimmedCode) {
    const stored = await loadStoredPcloudCredentials()
    if (stored) {
      globalForPcloud.__pcloudDirectAuthCache = {
        cacheKey: memoryCacheKey,
        token: stored.token,
        region: stored.region,
        baseUrl: stored.baseUrl,
        expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
      }
      return {
        ok: true,
        mode: 'auth',
        token: stored.token,
        region: stored.region,
        baseUrl: stored.baseUrl,
        source: 'stored_token',
      }
    }
  }

  // 1b. PCLOUD_ACCESS_TOKEN (Bearer OAuth or session pcauth token)
  if (accessToken && !trimmedCode && !options?.skipStoredToken) {
    const tokenCached = globalForPcloud.__pcloudOauthResolvedEndpoint
    const active =
      tokenCached && tokenCached.tokenKey === accessToken
        ? {
            mode: tokenCached.mode,
            region: tokenCached.region,
            baseUrl: tokenCached.baseUrl,
          }
        : {
            mode: 'bearer' as const,
            region: preferred.region,
            baseUrl: preferred.baseUrl,
          }

    return {
      ok: true,
      mode: active.mode,
      token: accessToken,
      region: active.region,
      baseUrl: active.baseUrl,
      source: 'oauth',
    }
  }

  if (options?.forceRefresh || trimmedCode) {
    invalidatePcloudAuthCache()
  }

  // 3. Direct credential authentication (PCLOUD_EMAIL + PCLOUD_PASSWORD [+ optional code])
  if (!email || !password) {
    if (accessToken) {
      return {
        ok: true,
        mode: 'bearer',
        token: accessToken,
        region: preferred.region,
        baseUrl: preferred.baseUrl,
        source: 'oauth',
      }
    }
    return {
      ok: false,
      reason: 'not_configured',
      error: 'pCloud credentials are not configured.',
      region: preferred.region,
      baseUrl: preferred.baseUrl,
    }
  }

  if (globalForPcloud.__pcloudInFlightAuth && !options?.forceRefresh && !trimmedCode) {
    return globalForPcloud.__pcloudInFlightAuth
  }

  const authPromise = (async (): Promise<ResolvedPcloudAuth> => {
    try {
      const startEndpoint =
        trimmedCode && globalForPcloud.__pcloudPendingCodeRegion
          ? {
              region: globalForPcloud.__pcloudPendingCodeRegion,
              baseUrl: PCLOUD_ENDPOINTS[globalForPcloud.__pcloudPendingCodeRegion],
            }
          : preferred
      const alternate = getAlternateEndpoint(startEndpoint.region)
      const candidates = [startEndpoint, alternate]

      let lastError = 'Log in failed.'
      let lastEndpoint = startEndpoint

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i]
        lastEndpoint = candidate

        let loginUrl =
          `${candidate.baseUrl}/userinfo?getauth=1&logout=1` +
          `&username=${encodeURIComponent(email)}` +
          `&password=${encodeURIComponent(password)}`

        if (trimmedCode) {
          loginUrl += `&code=${encodeURIComponent(trimmedCode)}`
        }

        try {
          const response = await fetch(loginUrl, {
            method: 'GET',
            cache: 'no-store',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          })

          const data = (await response.json().catch(() => null)) as PcloudApiResponse | null
          if (response.ok && data && data.result === 0 && data.auth) {
            globalForPcloud.__pcloudPendingCodeRegion = null
            globalForPcloud.__pcloudDirectAuthCache = {
              cacheKey: memoryCacheKey,
              token: data.auth,
              region: candidate.region,
              baseUrl: candidate.baseUrl,
              expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
            }

            await persistStoredPcloudCredentials(data.auth, candidate.region)

            return {
              ok: true,
              mode: 'auth',
              token: data.auth,
              region: candidate.region,
              baseUrl: candidate.baseUrl,
              source: 'direct_login',
            }
          }

          lastError =
            data?.error ||
            `pCloud authentication failed on ${candidate.region} (${data?.result ?? response.status}).`

          if (isVerificationCodeRequiredError(data)) {
            globalForPcloud.__pcloudPendingCodeRegion = candidate.region
            return {
              ok: false,
              reason: 'verification_code_required',
              needsCode: true,
              error:
                data?.error ||
                "Please provide 'code'. Enter the verification code sent to your pCloud email address, or paste a pCloud session auth token.",
              region: candidate.region,
              baseUrl: candidate.baseUrl,
            }
          }

          if (i === 0 && isLoginOrAuthError(data)) {
            continue
          }
          break
        } catch (netErr: unknown) {
          lastError =
            netErr instanceof Error ? netErr.message : `Unable to reach ${candidate.baseUrl}.`
        }
      }

      return {
        ok: false,
        reason: 'auth_failed',
        error: `${lastError} Checked both ${candidates[0].region} (${candidates[0].baseUrl}) and ${candidates[1].region} (${candidates[1].baseUrl}). Verify PCLOUD_EMAIL / PCLOUD_PASSWORD in environment variables or paste a session token in Settings.`,
        region: lastEndpoint.region,
        baseUrl: lastEndpoint.baseUrl,
      }
    } finally {
      globalForPcloud.__pcloudInFlightAuth = null
    }
  })()

  if (!trimmedCode) {
    globalForPcloud.__pcloudInFlightAuth = authPromise
  }
  return authPromise
}

async function executePcloudFetch(
  baseUrl: string,
  endpointPath: string,
  params: Record<string, string>,
  mode: 'bearer' | 'auth',
  token: string,
  options?: {
    method?: 'GET' | 'POST'
    buildBody?: () => BodyInit
    timeoutMs?: number
  }
): Promise<{ status: number; data: PcloudApiResponse | null }> {
  const query = new URLSearchParams(params)
  const headers: Record<string, string> = {}

  if (mode === 'bearer') {
    headers.Authorization = `Bearer ${token}`
  } else {
    query.set('auth', token)
  }

  const url = `${baseUrl}${endpointPath}?${query.toString()}`
  const response = await fetch(url, {
    method: options?.method || 'GET',
    headers,
    body: options?.buildBody ? options.buildBody() : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(options?.timeoutMs || REQUEST_TIMEOUT_MS),
  })

  const data = (await response.json().catch(() => null)) as PcloudApiResponse | null
  return { status: response.status, data }
}

async function callPcloudJson(
  endpointPath: string,
  params: Record<string, string>,
  options?: {
    method?: 'GET' | 'POST'
    buildBody?: () => BodyInit
    timeoutMs?: number
  }
): Promise<
  | {
      ok: true
      data: PcloudApiResponse
      mode: 'bearer' | 'auth'
      source: 'oauth' | 'memory' | 'stored_token' | 'direct_login'
      region: PcloudRegion
      baseUrl: string
    }
  | {
      ok: false
      reason: 'not_configured' | 'auth_failed' | 'verification_code_required' | 'api_error'
      needsCode?: boolean
      error: string
      region: PcloudRegion
      baseUrl: string
    }
> {
  const auth = await resolvePcloudAuth()
  if (!auth.ok) {
    return {
      ok: false,
      reason: auth.reason,
      needsCode: auth.needsCode,
      error: auth.error,
      region: auth.region,
      baseUrl: auth.baseUrl,
    }
  }

  // Ordered candidate attempts handle Bearer -> ?auth= fallback and EU <-> US region mismatch seamlessly
  const alt = getAlternateEndpoint(auth.region)
  const candidates: Array<{ mode: 'bearer' | 'auth'; region: PcloudRegion; baseUrl: string }> =
    auth.source === 'oauth'
      ? [
          { mode: auth.mode, region: auth.region, baseUrl: auth.baseUrl },
          // When Bearer fails ("Invalid 'access_token' provided." / 2094), test ?auth= immediately on same region, then alt
          { mode: 'auth', region: auth.region, baseUrl: auth.baseUrl },
          { mode: 'auth', region: alt.region, baseUrl: alt.baseUrl },
          { mode: 'bearer', region: alt.region, baseUrl: alt.baseUrl },
        ]
      : [
          { mode: 'auth', region: auth.region, baseUrl: auth.baseUrl },
          { mode: 'auth', region: alt.region, baseUrl: alt.baseUrl },
        ]

  // Deduplicate exact candidate pairs while preserving order
  const seenCandidates = new Set<string>()
  const uniqueCandidates = candidates.filter((c) => {
    const k = `${c.mode}::${c.region}`
    if (seenCandidates.has(k)) return false
    seenCandidates.add(k)
    return true
  })

  let lastData: PcloudApiResponse | null = null
  let lastStatus = 0
  let lastRegion = auth.region
  let lastBaseUrl = auth.baseUrl

  for (const candidate of uniqueCandidates) {
    lastRegion = candidate.region
    lastBaseUrl = candidate.baseUrl

    const { status, data } = await executePcloudFetch(
      candidate.baseUrl,
      endpointPath,
      params,
      candidate.mode,
      auth.token,
      options
    )

    lastData = data
    lastStatus = status

    if (!data) {
      continue
    }

    if (data.result === 0) {
      if (auth.source === 'oauth') {
        globalForPcloud.__pcloudOauthResolvedEndpoint = {
          tokenKey: auth.token,
          mode: candidate.mode,
          region: candidate.region,
          baseUrl: candidate.baseUrl,
        }
        if (candidate.mode === 'auth') {
          globalForPcloud.__pcloudDirectAuthCache = {
            cacheKey: getTrimmedEnv('PCLOUD_EMAIL') || 'stored_token',
            token: auth.token,
            region: candidate.region,
            baseUrl: candidate.baseUrl,
            expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
          }
        }
      } else if (candidate.region !== auth.region) {
        globalForPcloud.__pcloudDirectAuthCache = {
          cacheKey: getTrimmedEnv('PCLOUD_EMAIL') || 'stored_token',
          token: auth.token,
          region: candidate.region,
          baseUrl: candidate.baseUrl,
          expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
        }
        await persistStoredPcloudCredentials(auth.token, candidate.region)
      }

      return {
        ok: true,
        data,
        mode: candidate.mode,
        source: auth.source,
        region: candidate.region,
        baseUrl: candidate.baseUrl,
      }
    }

    if (!isLoginOrAuthError(data)) {
      const needsCode = isVerificationCodeRequiredError(data)
      return {
        ok: false,
        reason: needsCode ? 'verification_code_required' : 'api_error',
        needsCode,
        error: data.error || `pCloud API error code ${data.result}.`,
        region: candidate.region,
        baseUrl: candidate.baseUrl,
      }
    }
  }

  // If a stored/cached auth token expired completely, attempt one fresh direct credential login if available
  if (auth.source !== 'oauth' && auth.source !== 'direct_login') {
    invalidatePcloudAuthCache()
    const refreshed = await resolvePcloudAuth({
      forceRefresh: true,
      skipStoredToken: true,
    })
    if (refreshed.ok) {
      const retry = await executePcloudFetch(
        refreshed.baseUrl,
        endpointPath,
        params,
        refreshed.mode,
        refreshed.token,
        options
      )
      if (retry.data?.result === 0) {
        return {
          ok: true,
          data: retry.data,
          mode: refreshed.mode,
          source: refreshed.source,
          region: refreshed.region,
          baseUrl: refreshed.baseUrl,
        }
      }
    } else if (refreshed.reason !== 'not_configured') {
      await clearStoredPcloudToken()
      return {
        ok: false,
        reason: refreshed.reason,
        needsCode: refreshed.needsCode,
        error: refreshed.error,
        region: refreshed.region,
        baseUrl: refreshed.baseUrl,
      }
    }
  }

  if (!lastData) {
    return {
      ok: false,
      reason: 'api_error',
      error: `Invalid response from pCloud ${endpointPath} (HTTP ${lastStatus}).`,
      region: lastRegion,
      baseUrl: lastBaseUrl,
    }
  }

  const needsCode = isVerificationCodeRequiredError(lastData)
  return {
    ok: false,
    reason: needsCode
      ? 'verification_code_required'
      : isLoginOrAuthError(lastData)
      ? 'auth_failed'
      : 'api_error',
    needsCode,
    error: lastData.error || `pCloud API error code ${lastData.result}.`,
    region: lastRegion,
    baseUrl: lastBaseUrl,
  }
}

/**
 * Ensures each directory prefix of `folderPath` exists in pCloud using `/createfolderifnotexists`.
 */
export async function ensurePcloudFolderPath(
  folderPath: string,
  verifiedPrefixes?: Set<string>
): Promise<
  | {
      ok: true
      path: string
      folderId?: number
      region: PcloudRegion
      baseUrl: string
      mode: 'bearer' | 'auth'
    }
  | {
      ok: false
      reason: 'not_configured' | 'auth_failed' | 'verification_code_required' | 'folder_error'
      needsCode?: boolean
      error: string
      region: PcloudRegion
      baseUrl: string
    }
> {
  const fallback = getConfiguredEndpoint()
  try {
    const segments = normalizeFolderSegments(folderPath)
    if (segments.length === 0) {
      return { ok: true, path: '/', folderId: 0, region: fallback.region, baseUrl: fallback.baseUrl, mode: 'auth' }
    }

    let currentPath = ''
    let activeRegion = fallback.region
    let activeBaseUrl = fallback.baseUrl
    let activeMode: 'bearer' | 'auth' = 'auth'
    let lastFolderId: number | undefined

    for (const seg of segments) {
      currentPath = `${currentPath}/${seg}`
      const isFinalSegment = currentPath === `/${segments.join('/')}`
      if (!isFinalSegment && verifiedPrefixes?.has(currentPath)) {
        continue
      }

      const res = await callPcloudJson('/createfolderifnotexists', {
        path: currentPath,
      })

      if (!res.ok) {
        return {
          ok: false,
          reason:
            res.reason === 'not_configured' ||
            res.reason === 'auth_failed' ||
            res.reason === 'verification_code_required'
              ? res.reason
              : 'folder_error',
          needsCode: res.needsCode,
          error: res.error,
          region: res.region,
          baseUrl: res.baseUrl,
        }
      }

      activeRegion = res.region
      activeBaseUrl = res.baseUrl
      activeMode = res.mode
      const metaObj = Array.isArray(res.data.metadata) ? res.data.metadata[0] : res.data.metadata
      if (metaObj?.folderid !== undefined) {
        lastFolderId = Number(metaObj.folderid)
      }
      verifiedPrefixes?.add(currentPath)
    }

    return {
      ok: true,
      path: currentPath,
      folderId: lastFolderId,
      region: activeRegion,
      baseUrl: activeBaseUrl,
      mode: activeMode,
    }
  } catch (err: unknown) {
    return {
      ok: false,
      reason: 'folder_error',
      error: err instanceof Error ? err.message : 'Failed to create pCloud folder hierarchy.',
      region: fallback.region,
      baseUrl: fallback.baseUrl,
    }
  }
}

/**
 * Mirrors an uploaded file buffer or generated PDF into pCloud under `PCLOUD_ROOT_FOLDER`.
 * Never throws so primary Supabase Storage and client downloads remain unaffected if pCloud is unavailable.
 */
export async function mirrorFileToPcloud({
  buffer,
  filename,
  subfolder,
  contentType,
  timeoutMs,
}: PcloudMirrorInput): Promise<PcloudMirrorResult> {
  try {
    if (!buffer || buffer.byteLength === 0) {
      return { synced: false, reason: 'invalid_input', error: 'Empty file buffer.' }
    }

    const rootFolder = resolveRootFolder()
    const subSegments = normalizeFolderSegments(subfolder || 'Documents')
    const targetFolderPath =
      subSegments.length > 0 ? `${rootFolder}/${subSegments.join('/')}` : rootFolder
    const safeFilename = sanitizeFilename(filename)

    const folderRes = await ensurePcloudFolderPath(targetFolderPath)
    if (!folderRes.ok) {
      return {
        synced: false,
        needsCode: folderRes.needsCode,
        reason: folderRes.reason,
        error: folderRes.error,
      }
    }

    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
    const uploadTimeoutMs = timeoutMs || (bytes.byteLength > 8 * 1024 * 1024 ? 120_000 : REQUEST_TIMEOUT_MS)
    const uploadRes = await callPcloudJson(
      '/uploadfile',
      {
        path: folderRes.path,
        nopartial: '1',
      },
      {
        method: 'POST',
        timeoutMs: uploadTimeoutMs,
        buildBody: () => {
          const fd = new FormData()
          const blob = new Blob([new Uint8Array(bytes)], {
            type: contentType || 'application/octet-stream',
          })
          fd.append('file', blob, safeFilename)
          return fd
        },
      }
    )

    if (!uploadRes.ok) {
      return {
        synced: false,
        needsCode: uploadRes.needsCode,
        reason:
          uploadRes.reason === 'not_configured' ||
          uploadRes.reason === 'auth_failed' ||
          uploadRes.reason === 'verification_code_required'
            ? uploadRes.reason
            : 'upload_error',
        error: uploadRes.error,
      }
    }

    const metaList = Array.isArray(uploadRes.data.metadata) ? uploadRes.data.metadata : []
    const firstMeta = metaList[0]

    return {
      synced: true,
      mode: uploadRes.mode,
      region: uploadRes.region,
      path: `${folderRes.path}/${safeFilename}`,
      fileId: firstMeta?.fileid,
    }
  } catch (err: unknown) {
    return {
      synced: false,
      reason: 'upload_error',
      error: err instanceof Error ? err.message : 'Unexpected pCloud mirror failure.',
    }
  }
}

async function precreateStandardFolders(
  rootFolder: string,
  infoRes: {
    mode: 'bearer' | 'auth'
    region: PcloudRegion
    baseUrl: string
    data: PcloudApiResponse
  },
  testedAt: string
): Promise<PcloudConnectionTestResult> {
  const resolvedAuthMode: PcloudAuthMode =
    infoRes.mode === 'bearer' ? 'oauth' : 'stored_token'

  const verifiedPrefixes = new Set<string>()
  const rootRes = await ensurePcloudFolderPath(rootFolder, verifiedPrefixes)
  if (!rootRes.ok) {
    return {
      ok: false,
      authMode: resolvedAuthMode,
      region: infoRes.region,
      baseUrl: infoRes.baseUrl,
      rootFolder,
      folderCreated: false,
      hasStoredToken: resolvedAuthMode === 'stored_token',
      needsCode: rootRes.needsCode,
      accountEmail: infoRes.data.email || null,
      usedQuotaBytes: typeof infoRes.data.usedquota === 'number' ? infoRes.data.usedquota : null,
      totalQuotaBytes: typeof infoRes.data.quota === 'number' ? infoRes.data.quota : null,
      error: rootRes.error,
      testedAt,
    }
  }

  const createdFolders: string[] = []
  for (const sub of PCLOUD_STANDARD_SUBFOLDERS) {
    const subRes = await ensurePcloudFolderPath(`${rootRes.path}/${sub}`, verifiedPrefixes)
    if (!subRes.ok) {
      return {
        ok: false,
        authMode: resolvedAuthMode,
        region: infoRes.region,
        baseUrl: infoRes.baseUrl,
        rootFolder: rootRes.path,
        folderCreated: false,
        hasStoredToken: resolvedAuthMode === 'stored_token',
        needsCode: subRes.needsCode,
        createdFolders,
        accountEmail: infoRes.data.email || null,
        usedQuotaBytes: typeof infoRes.data.usedquota === 'number' ? infoRes.data.usedquota : null,
        totalQuotaBytes: typeof infoRes.data.quota === 'number' ? infoRes.data.quota : null,
        error: subRes.error,
        testedAt,
      }
    }
    createdFolders.push(`/${sub}`)
  }

  return {
    ok: true,
    authMode: resolvedAuthMode,
    region: infoRes.region,
    baseUrl: infoRes.baseUrl,
    rootFolder: rootRes.path,
    folderCreated: true,
    hasStoredToken: resolvedAuthMode === 'stored_token',
    createdFolders,
    accountEmail: infoRes.data.email || null,
    usedQuotaBytes: typeof infoRes.data.usedquota === 'number' ? infoRes.data.usedquota : null,
    totalQuotaBytes: typeof infoRes.data.quota === 'number' ? infoRes.data.quota : null,
    testedAt,
  }
}

/**
 * Validates a pasted pCloud session `auth`/`pcauth` token via `/userinfo?auth=...` across EU ↔ US
 * endpoints, persists it in `public.company_settings`, and pre-creates all 9 backup directories.
 */
export async function savePcloudSessionToken(
  rawSessionToken: string
): Promise<PcloudConnectionTestResult> {
  const status = getPcloudConfigStatus()
  const testedAt = new Date().toISOString()
  const token = normalizeSessionTokenInput(rawSessionToken || '')

  if (!token) {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      hasStoredToken: status.hasStoredToken,
      error: 'Please enter a valid pCloud session auth token.',
      testedAt,
    }
  }

  try {
    const preferred = getConfiguredEndpoint()
    const alternate = getAlternateEndpoint(preferred.region)
    const candidates = [preferred, alternate]

    let lastError = 'Invalid or expired pCloud session token.'
    let lastEndpoint = preferred

    for (const candidate of candidates) {
      lastEndpoint = candidate
      const { status: httpStatus, data } = await executePcloudFetch(
        candidate.baseUrl,
        '/userinfo',
        {},
        'auth',
        token
      )

      if (data && data.result === 0) {
        const emailKey = getTrimmedEnv('PCLOUD_EMAIL') || 'stored_token'
        globalForPcloud.__pcloudPendingCodeRegion = null
        globalForPcloud.__pcloudDirectAuthCache = {
          cacheKey: emailKey,
          token,
          region: candidate.region,
          baseUrl: candidate.baseUrl,
          expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
        }
        await persistStoredPcloudCredentials(token, candidate.region)

        return await precreateStandardFolders(
          status.rootFolder,
          {
            mode: 'auth',
            region: candidate.region,
            baseUrl: candidate.baseUrl,
            data,
          },
          testedAt
        )
      }

      lastError =
        data?.error ||
        `pCloud session token validation failed on ${candidate.region} (${data?.result ?? httpStatus}).`
    }

    return {
      ok: false,
      authMode: status.authMode,
      region: lastEndpoint.region,
      baseUrl: lastEndpoint.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      hasStoredToken: status.hasStoredToken,
      error: `${lastError} Checked both ${candidates[0].region} and ${candidates[1].region}. Copy a fresh 'pcauth' cookie or token from your active pCloud web session.`,
      testedAt,
    }
  } catch (err: unknown) {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      hasStoredToken: status.hasStoredToken,
      error: err instanceof Error ? err.message : 'Failed to verify pCloud session token.',
      testedAt,
    }
  }
}

/**
 * Verifies `/userinfo` connectivity against pCloud (accepting an optional 2FA verification `code`
 * OR a pasted long `pcauth` session token), persists valid tokens in `public.company_settings`,
 * and pre-creates `PCLOUD_ROOT_FOLDER` plus all 9 categorized subdirectories.
 */
export async function testPcloudConnection(
  verificationInput?: string
): Promise<PcloudConnectionTestResult> {
  const trimmedInput = verificationInput?.trim() || ''

  if (trimmedInput && isLikelyPcloudSessionToken(trimmedInput)) {
    return await savePcloudSessionToken(trimmedInput)
  }

  const storedBefore = await loadStoredPcloudCredentials()
  const status = getPcloudConfigStatus(
    storedBefore
      ? {
          pcloud_auth_token: storedBefore.token,
          pcloud_verified_region: storedBefore.region,
        }
      : undefined
  )
  const testedAt = new Date().toISOString()

  if (status.authMode === 'not_configured') {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      hasStoredToken: false,
      error:
        'No pCloud credentials found. Set PCLOUD_ACCESS_TOKEN, set PCLOUD_EMAIL & PCLOUD_PASSWORD, or paste a pCloud session auth token below.',
      testedAt,
    }
  }

  try {
    if (trimmedInput) {
      const codeAuth = await resolvePcloudAuth({
        forceRefresh: true,
        skipStoredToken: true,
        verificationCode: trimmedInput,
      })
      if (!codeAuth.ok) {
        return {
          ok: false,
          authMode: status.authMode,
          region: codeAuth.region,
          baseUrl: codeAuth.baseUrl,
          rootFolder: status.rootFolder,
          folderCreated: false,
          hasStoredToken: status.hasStoredToken,
          needsCode: codeAuth.needsCode,
          error: codeAuth.error,
          testedAt,
        }
      }
    }

    const infoRes = await callPcloudJson('/userinfo', {})
    if (!infoRes.ok) {
      return {
        ok: false,
        authMode: status.authMode,
        region: infoRes.region,
        baseUrl: infoRes.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        hasStoredToken: false,
        needsCode: infoRes.needsCode,
        error: infoRes.error,
        testedAt,
      }
    }

    return await precreateStandardFolders(status.rootFolder, infoRes, testedAt)
  } catch (err: unknown) {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      hasStoredToken: status.hasStoredToken,
      error: err instanceof Error ? err.message : 'Connection verification failed.',
      testedAt,
    }
  }
}

/**
 * Schedules a non-blocking background mirror to pCloud via Next.js `after()` when inside a
 * request/action scope so primary Supabase responses never wait on cloud backup latency.
 */
export function schedulePcloudMirror(input: PcloudMirrorInput): void {
  const status = getPcloudConfigStatus()
  if (
    status.authMode === 'not_configured' &&
    globalForPcloud.__pcloudDbTokenMissing === true
  ) {
    return
  }

  const runMirror = async () => {
    try {
      const res = await mirrorFileToPcloud(input)
      if (!res.synced && res.reason !== 'not_configured') {
        console.warn('[pCloud Mirror]', input.subfolder, input.filename, res.error || res.reason)
      }
    } catch (err: unknown) {
      console.warn('[pCloud Mirror] Unexpected failure:', err)
    }
  }

  try {
    after(runMirror)
  } catch {
    void runMirror()
  }
}

export async function tryGetPcloudPublicLink(params: {
  fileId?: number | string | null
  path?: string | null
}): Promise<string | null> {
  try {
    const query: Record<string, string> = {}
    if (params.fileId) query.fileid = String(params.fileId)
    else if (params.path) query.path = String(params.path)
    else return null

    const res = await callPcloudJson('/getfilepublink', query)
    if (res.ok && typeof res.data.link === 'string' && res.data.link.startsWith('http')) {
      return res.data.link
    }
    return null
  } catch {
    return null
  }
}

/**
 * Uploads vehicle photo/video media directly into:
 * `/Thennakoon_Tours_System/Vehicles/<Registration_Number>/<CategorySubfolder>/<FileName>`
 */
export async function uploadVehicleMediaToPcloud(params: {
  buffer: Buffer | Uint8Array
  filename: string
  vehicleFolderLabel: string
  categorySubfolder: 'Photos_Original' | 'Photos_Watermarked' | 'Videos_Raw' | 'Videos_Edited'
  contentType?: string
}): Promise<PcloudMirrorResult> {
  const vehicleSegment = sanitizeEntitySegment(params.vehicleFolderLabel, 'Vehicle')
  const subfolder = `Vehicles/${vehicleSegment}/${params.categorySubfolder}`
  const uploadRes = await mirrorFileToPcloud({
    buffer: params.buffer,
    filename: params.filename,
    subfolder,
    contentType: params.contentType,
    timeoutMs: 120_000,
  })
  if (!uploadRes.synced) return uploadRes

  const publicLink = await tryGetPcloudPublicLink({
    fileId: uploadRes.fileId,
    path: uploadRes.path,
  })

  return {
    ...uploadRes,
    publicLink,
  }
}

export async function getPcloudFileStreamLink(params: {
  path?: string | null
  fileId?: string | number | null
}): Promise<{ ok: true; streamUrl: string } | { ok: false; error: string }> {
  const query: Record<string, string> = {}
  if (params.path) query.path = String(params.path)
  else if (params.fileId) query.fileid = String(params.fileId)
  else return { ok: false, error: 'Missing pCloud path or fileId.' }

  const res = await callPcloudJson('/getfilelink', query)
  if (!res.ok) {
    return { ok: false, error: res.error || 'Failed to resolve pCloud stream link.' }
  }

  const hosts = Array.isArray(res.data.hosts) ? res.data.hosts : []
  const filePath = typeof res.data.path === 'string' ? res.data.path : ''
  if (hosts.length === 0 || !filePath) {
    return { ok: false, error: 'pCloud returned an incomplete file link payload.' }
  }

  return {
    ok: true,
    streamUrl: `https://${hosts[0]}${filePath.startsWith('/') ? filePath : `/${filePath}`}`,
  }
}

export async function deletePcloudFile(params: {
  fileId?: string | number | null
  path?: string | null
}): Promise<{ ok: boolean; error?: string }> {
  const query: Record<string, string> = {}
  if (params.fileId) query.fileid = String(params.fileId)
  else if (params.path) query.path = String(params.path)
  else return { ok: false, error: 'Missing pCloud file identifier.' }

  const res = await callPcloudJson('/deletefile', query)
  if (!res.ok) {
    return { ok: false, error: res.error || 'Failed to delete remote pCloud file.' }
  }
  return { ok: true }
}

export function resolvePcloudFolderTarget(folderPathOrSubfolder: string): string {
  const rootFolder = resolveRootFolder()
  const raw = (folderPathOrSubfolder || '').trim()
  if (!raw) return rootFolder
  if (raw === rootFolder || raw.startsWith(`${rootFolder}/`)) {
    const cleanSegments = normalizeFolderSegments(raw)
    return cleanSegments.length > 0 ? `/${cleanSegments.join('/')}` : rootFolder
  }
  const subSegments = normalizeFolderSegments(raw)
  return subSegments.length > 0 ? `${rootFolder}/${subSegments.join('/')}` : rootFolder
}

export function sanitizePcloudFilename(filename: string): string {
  return sanitizeFilename(filename)
}

export function buildEntityPcloudBaseFolder(params: {
  entityType: 'customer' | 'owner' | 'vehicle' | 'driver'
  entityFolderLabel?: string | null
}): string {
  const topFolder = ENTITY_ROOT_FOLDER_MAP[params.entityType] || 'Documents'
  const entitySegment = sanitizeEntitySegment(params.entityFolderLabel, params.entityType)
  return `${resolveRootFolder()}/${topFolder}/${entitySegment}`
}

/**
 * Ensures the target pCloud folder hierarchy exists and returns direct upload session details
 * so the browser can stream large video/media files directly to pCloud (`uploadfile`) without
 * hitting Next.js / Vercel 4.5 MB request payload limits.
 */
export async function createPcloudDirectUploadSession(params: {
  subfolder: string
  filename?: string | null
}): Promise<PcloudDirectUploadSession | { ok: false; error: string; needsCode?: boolean }> {
  const targetFolderPath = resolvePcloudFolderTarget(params.subfolder)
  const folderRes = await ensurePcloudFolderPath(targetFolderPath)
  if (!folderRes.ok) {
    return {
      ok: false,
      needsCode: folderRes.needsCode,
      error: folderRes.error,
    }
  }

  let folderId = folderRes.folderId
  if (folderId === undefined || !Number.isFinite(folderId)) {
    const infoRes = await callPcloudJson('/listfolder', {
      path: folderRes.path,
      nofiles: '1',
    })
    if (infoRes.ok) {
      const metaObj = Array.isArray(infoRes.data.metadata)
        ? infoRes.data.metadata[0]
        : infoRes.data.metadata
      if (metaObj?.folderid !== undefined) {
        folderId = Number(metaObj.folderid)
      }
    }
  }

  if (folderId === undefined || !Number.isFinite(folderId)) {
    return {
      ok: false,
      error: `Unable to resolve pCloud folder ID for ${folderRes.path}.`,
    }
  }

  const auth = await resolvePcloudAuth()
  if (!auth.ok) {
    return {
      ok: false,
      needsCode: auth.needsCode,
      error: auth.error,
    }
  }

  const activeMode = folderRes.mode || auth.mode
  const authParamName = activeMode === 'bearer' ? 'access_token' : 'auth'
  const uploadUrl = `${folderRes.baseUrl}/uploadfile`
  const query = new URLSearchParams({
    folderid: String(folderId),
    nopartial: '1',
    [authParamName]: auth.token,
  })
  const safeFilename = params.filename ? sanitizeFilename(params.filename) : null

  return {
    ok: true,
    uploadUrl,
    uploadUrlWithParams: `${uploadUrl}?${query.toString()}`,
    baseUrl: folderRes.baseUrl,
    region: folderRes.region,
    mode: activeMode,
    authToken: auth.token,
    folderId,
    folderPath: folderRes.path,
    targetFilePath: safeFilename ? `${folderRes.path}/${safeFilename}` : null,
    safeFilename,
  }
}

/**
 * Lists files and subfolders directly inside a pCloud folder (`listfolder`).
 * Returns `exists: false` cleanly when a folder has not yet been created in pCloud.
 */
export async function listPcloudFolderContents(
  folderPathOrSubfolder: string
): Promise<PcloudListFolderResult> {
  const resolvedPath = resolvePcloudFolderTarget(folderPathOrSubfolder)
  const res = await callPcloudJson('/listfolder', {
    path: resolvedPath,
    nofiles: '0',
  })

  if (!res.ok) {
    if (/does not exist|not found|2005/i.test(res.error || '')) {
      return {
        ok: true,
        exists: false,
        folderPath: resolvedPath,
        files: [],
        folders: [],
      }
    }
    return {
      ok: false,
      exists: false,
      folderPath: resolvedPath,
      files: [],
      folders: [],
      error: res.error,
    }
  }

  const meta = Array.isArray(res.data.metadata) ? res.data.metadata[0] : res.data.metadata
  const contents = Array.isArray(meta?.contents) ? meta.contents : []
  const files: PcloudListedFileItem[] = []
  const folders: PcloudListedFolderItem[] = []

  for (const entry of contents) {
    const name = typeof entry.name === 'string' ? entry.name : ''
    if (!name) continue
    const itemPath =
      typeof entry.path === 'string' && entry.path.startsWith('/')
        ? entry.path
        : `${resolvedPath}/${name}`

    if (entry.isfolder) {
      if (entry.folderid !== undefined) {
        folders.push({
          folderId: String(entry.folderid),
          name,
          path: itemPath,
        })
      }
      continue
    }

    if (entry.fileid !== undefined) {
      files.push({
        fileId: String(entry.fileid),
        name,
        path: itemPath,
        size: typeof entry.size === 'number' ? entry.size : 0,
        contentType: typeof entry.contenttype === 'string' ? entry.contenttype : null,
        modified: typeof entry.modified === 'string' ? entry.modified : null,
        created: typeof entry.created === 'string' ? entry.created : null,
      })
    }
  }

  return {
    ok: true,
    exists: true,
    folderPath: resolvedPath,
    folderId: meta?.folderid !== undefined ? Number(meta.folderid) : undefined,
    files,
    folders,
  }
}
