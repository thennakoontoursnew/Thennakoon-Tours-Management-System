'use client'

import { Cloud, ExternalLink, FileText } from 'lucide-react'
import { isImageDocument } from '@/lib/documents/document-types'

interface DocumentFileCellProps {
  fileUrl?: string | null
  fileName?: string | null
  pcloudPath?: string | null
  docLabel?: string
}

export function DocumentFileCell({
  fileUrl,
  fileName,
  pcloudPath,
  docLabel,
}: DocumentFileCellProps) {
  const rawUrl = typeof fileUrl === 'string' ? fileUrl.trim() : ''
  const isSafeUrl = /^(https?:\/\/|\/api\/pcloud\/file)/i.test(rawUrl)
  const cleanUrl = isSafeUrl
    ? rawUrl
    : pcloudPath
      ? `/api/pcloud/file?path=${encodeURIComponent(pcloudPath)}${fileName ? `&name=${encodeURIComponent(fileName)}` : ''}`
      : null
  const isImg = cleanUrl ? isImageDocument(fileName || cleanUrl) : false

  if (!cleanUrl && !pcloudPath && !fileName) {
    return <span className="text-[11px] text-slate-400 italic">No file attached</span>
  }

  return (
    <div className="flex items-center gap-2.5">
      {cleanUrl && isImg ? (
        <a
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={docLabel || fileName || 'Open image preview'}
          className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 block hover:opacity-85 transition-opacity"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cleanUrl} alt={docLabel || fileName || 'Document preview'} className="w-full h-full object-cover" />
        </a>
      ) : cleanUrl ? (
        <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
          <FileText size={16} className="text-amber-500" />
        </div>
      ) : null}

      <div className="min-w-0 space-y-0.5">
        {cleanUrl && (
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
          >
            <ExternalLink size={11} />
            <span>View File</span>
          </a>
        )}
        {fileName && (
          <p className="text-[10px] text-slate-500 font-mono truncate max-w-[160px]" title={fileName}>
            {fileName}
          </p>
        )}
        {pcloudPath && (
          <p
            className="inline-flex items-center gap-1 text-[10px] text-sky-600 dark:text-sky-400 font-mono truncate max-w-[180px]"
            title={`Backed up to pCloud: ${pcloudPath}`}
          >
            <Cloud size={10} className="shrink-0" />
            <span className="truncate">{pcloudPath}</span>
          </p>
        )}
      </div>
    </div>
  )
}
