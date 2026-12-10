export type UploadPhase = 'queued' | 'uploading' | 'syncing_pcloud' | 'done' | 'error'

export interface UploadProgressEvent {
  loadedBytes: number
  totalBytes: number
  percent: number
  phase: 'uploading' | 'syncing_pcloud' | 'done'
}

export interface UploadWithProgressOptions {
  method?: 'POST' | 'PUT' | 'PATCH'
  onProgress?: (event: UploadProgressEvent) => void
  signal?: AbortSignal
  /** Set false for external CORS wildcard endpoints (e.g. direct pCloud upload). Defaults to true. */
  withCredentials?: boolean
  /** When true (default), browser->server maps 0-92%, server->pCloud wait shows 95% syncing_pcloud, completion shows 100% done. */
  hasCloudSync?: boolean
}

export interface UploadResponsePayload {
  success?: boolean
  result?: number
  error?: string
  warning?: string
  message?: string
  [key: string]: unknown
}

export interface UploadWithProgressResult<T = Record<string, unknown>> {
  ok: boolean
  status: number
  data: (UploadResponsePayload & T) | null
  error?: string
  aborted?: boolean
}

export interface FileItemProgressState {
  id: string
  fileName: string
  loadedBytes: number
  totalBytes: number
  percent: number
  phase: UploadPhase
  error?: string
}

export interface BatchUploadProgressState {
  totalFiles: number
  completedFiles: number
  failedFiles: number
  currentFileIndex: number
  currentFileId: string
  currentFileName: string
  loadedBytes: number
  totalBytes: number
  overallPercent: number
  phase: UploadPhase
  syncTargetLabel?: string
  itemStates: Record<string, FileItemProgressState>
}

export function formatFileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = bytes
  let unitIdx = 0
  while (size >= 1024 && unitIdx < units.length - 1) {
    size /= 1024
    unitIdx += 1
  }
  const decimals = unitIdx === 0 ? 0 : unitIdx === 1 ? 0 : 2
  return `${size.toFixed(decimals)} ${units[unitIdx]}`
}

function estimateFormDataBytes(formData: FormData): number {
  let total = 0
  for (const value of formData.values()) {
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      total += value.size
    } else if (typeof value === 'string') {
      total += value.length
    }
  }
  return Math.max(total, 1)
}

export function uploadFormDataWithProgress<T = Record<string, unknown>>(
  url: string,
  formData: FormData,
  options: UploadWithProgressOptions = {}
): Promise<UploadWithProgressResult<T>> {
  const { method = 'POST', onProgress, signal, hasCloudSync = true, withCredentials = true } = options
  const fallbackTotal = estimateFormDataBytes(formData)

  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({
        ok: false,
        status: 0,
        data: null,
        error: 'Upload was cancelled.',
        aborted: true,
      })
      return
    }

    const xhr = new XMLHttpRequest()
    let settled = false
    let lastKnownTotal = fallbackTotal

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort)
      }
    }

    const handleAbort = () => {
      if (settled) return
      xhr.abort()
    }

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true })
    }

    xhr.open(method, url, true)
    xhr.withCredentials = withCredentials
    if (withCredentials) {
      xhr.setRequestHeader('Accept', 'application/json')
    }

    xhr.upload.onprogress = (event: ProgressEvent<EventTarget>) => {
      if (settled) return
      const total = event.lengthComputable && event.total > 0 ? event.total : Math.max(fallbackTotal, event.loaded, 1)
      lastKnownTotal = total
      const clampedLoaded = Math.min(Math.max(event.loaded, 0), total)
      const ratio = Math.min(1, Math.max(0, clampedLoaded / total))

      if (hasCloudSync) {
        const percent = Math.min(92, Math.round(ratio * 92))
        onProgress?.({
          loadedBytes: clampedLoaded,
          totalBytes: total,
          percent,
          phase: ratio >= 1 ? 'syncing_pcloud' : 'uploading',
        })
      } else {
        const percent = Math.min(96, Math.round(ratio * 96))
        onProgress?.({
          loadedBytes: clampedLoaded,
          totalBytes: total,
          percent,
          phase: 'uploading',
        })
      }
    }

    xhr.upload.onload = () => {
      if (settled) return
      if (hasCloudSync) {
        onProgress?.({
          loadedBytes: lastKnownTotal,
          totalBytes: lastKnownTotal,
          percent: 95,
          phase: 'syncing_pcloud',
        })
      }
    }

    xhr.onload = () => {
      if (settled) return
      settled = true
      cleanup()

      const responseUrl = xhr.responseURL || ''
      const rawText = xhr.responseText || ''
      const contentType = xhr.getResponseHeader('content-type') || ''

      if (responseUrl.includes('/login') || (!contentType.includes('application/json') && rawText.trim().startsWith('<!DOCTYPE html'))) {
        resolve({
          ok: false,
          status: xhr.status || 401,
          data: null,
          error: 'Session expired or unauthorized. Please refresh and sign in again.',
        })
        return
      }

      let parsed: (UploadResponsePayload & T) | null = null
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as UploadResponsePayload & T
        } catch {
          parsed = null
        }
      }

      const httpOk = xhr.status >= 200 && xhr.status < 300
      const pcloudResultOk = typeof parsed?.result !== 'number' || parsed.result === 0
      const payloadSuccess = parsed?.success !== false && pcloudResultOk

      if (httpOk && payloadSuccess) {
        onProgress?.({
          loadedBytes: lastKnownTotal,
          totalBytes: lastKnownTotal,
          percent: 100,
          phase: 'done',
        })
        resolve({
          ok: true,
          status: xhr.status,
          data: parsed,
        })
        return
      }

      const serverError =
        (typeof parsed?.error === 'string' && parsed.error) ||
        (typeof parsed?.message === 'string' && parsed.message) ||
        (typeof parsed?.result === 'number' && parsed.result !== 0
          ? `pCloud API error (${parsed.result})`
          : xhr.status === 413
            ? 'File exceeds maximum allowed upload size.'
            : xhr.status === 0
              ? 'Network error while uploading file.'
              : `Upload failed with HTTP ${xhr.status}.`)

      resolve({
        ok: false,
        status: xhr.status,
        data: parsed,
        error: serverError,
      })
    }

    xhr.onerror = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve({
        ok: false,
        status: xhr.status || 0,
        data: null,
        error: 'Network connection lost during upload. Please try again.',
      })
    }

    xhr.onabort = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve({
        ok: false,
        status: 0,
        data: null,
        error: 'Upload cancelled.',
        aborted: true,
      })
    }

    xhr.send(formData)
  })
}

export function createInitialBatchProgress(
  items: Array<{ id: string; file: File }>,
  syncTargetLabel?: string
): BatchUploadProgressState {
  const itemStates: Record<string, FileItemProgressState> = {}
  let totalBytes = 0

  for (const item of items) {
    const size = Math.max(item.file.size || 0, 1)
    totalBytes += size
    itemStates[item.id] = {
      id: item.id,
      fileName: item.file.name,
      loadedBytes: 0,
      totalBytes: size,
      percent: 0,
      phase: 'queued',
    }
  }

  const first = items[0]
  return {
    totalFiles: items.length,
    completedFiles: 0,
    failedFiles: 0,
    currentFileIndex: items.length > 0 ? 1 : 0,
    currentFileId: first?.id ?? '',
    currentFileName: first?.file.name ?? '',
    loadedBytes: 0,
    totalBytes: Math.max(totalBytes, 1),
    overallPercent: 0,
    phase: 'queued',
    syncTargetLabel,
    itemStates,
  }
}

export function updateBatchItemProgress(
  state: BatchUploadProgressState,
  itemId: string,
  patch: Partial<FileItemProgressState>,
  meta?: { currentFileIndex?: number; syncTargetLabel?: string }
): BatchUploadProgressState {
  const prevItem = state.itemStates[itemId]
  if (!prevItem) return state

  const nextItem: FileItemProgressState = {
    ...prevItem,
    ...patch,
  }

  const nextItemStates: Record<string, FileItemProgressState> = {
    ...state.itemStates,
    [itemId]: nextItem,
  }

  const allItems = Object.values(nextItemStates)
  let totalBytes = 0
  let weightedLoaded = 0
  let completedFiles = 0
  let failedFiles = 0

  for (const item of allItems) {
    const itemTotal = Math.max(item.totalBytes, 1)
    totalBytes += itemTotal
    if (item.phase === 'done') {
      completedFiles += 1
      weightedLoaded += itemTotal
    } else if (item.phase === 'error') {
      failedFiles += 1
      weightedLoaded += itemTotal
    } else {
      weightedLoaded += Math.min(itemTotal, Math.max(0, Math.round((item.percent / 100) * itemTotal)))
    }
  }

  const safeTotal = Math.max(totalBytes, 1)
  const allFinished = completedFiles + failedFiles >= allItems.length && allItems.length > 0
  const overallPercent = allFinished
    ? 100
    : Math.min(99, Math.max(0, Math.round((weightedLoaded / safeTotal) * 100)))

  let batchPhase: UploadPhase = nextItem.phase
  if (allFinished) {
    batchPhase = failedFiles > 0 && completedFiles === 0 ? 'error' : 'done'
  } else if (nextItem.phase === 'error') {
    batchPhase = 'uploading'
  }

  return {
    ...state,
    completedFiles,
    failedFiles,
    currentFileIndex: meta?.currentFileIndex ?? state.currentFileIndex,
    currentFileId: itemId,
    currentFileName: nextItem.fileName,
    loadedBytes: Math.min(weightedLoaded, safeTotal),
    totalBytes: safeTotal,
    overallPercent,
    phase: batchPhase,
    syncTargetLabel: meta?.syncTargetLabel ?? state.syncTargetLabel,
    itemStates: nextItemStates,
  }
}

export function buildSingleFileBatchProgress(
  file: File,
  event: UploadProgressEvent | { percent: number; loadedBytes: number; totalBytes: number; phase: UploadPhase; error?: string },
  syncTargetLabel?: string
): BatchUploadProgressState {
  const safeTotal = Math.max(event.totalBytes || file.size || 1, 1)
  const item: FileItemProgressState = {
    id: 'single',
    fileName: file.name,
    loadedBytes: Math.min(event.loadedBytes, safeTotal),
    totalBytes: safeTotal,
    percent: event.percent,
    phase: event.phase,
    error: 'error' in event ? event.error : undefined,
  }
  return {
    totalFiles: 1,
    completedFiles: event.phase === 'done' ? 1 : 0,
    failedFiles: event.phase === 'error' ? 1 : 0,
    currentFileIndex: 1,
    currentFileId: 'single',
    currentFileName: file.name,
    loadedBytes: item.loadedBytes,
    totalBytes: safeTotal,
    overallPercent: event.percent,
    phase: event.phase,
    syncTargetLabel,
    itemStates: { single: item },
  }
}
