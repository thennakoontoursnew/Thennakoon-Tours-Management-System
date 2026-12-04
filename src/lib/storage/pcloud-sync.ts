import { after } from 'next/server'

/**
 * Server-only pCloud backup & mirroring service supporting both OAuth Bearer tokens
 * (`PCLOUD_ACCESS_TOKEN`) and immediate credential auth (`PCLOUD_EMAIL` + `PCLOUD_PASSWORD`).
 */

export type PcloudRegion = 'EU' | 'US'
export type PcloudAuthMode = 'oauth' | 'direct_auth' | 'not_configured'

export interface PcloudConfigStatus {
  authMode: PcloudAuthMode
  region: PcloudRegion
  baseUrl: string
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
  accountEmail?: string | null
  usedQuotaBytes?: number | null
  totalQuotaBytes?: number | null
  error?: string
  testedAt: string
}

type ResolvedPcloudAuth =
  | { ok: true; mode: 'bearer'; token: string; baseUrl: string }
  | { ok: true; mode: 'auth'; token: string; baseUrl: string }
  | { ok: false; reason: 'not_configured' | 'auth_failed'; error: string; baseUrl: string }

interface CachedDirectAuth {
  cacheKey: string
  token: string
  expiresAt: number
}

interface PcloudApiResponse {
  result?: number
  error?: string
  auth?: string
  email?: string
  userid?: number
  quota?: number
  usedquota?: number
  metadata?: Array<{ fileid?: number | string; name?: string; path?: string }> | { folderid?: number; path?: string }
}

const DIRECT_AUTH_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const REQUEST_TIMEOUT_MS = 25_000

const globalForPcloud = globalThis as unknown as {
  __pcloudDirectAuthCache?: CachedDirectAuth | null
  __pcloudInFlightAuth?: Promise<ResolvedPcloudAuth> | null
}

function resolveBaseUrlAndRegion(): { region: PcloudRegion; baseUrl: string } {
  const rawRegion = (process.env.PCLOUD_REGION || 'US').trim().toUpperCase()
  if (rawRegion === 'EU') {
    return { region: 'EU', baseUrl: 'https://eapi.pcloud.com' }
  }
  return { region: 'US', baseUrl: 'https://api.pcloud.com' }
}

function resolveRootFolder(): string {
  const raw = (process.env.PCLOUD_ROOT_FOLDER || '/Thennakoon_Tours_System').trim()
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
  return cleaned && cleaned !== '.' && cleaned !== '..'
    ? cleaned
    : `file-${Date.now()}.bin`
}

/** Clears cached pCloud direct-auth session token from server module memory. */
export function invalidatePcloudAuthCache(): void {
  globalForPcloud.__pcloudDirectAuthCache = null
}

/** Returns non-secret pCloud configuration metadata safe for Settings UI rendering. */
export function getPcloudConfigStatus(): PcloudConfigStatus {
  const { region, baseUrl } = resolveBaseUrlAndRegion()
  const rootFolder = resolveRootFolder()
  const accessToken = process.env.PCLOUD_ACCESS_TOKEN?.trim() || ''
  const email = process.env.PCLOUD_EMAIL?.trim() || ''
  const password = process.env.PCLOUD_PASSWORD?.trim() || ''

  const hasAccessToken = accessToken.length > 0
  const hasCredentials = email.length > 0 && password.length > 0

  let authMode: PcloudAuthMode = 'not_configured'
  if (hasAccessToken) {
    authMode = 'oauth'
  } else if (hasCredentials) {
    authMode = 'direct_auth'
  }

  return {
    authMode,
    region,
    baseUrl,
    rootFolder,
    configuredEmailMasked: hasCredentials ? maskEmail(email) : null,
    hasAccessToken,
    hasCredentials,
  }
}

/**
 * Resolves active pCloud authentication via OAuth Bearer token (`PCLOUD_ACCESS_TOKEN`)
 * or direct username/password (`/userinfo?getauth=1&logout=1`) cached for 12 hours.
 */
export async function resolvePcloudAuth(options?: {
  forceRefresh?: boolean
}): Promise<ResolvedPcloudAuth> {
  if (typeof window !== 'undefined') {
    return {
      ok: false,
      reason: 'not_configured',
      error: 'pCloud server sync cannot execute in a browser environment.',
      baseUrl: 'https://api.pcloud.com',
    }
  }
  const { baseUrl } = resolveBaseUrlAndRegion()
  const accessToken = process.env.PCLOUD_ACCESS_TOKEN?.trim()

  if (accessToken) {
    return { ok: true, mode: 'bearer', token: accessToken, baseUrl }
  }

  const email = process.env.PCLOUD_EMAIL?.trim()
  const password = process.env.PCLOUD_PASSWORD?.trim()

  if (!email || !password) {
    return {
      ok: false,
      reason: 'not_configured',
      error: 'pCloud credentials are not configured.',
      baseUrl,
    }
  }

  const cacheKey = `${baseUrl}::${email}`
  const cached = globalForPcloud.__pcloudDirectAuthCache

  if (!options?.forceRefresh && cached && cached.cacheKey === cacheKey && Date.now() < cached.expiresAt) {
    return { ok: true, mode: 'auth', token: cached.token, baseUrl }
  }

  if (options?.forceRefresh) {
    invalidatePcloudAuthCache()
  }

  if (globalForPcloud.__pcloudInFlightAuth && !options?.forceRefresh) {
    return globalForPcloud.__pcloudInFlightAuth
  }

  const authPromise = (async (): Promise<ResolvedPcloudAuth> => {
    try {
      const loginUrl =
        `${baseUrl}/userinfo?getauth=1&logout=1` +
        `&username=${encodeURIComponent(email)}` +
        `&password=${encodeURIComponent(password)}`

      const response = await fetch(loginUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      const data = (await response.json().catch(() => null)) as PcloudApiResponse | null
      if (!response.ok || !data || data.result !== 0 || !data.auth) {
        return {
          ok: false,
          reason: 'auth_failed',
          error: data?.error || `pCloud direct authentication failed (code ${data?.result ?? response.status}).`,
          baseUrl,
        }
      }

      globalForPcloud.__pcloudDirectAuthCache = {
        cacheKey,
        token: data.auth,
        expiresAt: Date.now() + DIRECT_AUTH_TTL_MS,
      }

      return { ok: true, mode: 'auth', token: data.auth, baseUrl }
    } catch (err: unknown) {
      return {
        ok: false,
        reason: 'auth_failed',
        error: err instanceof Error ? err.message : 'Unable to reach pCloud auth endpoint.',
        baseUrl,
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
): Promise<{ ok: true; data: PcloudApiResponse; mode: 'bearer' | 'auth' } | { ok: false; reason: 'not_configured' | 'auth_failed' | 'api_error'; error: string }> {
  let auth = await resolvePcloudAuth()
  if (!auth.ok) {
    return { ok: false, reason: auth.reason, error: auth.error }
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
      }
    }

    // Automatically refresh cached direct-auth token when pCloud returns 1000/2000 auth error
    if ((data.result === 1000 || data.result === 2000) && auth.mode === 'auth' && attempt === 0) {
      const refreshed = await resolvePcloudAuth({ forceRefresh: true })
      if (!refreshed.ok) {
        return { ok: false, reason: refreshed.reason, error: refreshed.error }
      }
      auth = refreshed
      continue
    }

    if (data.result !== 0) {
      return {
        ok: false,
        reason: data.result === 1000 || data.result === 2000 ? 'auth_failed' : 'api_error',
        error: data.error || `pCloud API error code ${data.result}.`,
      }
    }

    return { ok: true, data, mode: auth.mode }
  }

  return { ok: false, reason: 'auth_failed', error: 'pCloud session retry exhausted.' }
}

/**
 * Ensures each directory prefix of `folderPath` exists in pCloud using `/createfolderifnotexists`.
 */
export async function ensurePcloudFolderPath(
  folderPath: string
): Promise<{ ok: true; path: string } | { ok: false; reason: 'not_configured' | 'auth_failed' | 'folder_error'; error: string }> {
  try {
    const segments = normalizeFolderSegments(folderPath)
    if (segments.length === 0) {
      return { ok: true, path: '/' }
    }

    let currentPath = ''
    for (const seg of segments) {
      currentPath = `${currentPath}/${seg}`
      const res = await callPcloudJson('/createfolderifnotexists', {
        path: currentPath,
      })

      if (!res.ok) {
        return {
          ok: false,
          reason: res.reason === 'not_configured' || res.reason === 'auth_failed' ? res.reason : 'folder_error',
          error: res.error,
        }
      }
    }

    return { ok: true, path: currentPath }
  } catch (err: unknown) {
    return {
      ok: false,
      reason: 'folder_error',
      error: err instanceof Error ? err.message : 'Failed to create pCloud folder hierarchy.',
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
        reason: uploadRes.reason === 'not_configured' || uploadRes.reason === 'auth_failed' ? uploadRes.reason : 'upload_error',
        error: uploadRes.error,
      }
    }

    const metaList = Array.isArray(uploadRes.data.metadata) ? uploadRes.data.metadata : []
    const firstMeta = metaList[0]

    return {
      synced: true,
      mode: uploadRes.mode,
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
 * Verifies `/userinfo` connectivity against pCloud and ensures `PCLOUD_ROOT_FOLDER` exists.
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
    // Force a fresh direct auth check when explicitly testing connection from Settings
    if (status.authMode === 'direct_auth') {
      const auth = await resolvePcloudAuth({ forceRefresh: true })
      if (!auth.ok) {
        return {
          ok: false,
          authMode: status.authMode,
          region: status.region,
          baseUrl: status.baseUrl,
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
        region: status.region,
        baseUrl: status.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        error: infoRes.error,
        testedAt,
      }
    }

    const folderRes = await ensurePcloudFolderPath(status.rootFolder)
    if (!folderRes.ok) {
      return {
        ok: false,
        authMode: status.authMode,
        region: status.region,
        baseUrl: status.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        accountEmail: infoRes.data.email || null,
        usedQuotaBytes: typeof infoRes.data.usedquota === 'number' ? infoRes.data.usedquota : null,
        totalQuotaBytes: typeof infoRes.data.quota === 'number' ? infoRes.data.quota : null,
        error: folderRes.error,
        testedAt,
      }
    }

    return {
      ok: true,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: folderRes.path,
      folderCreated: true,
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
