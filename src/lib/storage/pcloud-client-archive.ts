export type PcloudPdfCategory =
  | 'Invoices'
  | 'Receipts'
  | 'Quotations'
  | 'Agreements'
  | 'Owner_Vouchers'

/**
 * Fires a non-blocking background archive request to `/api/storage/pcloud-archive`.
 * Never throws or delays primary UI uploads or downloads.
 */
export function archiveBlobToPcloudInBackground({
  blob,
  filename,
  subfolder,
  category,
  contentType = 'application/pdf',
}: {
  blob: Blob
  filename: string
  subfolder?: string
  category?: PcloudPdfCategory
  contentType?: string
}): void {
  if (typeof window === 'undefined' || !blob || blob.size === 0) return

  const fd = new FormData()
  fd.append('file', blob, filename)
  fd.append('filename', filename)
  fd.append('content_type', contentType)
  if (subfolder) fd.append('subfolder', subfolder)
  if (category) fd.append('category', category)

  void fetch('/api/storage/pcloud-archive', {
    method: 'POST',
    body: fd,
  }).catch(() => {
    // Non-blocking cloud mirror; ignore offline/unconfigured failures
  })
}

/**
 * Extracts a PDF Blob from a jsPDF instance and archives it in background under `/PDF_Archive/<category>/`.
 */
export function archiveJsPdfInBackground(
  pdfDoc: { output: (type: 'blob') => Blob },
  options: { filename: string; category: PcloudPdfCategory }
): void {
  try {
    const rawBlob = pdfDoc.output('blob')
    const pdfBlob =
      rawBlob.type === 'application/pdf'
        ? rawBlob
        : new Blob([rawBlob], { type: 'application/pdf' })
    archiveBlobToPcloudInBackground({
      blob: pdfBlob,
      filename: options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`,
      category: options.category,
      contentType: 'application/pdf',
    })
  } catch {
    // Never interrupt local PDF download if blob extraction fails
  }
}
