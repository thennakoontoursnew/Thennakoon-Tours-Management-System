'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export interface OpenPdfPreviewConfig {
  title: string
  subtitle?: string
  badgeText?: string
  filename?: string
  generate: () => Promise<{ output: (type: 'blob') => Blob }>
}

/**
 * Shared state & Blob URL lifecycle manager for pre-save PDF preview modals.
 */
export function usePdfPreview() {
  const [isOpen, setIsOpen] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [meta, setMeta] = useState<{
    title: string
    subtitle?: string
    badgeText?: string
    filename?: string
  }>({ title: 'Document Preview' })

  const activeUrlRef = useRef<string | null>(null)
  const requestSeqRef = useRef(0)

  const revokeCurrentUrl = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current)
      activeUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      revokeCurrentUrl()
    }
  }, [revokeCurrentUrl])

  const closePreview = useCallback(() => {
    requestSeqRef.current += 1
    setIsOpen(false)
    setIsGenerating(false)
    setError(null)
    revokeCurrentUrl()
    setBlobUrl(null)
  }, [revokeCurrentUrl])

  const openPreview = useCallback(
    async ({ title, subtitle, badgeText, filename, generate }: OpenPdfPreviewConfig) => {
      const seq = ++requestSeqRef.current
      revokeCurrentUrl()
      setBlobUrl(null)
      setError(null)
      setMeta({ title, subtitle, badgeText, filename })
      setIsOpen(true)
      setIsGenerating(true)

      try {
        const doc = await generate()
        if (requestSeqRef.current !== seq) return
        const blob = doc.output('blob')
        const url = URL.createObjectURL(blob)
        activeUrlRef.current = url
        setBlobUrl(url)
      } catch (err: unknown) {
        if (requestSeqRef.current !== seq) return
        setError(err instanceof Error ? err.message : 'Failed to render PDF preview.')
      } finally {
        if (requestSeqRef.current === seq) {
          setIsGenerating(false)
        }
      }
    },
    [revokeCurrentUrl]
  )

  return {
    isOpen,
    isGenerating,
    blobUrl,
    error,
    title: meta.title,
    subtitle: meta.subtitle,
    badgeText: meta.badgeText,
    filename: meta.filename,
    openPreview,
    closePreview,
  }
}
