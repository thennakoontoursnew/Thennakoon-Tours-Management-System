import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Server-only pCloud backup & mirroring service supporting:
 * 1. OAuth Bearer token (`PCLOUD_ACCESS_TOKEN`)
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
  'Vehicles',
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
}

export interface PcloudMirrorResult {
  synced: boolean
  mode?: 'bearer' | 'auth'
  region?: PcloudRegion
  path?: string
  fileId?: number | string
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
      mode: 'bearer'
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

interface CachedOauthRegion {
  tokenKey: string
  region: PcloudRegion
  baseUrl: string
}

interface PcloudApiResponse {
  result?: number
  error?: string
  auth?: string
  email?: string
  userid?: number
  quota?: number
  usedquota?: number
  metadata?:
    | Array<{ fileid?: number | string; name?: string; path?: string }>
    | { folderid?: number; path?: string }
}

const DIRECT_AUTH_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const REQUEST_TIMEOUT_MS = 25_000

const globalForPcloud = globalThis as unknown as {
  __pcloudDirectAuthCache?: CachedDirectAuth | null
  __pcloudOauthResolvedEndpoint?: CachedOauthRegion | null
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

function isLoginOrAuthError(data: PcloudApiResponse | null): boolean {
  if (!data) return false
  if (data.result === 1000 || data.result === 2000) return true
  return typeof data.error === 'string' && /log in failed|invalid authentication/i.test(data.error)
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

/** Clears cached pCloud direct-auth session token from server module memory. */
export function invalidatePcloudAuthCache(): void {
  globalForPcloud.__pcloudDirectAuthCache = null
}

/** Returns non-secret pCloud configuration metadata safe for Settings UI rendering. */
export function getPcloudConfigStatus(
  storedSettings?: PcloudStoredSettingsInput | null
): PcloudConfigStatus {
  const configured = getConfiguredEndpoint()
  const rootFolder = resolveRootFolder()
  const accessToken = getTrimmedEnv('PCLOUD_ACCESS_TOKEN')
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

  if (hasAccessToken) {
    authMode = 'oauth'
    const oauthCached = globalForPcloud.__pcloudOauthResolvedEndpoint
    if (oauthCached && oauthCached.tokenKey === accessToken) {
      region = oauthCached.region
      baseUrl = oauthCached.baseUrl
      regionVerified = true
    }
  } else if (storedDbToken) {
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
 * 1. `PCLOUD_ACCESS_TOKEN` (OAuth Bearer)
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
  const accessToken = getTrimmedEnv('PCLOUD_ACCESS_TOKEN')
  const trimmedCode = options?.verificationCode?.trim() || ''

  // 1. OAuth Bearer Token
  if (accessToken && !trimmedCode) {
    const oauthCached = globalForPcloud.__pcloudOauthResolvedEndpoint
    const active =
      oauthCached && oauthCached.tokenKey === accessToken
        ? { region: oauthCached.region, baseUrl: oauthCached.baseUrl }
        : preferred
    return {
      ok: true,
      mode: 'bearer',
      token: accessToken,
      region: active.region,
      baseUrl: active.baseUrl,
      source: 'oauth',
    }
  }

  const email = getTrimmedEnv('PCLOUD_EMAIL')
  const password = getTrimmedEnv('PCLOUD_PASSWORD')
  const memoryCacheKey = email || 'stored_token'

  // 2a. Module memory cache (unless forceRefresh or explicit verificationCode provided)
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

  // 2b. Stored long-lived token persisted in public.company_settings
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

            // Persist long-lived auth token & verified region so future serverless runs avoid new codes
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

          // Verification code challenge proves the email/password & data center are valid — stop fallback immediately!
          if (isVerificationCodeRequiredError(data)) {
            globalForPcloud.__pcloudPendingCodeRegion = candidate.region
            return {
              ok: false,
              reason: 'verification_code_required',
              needsCode: true,
              error:
                data?.error ||
                "Please provide 'code'. Enter the verification code sent to your pCloud email address.",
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
        error: `${lastError} Checked both ${candidates[0].region} (${candidates[0].baseUrl}) and ${candidates[1].region} (${candidates[1].baseUrl}). Verify PCLOUD_EMAIL / PCLOUD_PASSWORD in environment variables — if your pCloud account was created with Google Sign-In, set a password in pCloud via "Forgot password?" first.`,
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

async function callPcloudJson(
  endpointPath: string,
  params: Record<string, string>,
  options?: {
    method?: 'GET' | 'POST'
    buildBody?: () => BodyInit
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
  let auth = await resolvePcloudAuth()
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

  for (let attempt = 0; attempt < 2; attempt++) {
    const query = new URLSearchParams(params)
    const headers: Record<string, string> = {}

    if (auth.mode === 'bearer') {
      headers.Authorization = `Bearer ${auth.token}`
    } else {
      query.set('auth', auth.token)
    }

    const url = `${auth.baseUrl}${endpointPath}?${query.toString()}`
    const response = await fetch(url, {
      method: options?.method || 'GET',
      headers,
      body: options?.buildBody ? options.buildBody() : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    const data = (await response.json().catch(() => null)) as PcloudApiResponse | null
    if (!data) {
      return {
        ok: false,
        reason: 'api_error',
        error: `Invalid response from pCloud ${endpointPath} (HTTP ${response.status}).`,
        region: auth.region,
        baseUrl: auth.baseUrl,
      }
    }

    if (isLoginOrAuthError(data) && attempt === 0) {
      if (auth.mode === 'auth') {
        invalidatePcloudAuthCache()
        const refreshed = await resolvePcloudAuth({
          forceRefresh: true,
          skipStoredToken: true,
        })
        if (!refreshed.ok) {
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
        auth = refreshed
        continue
      } else {
        const alt = getAlternateEndpoint(auth.region)
        auth = { ...auth, region: alt.region, baseUrl: alt.baseUrl }
        continue
      }
    }

    if (data.result !== 0) {
      const needsCode = isVerificationCodeRequiredError(data)
      return {
        ok: false,
        reason: needsCode
          ? 'verification_code_required'
          : isLoginOrAuthError(data)
          ? 'auth_failed'
          : 'api_error',
        needsCode,
        error: data.error || `pCloud API error code ${data.result}.`,
        region: auth.region,
        baseUrl: auth.baseUrl,
      }
    }

    if (auth.mode === 'bearer') {
      globalForPcloud.__pcloudOauthResolvedEndpoint = {
        tokenKey: auth.token,
        region: auth.region,
        baseUrl: auth.baseUrl,
      }
    }

    return {
      ok: true,
      data,
      mode: auth.mode,
      source: auth.source,
      region: auth.region,
      baseUrl: auth.baseUrl,
    }
  }

  return {
    ok: false,
    reason: 'auth_failed',
    error: 'pCloud session retry exhausted.',
    region: auth.region,
    baseUrl: auth.baseUrl,
  }
}

/**
 * Ensures each directory prefix of `folderPath` exists in pCloud using `/createfolderifnotexists`.
 */
export async function ensurePcloudFolderPath(
  folderPath: string,
  verifiedPrefixes?: Set<string>
): Promise<
  | { ok: true; path: string; region: PcloudRegion; baseUrl: string }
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
      return { ok: true, path: '/', region: fallback.region, baseUrl: fallback.baseUrl }
    }

    let currentPath = ''
    let activeRegion = fallback.region
    let activeBaseUrl = fallback.baseUrl

    for (const seg of segments) {
      currentPath = `${currentPath}/${seg}`
      if (verifiedPrefixes?.has(currentPath)) {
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
      verifiedPrefixes?.add(currentPath)
    }

    return { ok: true, path: currentPath, region: activeRegion, baseUrl: activeBaseUrl }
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
    const uploadRes = await callPcloudJson(
      '/uploadfile',
      {
        path: folderRes.path,
        nopartial: '1',
      },
      {
        method: 'POST',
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

/**
 * Verifies `/userinfo` connectivity against pCloud (accepting an optional email verification `code`,
 * persisting the returned `auth` token + verified region into `public.company_settings`), and
 * pre-creates `PCLOUD_ROOT_FOLDER` plus all 9 categorized subdirectories.
 */
export async function testPcloudConnection(
  verificationCode?: string
): Promise<PcloudConnectionTestResult> {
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
  const trimmedCode = verificationCode?.trim() || ''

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
        'No pCloud credentials found. Set PCLOUD_ACCESS_TOKEN or PCLOUD_EMAIL & PCLOUD_PASSWORD.',
      testedAt,
    }
  }

  try {
    if (trimmedCode) {
      const codeAuth = await resolvePcloudAuth({
        forceRefresh: true,
        skipStoredToken: true,
        verificationCode: trimmedCode,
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

    const resolvedAuthMode: PcloudAuthMode =
      infoRes.mode === 'bearer' ? 'oauth' : 'stored_token'

    const verifiedPrefixes = new Set<string>()
    const rootRes = await ensurePcloudFolderPath(status.rootFolder, verifiedPrefixes)
    if (!rootRes.ok) {
      return {
        ok: false,
        authMode: resolvedAuthMode,
        region: infoRes.region,
        baseUrl: infoRes.baseUrl,
        rootFolder: status.rootFolder,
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
          usedQuotaBytes:
            typeof infoRes.data.usedquota === 'number' ? infoRes.data.usedquota : null,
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
