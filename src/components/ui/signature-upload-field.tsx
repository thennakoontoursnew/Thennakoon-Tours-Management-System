'use client'

import { useRef, useState } from 'react'
import { PenTool, Upload, Trash2, Loader2, AlertCircle, Check, RotateCcw } from 'lucide-react'
import {
  buildSingleFileBatchProgress,
  uploadFormDataWithProgress,
  type BatchUploadProgressState,
} from '@/lib/api/upload-with-progress'
import { UploadProgressPanel } from '@/components/shared/upload-progress-panel'

interface SignatureUploadFieldProps {
  label?: string
  helperText?: string
  value?: string | null
  onChange: (url: string | null) => void
  entityFolder: 'owners' | 'customers' | 'staff'
  entityId?: string
  compact?: boolean
  allowDraw?: boolean
}

export function SignatureUploadField({
  label = 'Saved E-Signature (Optional)',
  helperText = 'Transparent PNG recommended (Max 5MB). Auto-fills future Agreements & Extension Letters.',
  value,
  onChange,
  entityFolder,
  entityId,
  compact = false,
  allowDraw = false,
}: SignatureUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<BatchUploadProgressState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [drawMode, setDrawMode] = useState(false)
  const [isDrawing, setIsDrawing] = useState(false)
  const [hasStrokes, setHasStrokes] = useState(false)

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { x, y } = getCanvasPoint(e)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    setIsDrawing(true)
    setHasStrokes(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = getCanvasPoint(e)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const handlePointerUp = () => {
    setIsDrawing(false)
  }

  const handleClearCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasStrokes(false)
  }

  const uploadFile = async (file: File): Promise<boolean> => {
    setError(null)
    setUploading(true)
    setUploadProgress(
      buildSingleFileBatchProgress(
        file,
        { loadedBytes: 0, totalBytes: file.size, percent: 0, phase: 'uploading' },
        'E-Signature'
      )
    )
    try {
      const fd = new FormData()
      fd.append('signature_file', file)
      fd.append('entity_folder', entityFolder)
      if (entityId) fd.append('entity_id', entityId)
      const res = await uploadFormDataWithProgress<{ signatureUrl?: string }>(
        '/api/signatures/upload',
        fd,
        {
          method: 'POST',
          hasCloudSync: false,
          onProgress: (evt) => {
            setUploadProgress(buildSingleFileBatchProgress(file, evt, 'E-Signature'))
          },
        }
      )
      if (res.ok && res.data?.signatureUrl) {
        onChange(res.data.signatureUrl)
        setUploadProgress(null)
        return true
      }
      const errMsg = res.error || 'Failed to upload E-signature.'
      setUploadProgress(
        buildSingleFileBatchProgress(
          file,
          { loadedBytes: 0, totalBytes: file.size, percent: 0, phase: 'error', error: errMsg },
          'E-Signature'
        )
      )
      setError(errMsg)
      return false
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Upload failed.'
      setUploadProgress(
        buildSingleFileBatchProgress(
          file,
          { loadedBytes: 0, totalBytes: file.size, percent: 0, phase: 'error', error: errMsg },
          'E-Signature'
        )
      )
      setError(errMsg)
      return false
    } finally {
      setUploading(false)
    }
  }

  const handleSaveDrawnSignature = async () => {
    const canvas = canvasRef.current
    if (!canvas || !hasStrokes || uploading) return
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) {
      setError('Could not export drawn signature.')
      return
    }
    const file = new File([blob], 'drawn-signature.png', { type: 'image/png' })
    const ok = await uploadFile(file)
    if (ok) {
      setDrawMode(false)
      setHasStrokes(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    await uploadFile(file)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div
      className={`${
        compact ? 'p-3 rounded-xl' : 'p-4 rounded-2xl'
      } bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <PenTool size={13} className="text-amber-500" />
            <span>{label}</span>
          </label>
          <p className="text-[11px] text-slate-400 mt-0.5">{helperText}</p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            <span>{uploading ? 'Uploading...' : value ? 'Replace Signature' : 'Upload E-Signature'}</span>
          </button>

          {allowDraw && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setError(null)
                setDrawMode((prev) => !prev)
                setHasStrokes(false)
              }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                drawMode
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-400'
              }`}
            >
              <PenTool size={13} />
              <span>{drawMode ? 'Close Pad' : 'Draw Signature'}</span>
            </button>
          )}

          {value && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => onChange(null)}
              className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
              title="Remove Saved E-Signature"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {uploadProgress && (
        <UploadProgressPanel progress={uploadProgress} compact />
      )}

      {error && (
        <div className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1.5 font-medium">
          <AlertCircle size={13} />
          <span>{error}</span>
        </div>
      )}

      {allowDraw && drawMode ? (
        <div className="space-y-2">
          <canvas
            ref={canvasRef}
            width={340}
            height={110}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full max-w-sm h-28 rounded-xl bg-white border border-dashed border-amber-400 touch-none cursor-crosshair"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploading || !hasStrokes}
              onClick={handleClearCanvas}
              className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <RotateCcw size={12} /> Clear
            </button>
            <button
              type="button"
              disabled={uploading || !hasStrokes}
              onClick={handleSaveDrawnSignature}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              {uploading ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
              <span>{uploading ? 'Saving...' : 'Use Drawn Signature'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-xs h-16 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-2 overflow-hidden">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Saved E-Signature" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-[11px] text-slate-400">No E-signature uploaded yet</span>
          )}
        </div>
      )}
    </div>
  )
}
