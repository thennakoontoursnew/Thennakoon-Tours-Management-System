import {
  jsPDF,
  autoTable,
  getLetterheadBase64,
  drawLetterheadOnPage,
  loadPdfImageAsset,
  A4_MARGINS,
} from './pdf-engine'
import { PDF_FONT_FAMILY } from './pdf-typography'
import { COMPANY_CONFIG } from '@/lib/company-config'
import { normalizeNewlines } from '@/lib/utils/formatters'
import {
  HIRING_YELLOW_HIGHLIGHT_TERM_PREFIX,
  buildHiringExtraKmNoteLine,
  formatDeliveryDateLabel,
  resolveHiringBankDetails,
  resolveHiringTermsList,
} from '@/lib/divisions/hiring-quotation-defaults'

function formatHiringDate(raw?: string | null): string {
  if (!raw) return '—'
  const clean = String(raw).trim().slice(0, 10)
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return clean
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMoney(amount: unknown, currency: string = 'LKR'): string {
  const num = Number(amount ?? 0)
  const safe = Number.isFinite(num) ? num : 0
  return `${(currency || 'LKR').toUpperCase()} ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

async function resolveDataUrl(url?: string | null): Promise<string | null> {
  if (!url || typeof url !== 'string' || !url.trim()) return null
  if (url.trim().startsWith('data:image/')) return url.trim()
  const loaded = await loadPdfImageAsset(url.trim())
  return loaded?.dataUrl || null
}

/**
 * Generates an A4 Hiring (With Driver / Tours) Quotation PDF matching the W/D template (WD8119.pdf)
 * wrapped cleanly inside the official Thennakoon Tours letterhead banner & footer.
 */
export async function generateHiringQuotationPDF(
  quotation: Record<string, unknown>,
  companySettings?: Record<string, unknown> | null
) {
  const doc = new jsPDF('p', 'mm', 'a4')
  const base64Letterhead = await getLetterheadBase64(companySettings || undefined)

  const cs = (companySettings || {}) as Record<string, unknown>
  const preparedProfile = (quotation.prepared_by_profile || {}) as Record<string, unknown>
  const sealUrl =
    (typeof cs.company_seal_url === 'string' && cs.company_seal_url.trim()) ||
    '/images/thennakoon-seal.png'
  const sigUrl =
    (typeof preparedProfile.signature_url === 'string' && preparedProfile.signature_url.trim()) ||
    (typeof cs.signature_url === 'string' && cs.signature_url.trim()) ||
    null

  const [sealDataUrl, sigDataUrl] = await Promise.all([resolveDataUrl(sealUrl), resolveDataUrl(sigUrl)])

  if (base64Letterhead) {
    drawLetterheadOnPage(doc, base64Letterhead)
  }

  let currentY = 39
  const left = A4_MARGINS.left
  const right = A4_MARGINS.right
  const width = A4_MARGINS.width

  const ensureSpace = (needed: number) => {
    if (currentY + needed > 246) {
      doc.addPage()
      if (base64Letterhead) {
        drawLetterheadOnPage(doc, base64Letterhead)
      }
      currentY = A4_MARGINS.top
    }
  }

  const currency = String(quotation.currency || 'LKR').toUpperCase()
  const quotationNumber = String(quotation.quotation_number || 'W/D-PREVIEW')
  const customerObj = (quotation.customer || quotation.customer_snapshot || {}) as Record<string, unknown>
  const rawName = String(
    customerObj.full_name || customerObj.company_name || 'Valued Client'
  ).trim()
  const salutation = String(customerObj.salutation || '').trim()
  const customerDisplay = salutation ? `${salutation} ${rawName}` : rawName
  const customerMobile = String(customerObj.mobile || customerObj.phone || '').trim()
  const customerEmail = String(customerObj.email || '').trim()

  // 1. Header Line: QUOTATION (left) | QUOTATION # W/D-8119 (right)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(16)
  doc.setTextColor(15, 23, 42)
  doc.text('QUOTATION', left, currentY)

  doc.setFontSize(11)
  doc.text(`QUOTATION #   ${quotationNumber}`, right, currentY, { align: 'right' })
  currentY += 4.5

  // 2. Boxed To / Date Row
  const toColW = width * 0.65
  const dateColW = width - toColW
  const toSubParts = [customerMobile, customerEmail].filter(Boolean).join(' • ')
  const toBoxH = toSubParts ? 14.5 : 10.5

  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.rect(left, currentY, toColW, toBoxH)
  doc.rect(left + toColW, currentY, dateColW, toBoxH)

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(15, 23, 42)
  doc.text('To:', left + 3, currentY + 5.5)
  doc.text(customerDisplay, left + 12, currentY + 5.5, { maxWidth: toColW - 15 })

  if (toSubParts) {
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(71, 85, 105)
    doc.text(toSubParts, left + 12, currentY + 10.5, { maxWidth: toColW - 15 })
  }

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text('Date', left + toColW + 3, currentY + 4.3)
  doc.setFontSize(9.5)
  doc.setTextColor(15, 23, 42)
  doc.text(
    formatHiringDate(typeof quotation.quotation_date === 'string' ? quotation.quotation_date : null),
    left + toColW + 3,
    currentY + 9.2
  )

  currentY += toBoxH + 2.5

  // 3. Four-Column Metadata Strip (NATURE OF THE QUOTATION | DELIVERY DATE | PAYMENT TERMS | DUE DATE)
  const natureText = String(quotation.nature_of_quotation || 'Hiring').trim() || 'Hiring'
  const deliveryLabel =
    String(quotation.delivery_date_label || '').trim() ||
    formatDeliveryDateLabel(
      typeof quotation.rental_start_date === 'string' ? quotation.rental_start_date : null,
      typeof quotation.rental_end_date === 'string' ? quotation.rental_end_date : null
    ) ||
    'As Scheduled'
  const paymentTermsText = String(quotation.payment_terms || 'ON DELIVERY').trim() || 'ON DELIVERY'
  const dueDateText = quotation.due_date
    ? formatHiringDate(String(quotation.due_date))
    : '—'

  autoTable(doc, {
    startY: currentY,
    margin: { left, right: 210 - right },
    theme: 'grid',
    styles: {
      font: PDF_FONT_FAMILY,
      fontSize: 8.5,
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.35,
      cellPadding: { top: 1.8, bottom: 1.8, left: 2.5, right: 2.5 },
      halign: 'center',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    bodyStyles: {
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    head: [['NATURE OF THE QUOTATION', 'DELIVERY DATE', 'PAYMENT TERMS', 'DUE DATE']],
    body: [[natureText, deliveryLabel, paymentTermsText, dueDateText]],
    columnStyles: {
      0: { cellWidth: 46 },
      1: { cellWidth: 52 },
      2: { cellWidth: 44 },
      3: { cellWidth: 38 },
    },
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentY = ((doc as any).lastAutoTable?.finalY || currentY + 16) + 2.5

  // 4. Three-Column Line Items Table: DESCRIPTION | Allowed KM | LINE TOTAL
  const rawItems = Array.isArray(quotation.items)
    ? (quotation.items as Array<Record<string, unknown>>)
    : []

  const itemRows = rawItems.map((it) => {
    const vehRel = (it.vehicle || {}) as Record<string, unknown>
    const vName = String(
      it.vehicle_name_snapshot || vehRel.vehicle_name || it.description || 'Hiring Vehicle'
    ).trim()
    const descRaw = String(it.description || vName).trim()
    const allowedKm = Number(it.allowed_km ?? 0)
    const allowedKmLabel = Number.isFinite(allowedKm) && allowedKm > 0 ? `${allowedKm.toLocaleString('en-US')} KM` : 'As Agreed'
    const computedLineTotal =
      Number(it.line_total ?? 0) ||
      Number(it.number_of_days || 1) * Number(it.unit_rate || 0) * Number(it.quantity || 1) +
        Number(it.driver_charge || 0) +
        Number(it.additional_charge || 0)

    return [descRaw, allowedKmLabel, formatMoney(computedLineTotal, currency)]
  })

  const bodyWithTotals: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [
    ...itemRows,
  ]

  const subtotal = Number(quotation.subtotal ?? 0)
  const discountAmt = Number(quotation.discount_amount ?? 0)
  const addCharges = Number(quotation.additional_charges ?? 0)
  const taxAmt = Number(quotation.tax_amount ?? 0)
  const depositAmt = Number(quotation.refundable_deposit ?? 0)
  const grandTotal = Number(quotation.grand_total ?? Math.max(0, subtotal - discountAmt + addCharges + taxAmt + depositAmt))

  if (discountAmt > 0) {
    bodyWithTotals.push([
      { content: 'Discount', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', textColor: [185, 28, 28] } },
      { content: `- ${formatMoney(discountAmt, currency)}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [185, 28, 28] } },
    ])
  }
  if (addCharges > 0) {
    bodyWithTotals.push([
      { content: 'Additional Charges', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatMoney(addCharges, currency), styles: { halign: 'right', fontStyle: 'bold' } },
    ])
  }
  if (taxAmt > 0) {
    bodyWithTotals.push([
      { content: 'Tax / VAT', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatMoney(taxAmt, currency), styles: { halign: 'right', fontStyle: 'bold' } },
    ])
  }
  if (depositAmt > 0) {
    bodyWithTotals.push([
      { content: 'Refundable Security Deposit', colSpan: 2, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatMoney(depositAmt, currency), styles: { halign: 'right', fontStyle: 'bold' } },
    ])
  }

  bodyWithTotals.push([
    {
      content: 'GRAND TOTAL',
      colSpan: 2,
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252], fontSize: 9.5 },
    },
    {
      content: formatMoney(grandTotal, currency),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252], fontSize: 9.5 },
    },
  ])

  autoTable(doc, {
    startY: currentY,
    margin: { left, right: 210 - right },
    theme: 'grid',
    styles: {
      font: PDF_FONT_FAMILY,
      fontSize: 8.5,
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.35,
      cellPadding: { top: 2.2, bottom: 2.2, left: 2.8, right: 2.8 },
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
    },
    head: [
      [
        { content: 'DESCRIPTION', styles: { halign: 'left' } },
        { content: 'Allowed KM', styles: { halign: 'center' } },
        { content: 'LINE TOTAL', styles: { halign: 'right' } },
      ],
    ],
    body: bodyWithTotals,
    columnStyles: {
      0: { cellWidth: 108, halign: 'left' },
      1: { cellWidth: 32, halign: 'center' },
      2: { cellWidth: 40, halign: 'right', fontStyle: 'bold' },
    },
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentY = ((doc as any).lastAutoTable?.finalY || currentY + 28) + 4

  // 5. Boxed Special Note (Extra KM line + 12 Hiring clauses with yellow Tax/Highway highlight + bordered Full Payment + WhatsApp slip)
  const hiringBank = resolveHiringBankDetails({
    hiring_bank_account_name:
      (quotation.bank_account_name_snapshot as string | null | undefined) ||
      (cs.hiring_bank_account_name as string | null | undefined),
    hiring_bank_name:
      (quotation.bank_name_snapshot as string | null | undefined) ||
      (cs.hiring_bank_name as string | null | undefined),
    hiring_bank_branch:
      (quotation.bank_branch_snapshot as string | null | undefined) ||
      (cs.hiring_bank_branch as string | null | undefined),
    hiring_bank_account_number:
      (quotation.bank_account_number_snapshot as string | null | undefined) ||
      (cs.hiring_bank_account_number as string | null | undefined),
    hiring_bank_swift_code:
      (quotation.bank_swift_code_snapshot as string | null | undefined) ||
      (cs.hiring_bank_swift_code as string | null | undefined),
    hiring_whatsapp_number: cs.hiring_whatsapp_number as string | null | undefined,
  })

  const extraKmItems = rawItems.map((it) => {
    const vehRel = (it.vehicle || {}) as Record<string, unknown>
    return {
      vehicle_name:
        (typeof it.vehicle_name_snapshot === 'string' && it.vehicle_name_snapshot) ||
        (typeof vehRel.vehicle_name === 'string' && vehRel.vehicle_name) ||
        null,
      description: typeof it.description === 'string' ? it.description : null,
      extra_km_rate: Number(it.extra_km_charge ?? 0),
    }
  })
  const autoExtraKmLine = buildHiringExtraKmNoteLine(extraKmItems, currency)

  const customSpecial = normalizeNewlines(typeof quotation.special_notes === 'string' ? quotation.special_notes : '')
  const rawTermsList = resolveHiringTermsList(
    customSpecial || (typeof cs.hiring_default_quotation_terms === 'string' ? cs.hiring_default_quotation_terms : null),
    hiringBank.whatsappNumber
  )

  const fullPaymentLines: string[] = []
  const whatsappLines: string[] = []
  const middleClauseLines: string[] = []

  for (const line of rawTermsList) {
    const lower = line.toLowerCase()
    if (lower.includes('full payment required')) {
      fullPaymentLines.push(line)
    } else if (lower.includes('whatsapp the payment slip')) {
      whatsappLines.push(line)
    } else {
      middleClauseLines.push(line)
    }
  }

  ensureSpace(70)
  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)

  // Special Note Header Row
  doc.setFillColor(248, 250, 252)
  doc.rect(left, currentY, width, 6.2, 'FD')
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.text('Special Note', left + 2.5, currentY + 4.3)
  currentY += 6.2

  // Compute middle body height
  const bodyStartY = currentY
  let cursorY = bodyStartY + 4

  if (autoExtraKmLine) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(8.2)
    doc.setTextColor(15, 23, 42)
    const kmWrapped = doc.splitTextToSize(autoExtraKmLine, width - 6) as string[]
    doc.text(kmWrapped, left + 3, cursorY)
    cursorY += kmWrapped.length * 4 + 1
  }

  for (const clause of middleClauseLines) {
    const isHighlight = clause.toLowerCase().includes(HIRING_YELLOW_HIGHLIGHT_TERM_PREFIX.slice(0, 28).toLowerCase()) ||
      (clause.toLowerCase().includes('excluding tax') && clause.toLowerCase().includes('highway'))

    doc.setFont(PDF_FONT_FAMILY, isHighlight ? 'bold' : 'normal')
    doc.setFontSize(7.8)
    const wrapped = doc.splitTextToSize(clause, width - 6) as string[]
    const blockH = wrapped.length * 3.7

    if (isHighlight) {
      doc.setFillColor(254, 240, 138) // Soft warm yellow highlight matching WD8119.pdf
      doc.rect(left + 2.2, cursorY - 2.9, Math.min(width - 4.4, doc.getTextWidth(wrapped[0]) + 3), blockH + 0.6, 'F')
    }

    doc.setTextColor(15, 23, 42)
    doc.text(wrapped, left + 3, cursorY)
    cursorY += blockH + 0.6
  }

  const bodyEndY = cursorY + 1.5
  doc.setDrawColor(15, 23, 42)
  doc.rect(left, bodyStartY, width, bodyEndY - bodyStartY)
  currentY = bodyEndY

  // Bordered Full Payment row
  if (fullPaymentLines.length > 0) {
    const fpText = fullPaymentLines.join(' ')
    const fpH = 6.2
    doc.rect(left, currentY, width, fpH)
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(8.2)
    doc.setTextColor(15, 23, 42)
    doc.text(fpText, left + 3, currentY + 4.2, { maxWidth: width - 6 })
    currentY += fpH
  }

  // Bordered WhatsApp Slip row
  if (whatsappLines.length > 0) {
    const waText = whatsappLines.join(' ')
    const waH = 6.2
    doc.rect(left, currentY, width, waH)
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(8.2)
    doc.setTextColor(15, 23, 42)
    doc.text(waText, left + 3, currentY + 4.2, { maxWidth: width - 6 })
    currentY += waH
  }

  currentY += 5

  // 6. Bottom-Left Bank Details Box + Right-Side Prepared By & Seal
  ensureSpace(34)
  const bankBoxW = 92
  const bankHeaderH = 6
  const bankBodyH = 22

  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.35)
  doc.setFillColor(248, 250, 252)
  doc.rect(left, currentY, bankBoxW, bankHeaderH, 'FD')
  doc.rect(left, currentY + bankHeaderH, bankBoxW, bankBodyH)

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(15, 23, 42)
  doc.text('Bank Details', left + 3, currentY + 4.2)

  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(8.3)
  doc.text(hiringBank.accountName, left + 3, currentY + bankHeaderH + 4.8)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.text(`Account # ${hiringBank.accountNumber}`, left + 3, currentY + bankHeaderH + 9.6)
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  const bankLine = hiringBank.branch ? `${hiringBank.bankName} - ${hiringBank.branch}` : hiringBank.bankName
  doc.text(bankLine, left + 3, currentY + bankHeaderH + 14.4)
  doc.text(`Swift Code : ${hiringBank.swiftCode}`, left + 3, currentY + bankHeaderH + 19.2)

  // Right-side Authorization / Seal block
  const authX = right - 72
  if (sealDataUrl) {
    try {
      const fmt = sealDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG'
      doc.addImage(sealDataUrl, fmt, authX - 2, currentY + 2, 22, 22)
    } catch {}
  }

  const sigRightX = right
  if (sigDataUrl) {
    try {
      const fmt = sigDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG'
      doc.addImage(sigDataUrl, fmt, sigRightX - 36, currentY + 2, 34, 12)
    } catch {}
  }
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(8)
  doc.setTextColor(15, 23, 42)
  doc.text(
    String(quotation.prepared_by_name_snapshot || preparedProfile.full_name || 'Authorized Officer'),
    sigRightX,
    currentY + 19,
    { align: 'right' }
  )
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(71, 85, 105)
  doc.text(
    String(quotation.prepared_by_designation_snapshot || preparedProfile.designation || COMPANY_CONFIG.name),
    sigRightX,
    currentY + 23.2,
    { align: 'right' }
  )

  return doc
}
