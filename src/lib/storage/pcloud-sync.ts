import { after } from 'next/server'

/**
 * Server-only pCloud backup & mirroring service supporting both OAuth Bearer tokens
 * (`PCLOUD_ACCESS_TOKEN`) and immediate credential auth (`PCLOUD_EMAIL` + `PCLOUD_PASSWORD`)
 * with automatic EU ↔ US data center fallback and 12-hour session caching.
 */

export type PcloudRegion = 'EU' | 'US'
export type PcloudAuthMode = 'oauth' | 'direct_auth' | 'not_configured'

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

export interface PcloudConfigStatus {
  authMode: PcloudAuthMode
  region: PcloudRegion
  baseUrl: string
  regionVerified: boolean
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
  reason?: 'not_configured' | 'auth_failed' | 'folder_error' | 'upload_error' | 'invalid_input'
  error?: string
}

export interface PcloudConnectionTestResult {
  ok: boolean
  authMode: PcloudAuthMode
  region: PcloudRegion
  baseUrl: string
  rootFolder: string
  folderCreated: boolean
  createdFolders?: string[]
  accountEmail?: string | null
  usedQuotaBytes?: number | null
  totalQuotaBytes?: number | null
  error?: string
  testedAt: string
}

type ResolvedPcloudAuth =
  | { ok: true; mode: 'bearer'; token: string; region: PcloudRegion; baseUrl: string }
  | { ok: true; mode: 'auth'; token: string; region: PcloudRegion; baseUrl: string }
  | {
      ok: false
      reason: 'not_configured' | 'auth_failed'
      error: string
      region: PcloudRegion
      baseUrl: string
    }

interface CachedDirectAuth {
  emailKey: string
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
  __pcloudInFlightAuth?: Promise<ResolvedPcloudAuth> | null
}

function getTrimmedEnv(name: string): string {
  return (process.env[name] || '').trim()
}

function getConfiguredEndpoint(): { region: PcloudRegion; baseUrl: string } {
  const rawRegion = getTrimmedEnv('PCLOUD_REGION').toUpperCase()
  if (rawRegion === 'EU') {
    return { region: 'EU', baseUrl: PCLOUD_ENDPOINTS.EU }
  }
  return { region: 'US', baseUrl: PCLOUD_ENDPOINTS.US }
}

function getAlternateEndpoint(region: PcloudRegion): { region: PcloudRegion; baseUrl: string } {
  return region === 'EU'
    ? { region: 'US', baseUrl: PCLOUD_ENDPOINTS.US }
    : { region: 'EU', baseUrl: PCLOUD_ENDPOINTS.EU }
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

/** Clears cached pCloud direct-auth session token and resolved region from module memory. */
export function invalidatePcloudAuthCache(): void {
  globalForPcloud.__pcloudDirectAuthCache = null
}

/** Returns non-secret pCloud configuration metadata safe for Settings UI rendering. */
export function getPcloudConfigStatus(): PcloudConfigStatus {
  const configured = getConfiguredEndpoint()
  const rootFolder = resolveRootFolder()
  const accessToken = getTrimmedEnv('PCLOUD_ACCESS_TOKEN')
  const email = getTrimmedEnv('PCLOUD_EMAIL')
  const password = getTrimmedEnv('PCLOUD_PASSWORD')

  const hasAccessToken = accessToken.length > 0
  const hasCredentials = email.length > 0 && password.length > 0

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
  } else if (hasCredentials) {
    authMode = 'direct_auth'
    const cached = globalForPcloud.__pcloudDirectAuthCache
    if (cached && cached.emailKey === email && Date.now() < cached.expiresAt) {
      region = cached.region
      baseUrl = cached.baseUrl
      regionVerified = true
    }
  }

  return {
    authMode,
    region,
    baseUrl,
    regionVerified,
    rootFolder,
    configuredEmailMasked: hasCredentials ? maskEmail(email) : null,
    hasAccessToken,
    hasCredentials,
  }
}

/**
 * Resolves active pCloud authentication via OAuth Bearer token (`PCLOUD_ACCESS_TOKEN`)
 * or direct username/password (`/userinfo?getauth=1&logout=1`), automatically failing over
 * between EU (`eapi.pcloud.com`) and US (`api.pcloud.com`) data centers if login returns 2000.
 */
export async function resolvePcloudAuth(options?: {
  forceRefresh?: boolean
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

  if (accessToken) {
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
    }
  }

  const email = getTrimmedEnv('PCLOUD_EMAIL')
  const password = getTrimmedEnv('PCLOUD_PASSWORD')

  if (!email || !password) {
    return {
      ok: false,
      reason: 'not_configured',
      error: 'pCloud credentials are not configured.',
      region: preferred.region,
      baseUrl: preferred.baseUrl,
    }
  }

  const cached = globalForPcloud.__pcloudDirectAuthCache
  if (
    !options?.forceRefresh &&
    cached &&
    cached.emailKey === email &&
    Date.now() < cached.expiresAt
  ) {
    return {
      ok: true,
      mode: 'auth',
      token: cached.token,
      region: cached.region,
      baseUrl: cached.baseUrl,
    }
  }

  if (options?.forceRefresh) {
    invalidatePcloudAuthCache()
  }

  if (globalForPcloud.__pcloudInFlightAuth && !options?.forceRefresh) {
    return globalForPcloud.__pcloudInFlightAuth
  }

  const authPromise = (async (): Promise<ResolvedPcloudAuth> => {
    try {
      const alternate = getAlternateEndpoint(preferred.region)
      const candidates = [preferred, alternate]
      let lastError = 'Log in failed.'
      let lastEndpoint = preferred

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i]
        lastEndpoint = candidate

        const loginUrl =
          `${candidate.baseUrl}/userinfo?getauth=1&logout=1` +
          `&username=${encodeURIComponent(email)}` +
          `&password=${encodeURIComponent(password)}`

        try {
          const response = await fetch(loginUrl, {
            method: 'GET',
            cache: 'no-store',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          })

          const data = (await response.json().catch(() => null)) as PcloudApiResponse | null
          if (response.ok && data && data.result === 0 && data.auth) {
            globalForPcloud.__pcloudDirectAuthCache = {
              emailKey: email,
              token: data.auth,
              region: candidate.region,
              baseUrl: candidate.baseUrl,
              expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
            }

            return {
              ok: true,
              mode: 'auth',
              token: data.auth,
              region: candidate.region,
              baseUrl: candidate.baseUrl,
            }
          }

          lastError =
            data?.error ||
            `pCloud authentication failed on ${candidate.region} (${data?.result ?? response.status}).`

          // Only try the alternate data center if pCloud rejected credentials/region with 2000/1000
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
        error: `${lastError} Checked both ${preferred.region} (${preferred.baseUrl}) and ${alternate.region} (${alternate.baseUrl}). Verify PCLOUD_EMAIL / PCLOUD_PASSWORD in environment variables — if your pCloud account was created with Google Sign-In, set a password in pCloud via "Forgot password?" first.`,
        region: lastEndpoint.region,
        baseUrl: lastEndpoint.baseUrl,
      }
    } finally {
      globalForPcloud.__pcloudInFlightAuth = null
    }
  })()

  globalForPcloud.__pcloudInFlightAuth = authPromise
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
  | { ok: true; data: PcloudApiResponse; mode: 'bearer' | 'auth'; region: PcloudRegion; baseUrl: string }
  | {
      ok: false
      reason: 'not_configured' | 'auth_failed' | 'api_error'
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
        const refreshed = await resolvePcloudAuth({ forceRefresh: true })
        if (!refreshed.ok) {
          return {
            ok: false,
            reason: refreshed.reason,
            error: refreshed.error,
            region: refreshed.region,
            baseUrl: refreshed.baseUrl,
          }
        }
        auth = refreshed
        continue
      } else {
        // Bearer OAuth token may belong to the alternate data center (EU <-> US)
        const alt = getAlternateEndpoint(auth.region)
        auth = { ...auth, region: alt.region, baseUrl: alt.baseUrl }
        continue
      }
    }

    if (data.result !== 0) {
      return {
        ok: false,
        reason: isLoginOrAuthError(data) ? 'auth_failed' : 'api_error',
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

    return { ok: true, data, mode: auth.mode, region: auth.region, baseUrl: auth.baseUrl }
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
      reason: 'not_configured' | 'auth_failed' | 'folder_error'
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
            res.reason === 'not_configured' || res.reason === 'auth_failed'
              ? res.reason
              : 'folder_error',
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
        reason:
          uploadRes.reason === 'not_configured' || uploadRes.reason === 'auth_failed'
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
 * Verifies `/userinfo` connectivity against pCloud (trying EU ↔ US fallback automatically)
 * and pre-creates `PCLOUD_ROOT_FOLDER` along with all standard categorized backup directories.
 */
export async function testPcloudConnection(): Promise<PcloudConnectionTestResult> {
  const status = getPcloudConfigStatus()
  const testedAt = new Date().toISOString()

  if (status.authMode === 'not_configured') {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      error: 'No pCloud credentials found. Set PCLOUD_ACCESS_TOKEN or PCLOUD_EMAIL & PCLOUD_PASSWORD.',
      testedAt,
    }
  }

  try {
    if (status.authMode === 'direct_auth') {
      const auth = await resolvePcloudAuth({ forceRefresh: true })
      if (!auth.ok) {
        return {
          ok: false,
          authMode: status.authMode,
          region: auth.region,
          baseUrl: auth.baseUrl,
          rootFolder: status.rootFolder,
          folderCreated: false,
          error: auth.error,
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
        error: infoRes.error,
        testedAt,
      }
    }

    const verifiedPrefixes = new Set<string>()
    const rootRes = await ensurePcloudFolderPath(status.rootFolder, verifiedPrefixes)
    if (!rootRes.ok) {
      return {
        ok: false,
        authMode: status.authMode,
        region: infoRes.region,
        baseUrl: infoRes.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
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
          authMode: status.authMode,
          region: infoRes.region,
          baseUrl: infoRes.baseUrl,
          rootFolder: rootRes.path,
          folderCreated: false,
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
      authMode: status.authMode,
      region: infoRes.region,
      baseUrl: infoRes.baseUrl,
      rootFolder: rootRes.path,
      folderCreated: true,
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
  if (status.authMode === 'not_configured') return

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
