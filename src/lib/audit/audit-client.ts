'use client'

export function logClientPdfDownload(params: {
  entityType: string
  entityId?: string | null
  referenceCode?: string | null
  documentTitle?: string
}): void {
  try {
    const label = params.referenceCode
      ? `${params.documentTitle || params.entityType} (${params.referenceCode})`
      : params.documentTitle || params.entityType

    void fetch('/api/audit-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        action: 'PDF_DOWNLOAD',
        entityType: params.entityType,
        entityId: params.entityId || null,
        referenceCode: params.referenceCode || null,
        description: `Downloaded PDF for ${label}`,
      }),
    }).catch(() => {
      // Non-blocking audit logging on client downloads
    })
  } catch {
    // Non-blocking
  }
}
