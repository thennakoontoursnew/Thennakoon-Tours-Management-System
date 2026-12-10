import { NextResponse } from 'next/server'
import { requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { getPcloudFileStreamLink, resolvePcloudRootFolder } from '@/lib/storage/pcloud-sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function sanitizeDownloadFilename(raw?: string | null): string {
  const base = (raw || '').split(/[\\/]/).pop()?.trim() || 'vehicle-media'
  return base.replace(/["\\\r\n]/g, '_')
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser()
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const requestedPath = url.searchParams.get('path')?.trim() || ''
    const fileId = url.searchParams.get('fileId')?.trim() || ''
    const isDownload = url.searchParams.get('download') === '1'
    const explicitName = url.searchParams.get('name')?.trim() || ''

    if (!requestedPath && !fileId) {
      return NextResponse.json(
        { success: false, error: 'Either path or fileId query parameter is required.' },
        { status: 400 }
      )
    }

    if (requestedPath) {
      const rootFolder = resolvePcloudRootFolder()
      if (
        !requestedPath.startsWith(`${rootFolder}/`) ||
        requestedPath.includes('..') ||
        requestedPath.includes('\\')
      ) {
        return NextResponse.json(
          { success: false, error: 'Forbidden pCloud path outside system root folder.' },
          { status: 403 }
        )
      }
    }

    let linkRes = await getPcloudFileStreamLink({
      path: requestedPath || undefined,
      fileId: fileId || undefined,
    })

    // Fallback by fileId if a moved/renamed path fails, or vice versa
    if (!linkRes.ok && requestedPath && fileId) {
      linkRes = await getPcloudFileStreamLink({ fileId })
    }

    if (!linkRes.ok) {
      return NextResponse.json(
        { success: false, error: linkRes.error || 'Unable to resolve pCloud file stream.' },
        { status: 404 }
      )
    }

    const forwardHeaders: Record<string, string> = {}
    const rangeHeader = request.headers.get('range')
    if (rangeHeader) {
      forwardHeaders.Range = rangeHeader
    }

    const upstream = await fetch(linkRes.streamUrl, {
      method: 'GET',
      headers: forwardHeaders,
      cache: 'no-store',
    })

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { success: false, error: `pCloud media stream returned status ${upstream.status}.` },
        { status: upstream.status >= 400 ? upstream.status : 502 }
      )
    }

    const responseHeaders = new Headers()
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream'
    responseHeaders.set('Content-Type', contentType)

    const contentLength = upstream.headers.get('content-length')
    if (contentLength) responseHeaders.set('Content-Length', contentLength)

    const contentRange = upstream.headers.get('content-range')
    if (contentRange) responseHeaders.set('Content-Range', contentRange)

    const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes'
    responseHeaders.set('Accept-Ranges', acceptRanges)
    responseHeaders.set('Cache-Control', 'private, max-age=300')

    const fallbackName = requestedPath.split('/').pop() || 'media-file'
    const downloadName = sanitizeDownloadFilename(explicitName || fallbackName)
    responseHeaders.set(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${downloadName}"`
    )

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Unexpected error streaming pCloud file.',
      },
      { status: 500 }
    )
  }
}
