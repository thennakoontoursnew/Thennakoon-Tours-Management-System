import {
  jsPDF,
  autoTable,
  getLetterheadBase64,
  drawLetterheadOnPage,
  drawAlignedKeyValueRow,
  drawPreparedBySection,
  loadPdfImageAsset,
  A4_MARGINS,
} from './pdf-engine'
import { setPdfDarkText } from './pdf-theme'
import {
  COMMERCIAL_PDF_FONT_SIZES as PDF_FONT_SIZES,
  COMMERCIAL_PDF_LINE_HEIGHTS as PDF_LINE_HEIGHTS,
  PDF_FONT_FAMILY,
} from './pdf-typography'
import type { CommercialMetadataRow, NormalizedCommercialDocument } from './commercial-letterhead-utils'

export const COMMERCIAL_TOP_START_Y = 38
export const COMMERCIAL_SAFE_BOTTOM_Y = 243

async function resolvePdfDataUrl(url?: string | null): Promise<string | null> {
  if (!url || typeof url !== 'string' || !url.trim()) return null
  const trimmed = url.trim()
  if (trimmed.startsWith('data:image/')) {
    return trimmed
  }
  const loaded = await loadPdfImageAsset(trimmed)
  if (loaded?.dataUrl) return loaded.dataUrl

  // Fallback for Node/server execution for local public paths or fetchable URLs
  if (typeof window === 'undefined') {
    if (trimmed.startsWith('/')) {
      try {
        const fs = await import('fs')
        const path = await import('path')
        const filePath = path.join(process.cwd(), 'public', trimmed.replace(/^\/+/, ''))
        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath).toLowerCase()
          const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png'
          return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`
        }
      } catch {
        return null
      }
    }
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const res = await fetch(trimmed)
        if (!res.ok) return null
        const buf = Buffer.from(await res.arrayBuffer())
        const ct = res.headers.get('content-type') || 'image/png'
        const mime = ct.includes('jpeg') || ct.includes('jpg') ? 'image/jpeg' : 'image/png'
        return `data:${mime};base64,${buf.toString('base64')}`
      } catch {
        return null
      }
    }
  }
  return null
}

function measureMetadataColumnHeight(
  doc: jsPDF,
  rows: CommercialMetadataRow[],
  labelWidth: number,
  maxWidth: number,
  lineHeight: number
): number {
  doc.setFontSize(PDF_FONT_SIZES.smallLabel)
  let h = 0
  for (const row of rows) {
    if (!row.value) continue
    doc.setFont(PDF_FONT_FAMILY, row.boldValue !== false ? 'bold' : 'normal')
    const cleanVal = String(row.value)
      .replace(/ˢᵗ/g, 'st')
      .replace(/ⁿᵈ/g, 'nd')
      .replace(/ʳᵈ/g, 'rd')
      .replace(/ᵗʰ/g, 'th')
    const lines = doc.splitTextToSize(cleanVal, maxWidth) as string[]
    h += Math.max(1, lines.length) * lineHeight
  }
  void labelWidth
  return h
}

function getStatusPillColors(status?: string | null): {
  border: [number, number, number]
  text: [number, number, number]
} | null {
  const st = (status || '').toLowerCase()
  if (st === 'paid' || st === 'accepted') {
    return { border: [4, 120, 87], text: [4, 120, 87] }
  }
  if (st === 'partially_paid' || st === 'sent') {
    return { border: [180, 83, 9], text: [180, 83, 9] }
  }
  if (st === 'issued') {
    return { border: [29, 78, 216], text: [29, 78, 216] }
  }
  if (st === 'overdue' || st === 'rejected' || st === 'cancelled') {
    return { border: [190, 18, 60], text: [190, 18, 60] }
  }
  return null
}

/**
 * Generates an official A4 commercial PDF (Quotation or Commercial Invoice) using the unified
 * clean transparent sharp-bordered A4 style over the Thennakoon Tours letterhead.
 */
export async function generateUnifiedCommercialPDF(
  normalized: NormalizedCommercialDocument,
  companySettings?: Record<string, unknown> | null
) {
  const doc = new jsPDF('p', 'mm', 'a4')
  const base64Letterhead = await getLetterheadBase64(companySettings || undefined)

  const [prepSigDataUrl, sealAsset] = await Promise.all([
    resolvePdfDataUrl(normalized.preparedBy.signatureUrl),
    loadPdfImageAsset(normalized.companySealUrl),
  ])
  const sealDataUrl = sealAsset?.dataUrl || (await resolvePdfDataUrl(normalized.companySealUrl))

  if (base64Letterhead) {
    drawLetterheadOnPage(doc, base64Letterhead)
  }

  let currentY = COMMERCIAL_TOP_START_Y

  const ensureSpace = (requiredHeight: number) => {
    if (currentY + requiredHeight > COMMERCIAL_SAFE_BOTTOM_Y) {
      doc.addPage()
      if (base64Letterhead) {
        drawLetterheadOnPage(doc, base64Letterhead)
      }
      currentY = A4_MARGINS.top
    }
  }

  // 1. Clean Transparent Split Header (Title left | Reference & bordered status right)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(15)
  doc.setTextColor(15, 23, 42)
  doc.text(normalized.bannerTitle, A4_MARGINS.left, currentY + 4.5)

  const refText = `${normalized.refLabel}: ${normalized.refDisplay}`
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(15, 23, 42)
  doc.text(refText, A4_MARGINS.right, currentY + 4.5, { align: 'right' })

  if (normalized.kind === 'invoice' && normalized.statusLabel) {
    const colors = getStatusPillColors(normalized.status)
    if (colors) {
      const refW = doc.getTextWidth(refText)
      doc.setFontSize(7.5)
      const labelUpper = normalized.statusLabel.toUpperCase()
      const pillW = Math.max(14, doc.getTextWidth(labelUpper) + 5)
      const pillX = A4_MARGINS.right - refW - pillW - 3.5
      const pillY = currentY + 0.3
      doc.setDrawColor(colors.border[0], colors.border[1], colors.border[2])
      doc.setLineWidth(0.35)
      doc.rect(pillX, pillY, pillW, 5.2, 'S')
      doc.setTextColor(colors.text[0], colors.text[1], colors.text[2])
      doc.text(labelUpper, pillX + pillW / 2, pillY + 3.6, { align: 'center' })
    }
  }

  currentY += 7.5
  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.line(A4_MARGINS.left, currentY, A4_MARGINS.right, currentY)
  currentY += 3.5

  // 2. Crisp Transparent 2-Column Metadata Grid Box
  const leftLabelX = A4_MARGINS.left + 4
  const rightLabelX = A4_MARGINS.left + 92
  const leftLabelW = 26
  const rightLabelW = 25
  const leftValMaxW = 56
  const rightValMaxW = 57
  const rowLineH = 4.0

  const leftContentH = measureMetadataColumnHeight(doc, normalized.leftRows, leftLabelW, leftValMaxW, rowLineH)
  const rightContentH = measureMetadataColumnHeight(doc, normalized.rightRows, rightLabelW, rightValMaxW, rowLineH)
  const cardHeight = Math.max(24, Math.max(leftContentH, rightContentH) + 7.5)

  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.rect(A4_MARGINS.left, currentY, A4_MARGINS.width, cardHeight, 'S')
  doc.line(A4_MARGINS.left + 88, currentY, A4_MARGINS.left + 88, currentY + cardHeight)

  let leftY = currentY + 5.6
  let rightY = currentY + 5.6

  for (const row of normalized.leftRows) {
    leftY = drawAlignedKeyValueRow(doc, row.label, row.value, leftLabelX, leftY, {
      labelWidth: leftLabelW,
      fontSize: PDF_FONT_SIZES.smallLabel,
      isBoldLabel: row.label === normalized.partyHeading,
      isBoldValue: row.boldValue ?? true,
      maxWidth: leftValMaxW,
      lineHeight: rowLineH,
    })
  }

  for (const row of normalized.rightRows) {
    rightY = drawAlignedKeyValueRow(doc, row.label, row.value, rightLabelX, rightY, {
      labelWidth: rightLabelW,
      fontSize: PDF_FONT_SIZES.smallLabel,
      isBoldLabel: false,
      isBoldValue: row.boldValue ?? true,
      maxWidth: rightValMaxW,
      lineHeight: rowLineH,
    })
  }

  currentY += cardHeight + 4.5

  // 3. Unified Line Items Table
  const tableHead = [[
    normalized.tableHeaders.index,
    normalized.tableHeaders.description,
    normalized.tableHeaders.qty,
    normalized.tableHeaders.unitRate,
    normalized.tableHeaders.lineTotal,
  ]]

  const tableRows =
    normalized.items.length > 0
      ? normalized.items.map((item) => [
          item.index,
          item.description,
          item.qtyLabel,
          item.unitRateFormatted,
          item.lineTotalFormatted,
        ])
      : [[1, 'Service Line Item', '1', `${normalized.currency} 0.00`, `${normalized.currency} 0.00`]]

  autoTable(doc, {
    startY: currentY,
    head: tableHead,
    body: tableRows,
    theme: 'grid',
    margin: {
      left: A4_MARGINS.left,
      right: 210 - A4_MARGINS.right,
      top: A4_MARGINS.top,
      bottom: 297 - COMMERCIAL_SAFE_BOTTOM_Y,
    },
    styles: {
      font: PDF_FONT_FAMILY,
      fontSize: PDF_FONT_SIZES.tableBody,
      cellPadding: 2.3,
      fillColor: false as const,
      textColor: [15, 23, 42],
      valign: 'middle',
      lineColor: [15, 23, 42],
      lineWidth: 0.35,
    },
    headStyles: {
      font: PDF_FONT_FAMILY,
      fillColor: false as const,
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: PDF_FONT_SIZES.tableHeader,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', valign: 'middle' },
      1: { cellWidth: 'auto', halign: 'left', valign: 'middle' },
      2: { cellWidth: 16, halign: 'center', valign: 'middle' },
      3: { cellWidth: 36, halign: 'right', valign: 'middle' },
      4: { cellWidth: 38, halign: 'right', valign: 'middle' },
    },
    willDrawPage: (data) => {
      if (base64Letterhead && data.pageNumber > 1) {
        drawLetterheadOnPage(doc, base64Letterhead)
      }
    },
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentY = (doc as any).lastAutoTable.finalY + 5

  // 4. Right-Aligned Financial Totals Summary
  const totalsWidth = 84
  const totalsX = A4_MARGINS.right - totalsWidth
  const expectedTotalsRows =
    normalized.summaryRows.length + (normalized.kind === 'invoice' ? 3 : 1)
  ensureSpace(expectedTotalsRows * 4.5 + 14)

  doc.setFontSize(PDF_FONT_SIZES.body)
  for (const sRow of normalized.summaryRows) {
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    if (sRow.tone === 'discount') {
      doc.setTextColor(190, 18, 60)
    } else if (sRow.tone === 'addition') {
      doc.setTextColor(4, 120, 87)
    } else if (sRow.tone === 'deposit') {
      doc.setTextColor(146, 64, 14)
    } else {
      doc.setTextColor(34, 34, 34)
    }

    const cleanLabel =
      sRow.label.length > 30 ? `${sRow.label.slice(0, 29)}...` : sRow.label
    doc.text(cleanLabel, totalsX, currentY)
    doc.text(sRow.valueFormatted, A4_MARGINS.right, currentY, { align: 'right' })
    currentY += 4.3
  }

  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.line(totalsX, currentY, A4_MARGINS.right, currentY)
  currentY += 3.8

  if (normalized.kind === 'quotation') {
    const barH = 7.4
    doc.setDrawColor(15, 23, 42)
    doc.setLineWidth(0.4)
    doc.rect(totalsX - 2, currentY - 1.8, totalsWidth + 2, barH, 'S')
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(15, 23, 42)
    doc.text(`${normalized.grandTotalLabel}:`, totalsX + 1.5, currentY + 3.1)
    doc.text(normalized.grandTotalFormatted, A4_MARGINS.right - 2, currentY + 3.1, { align: 'right' })
    currentY += barH + 2.5
  } else {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.body)
    setPdfDarkText(doc)
    doc.text(normalized.grandTotalLabel, totalsX, currentY)
    doc.text(normalized.grandTotalFormatted, A4_MARGINS.right, currentY, { align: 'right' })
    currentY += 4.4

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.body)
    doc.setTextColor(4, 120, 87)
    doc.text('Amount Paid', totalsX, currentY)
    doc.text(`- ${normalized.amountPaidFormatted || `${normalized.currency} 0.00`}`, A4_MARGINS.right, currentY, {
      align: 'right',
    })
    currentY += 4.2

    const barH = 7.8
    doc.setDrawColor(15, 23, 42)
    doc.setLineWidth(0.4)
    doc.rect(totalsX - 2, currentY - 2.2, totalsWidth + 2, barH, 'S')
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    doc.setTextColor(15, 23, 42)
    doc.text('BALANCE DUE', totalsX + 1.5, currentY + 3.0)
    doc.text(
      normalized.balanceDueFormatted || `${normalized.currency} 0.00`,
      A4_MARGINS.right - 2,
      currentY + 3.0,
      { align: 'right' }
    )
    currentY += barH + 2.5
  }

  // 5. Special Notes & Important Terms (Clean Transparent Sharp-Bordered Boxes)
  if (normalized.specialNotes.trim()) {
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    const splitNotes = doc.splitTextToSize(normalized.specialNotes, A4_MARGINS.width - 6) as string[]
    const headerH = 5.8
    const bodyH = Math.max(7, splitNotes.length * PDF_LINE_HEIGHTS.compact + 4)
    ensureSpace(headerH + bodyH + 4)

    doc.setDrawColor(15, 23, 42)
    doc.setLineWidth(0.35)
    doc.rect(A4_MARGINS.left, currentY, A4_MARGINS.width, headerH, 'S')
    doc.rect(A4_MARGINS.left, currentY + headerH, A4_MARGINS.width, bodyH, 'S')

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    doc.setTextColor(15, 23, 42)
    doc.text('SPECIAL NOTES', A4_MARGINS.left + 3, currentY + 4.1)

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    doc.setTextColor(15, 23, 42)
    doc.text(splitNotes, A4_MARGINS.left + 3, currentY + headerH + 4.2)
    currentY += headerH + bodyH + 3.5
  }

  if (normalized.importantTerms.trim()) {
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    const splitTerms = doc.splitTextToSize(normalized.importantTerms, A4_MARGINS.width - 6) as string[]
    const headerH = 5.8
    const bodyH = Math.max(7, splitTerms.length * PDF_LINE_HEIGHTS.compact + 4)
    ensureSpace(headerH + bodyH + 4)

    doc.setDrawColor(15, 23, 42)
    doc.setLineWidth(0.35)
    doc.rect(A4_MARGINS.left, currentY, A4_MARGINS.width, headerH, 'S')
    doc.rect(A4_MARGINS.left, currentY + headerH, A4_MARGINS.width, bodyH, 'S')

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    doc.setTextColor(15, 23, 42)
    doc.text('IMPORTANT TERMS & CONDITIONS', A4_MARGINS.left + 3, currentY + 4.1)

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    doc.setTextColor(15, 23, 42)
    doc.text(splitTerms, A4_MARGINS.left + 3, currentY + headerH + 4.2)
    currentY += headerH + bodyH + 4.0
  }

  // 6. Payment & Bank Details (Left Sharp Bordered Box) + Prepared By & Company Seal
  const bankBoxW = 92
  const bankHeaderH = 6.0
  const bankBodyH = 21.0
  const bankBoxH = bankHeaderH + bankBodyH
  const prepSignatureExtraH = prepSigDataUrl ? 14 : 0
  const bottomRowH = Math.max(bankBoxH, 18 + prepSignatureExtraH)
  ensureSpace(bottomRowH + 2)

  // Draw Payment & Bank Details Box on the Left
  const rowStartY = currentY
  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.rect(A4_MARGINS.left, rowStartY, bankBoxW, bankHeaderH, 'S')
  doc.rect(A4_MARGINS.left, rowStartY + bankHeaderH, bankBoxW, bankBodyH, 'S')

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
  doc.setTextColor(15, 23, 42)
  doc.text('PAYMENT & BANK DETAILS', A4_MARGINS.left + 3.5, rowStartY + 4.2)

  let bY = rowStartY + bankHeaderH + 4.6
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.smallLabel)
  doc.setTextColor(15, 23, 42)
  doc.text(normalized.bankDetails.accountName, A4_MARGINS.left + 3.5, bY)

  bY += 4.3
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.text(`Account # ${normalized.bankDetails.accountNumber}`, A4_MARGINS.left + 3.5, bY)

  bY += 4.3
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.text(normalized.bankDetails.bankName, A4_MARGINS.left + 3.5, bY)

  bY += 4.3
  doc.text(`Swift Code : ${normalized.bankDetails.swiftCode}`, A4_MARGINS.left + 3.5, bY)

  // Draw PREPARED BY Block beside Bank Details (Right Column) + Company Seal
  const prepX = A4_MARGINS.left + bankBoxW + 10
  drawPreparedBySection(
    doc,
    'PREPARED BY:',
    normalized.preparedBy.name,
    normalized.preparedBy.designation,
    normalized.preparedBy.companyName,
    prepX,
    rowStartY + 4.5,
    prepSigDataUrl
  )

  if (sealDataUrl) {
    try {
      const ratio =
        sealAsset && sealAsset.width > 0 && sealAsset.height > 0
          ? Math.min(20 / sealAsset.width, 20 / sealAsset.height)
          : 1
      const sealW = sealAsset ? sealAsset.width * ratio : 18
      const sealH = sealAsset ? sealAsset.height * ratio : 18
      const isJpg = sealDataUrl.includes('image/jpeg') || sealDataUrl.includes('image/jpg')
      doc.addImage(
        sealDataUrl,
        isJpg ? 'JPEG' : 'PNG',
        A4_MARGINS.right - sealW - 2,
        rowStartY + 3,
        sealW,
        sealH
      )
    } catch {
      // Ignore seal rendering issues gracefully
    }
  }

  return doc
}
