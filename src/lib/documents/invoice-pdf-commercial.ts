import { jsPDF, getLetterheadBase64, drawLetterheadOnPage, drawTextWithOrdinalSuperscript, drawAlignedKeyValueRow, drawPreparedBySection } from './pdf-engine'
import { COMPANY_CONFIG } from '../company-config'
import { calculateCommercialInvoiceFinancials, unwrapDeductionsRelation } from '../utils/relation-utils'
import { formatDateOrdinal, formatRentalPeriodOrdinal, normalizeNewlines } from '../utils/formatters'
import {
  PDF_COLORS,
  setPdfBrandGoldText,
  setPdfDarkText,
  setPdfDarkFill,
  setPdfBodyText,
  setPdfMutedText,
  setPdfLightMutedText,
  setPdfWhiteText,
} from './pdf-theme'
import {
  COMMERCIAL_PDF_FONT_SIZES as PDF_FONT_SIZES,
  COMMERCIAL_PDF_LINE_HEIGHTS as PDF_LINE_HEIGHTS,
  PDF_FONT_FAMILY,
} from './pdf-typography'

function hasMeaningfulValue(val: unknown): boolean {
  if (val === null || val === undefined) return false
  const str = String(val).trim()
  if (!str) return false
  const lower = str.toLowerCase()
  return !['n/a', 'na', '-', 'null', 'undefined', 'none'].includes(lower)
}

function formatNumberSafe(val: unknown, decimals: number = 2): string {
  const num = Number(val ?? 0)
  if (isNaN(num)) return '0.00'
  return num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

function formatDateSafe(val: unknown): string {
  return formatDateOrdinal(val)
}

// SAFE CONTENT BOUNDARIES WITHIN OFFICIAL LETTERHEAD
const CONTENT_TOP = 38
const CONTENT_BOTTOM = 245
const CONTENT_LEFT = 18
const CONTENT_RIGHT = 192
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function generateCommercialInvoicePDF(invoice: Record<string, any>, companySettings?: Record<string, any>) {
  const cur = invoice.currency || 'LKR'
  // A4 Portrait: 210 x 297 mm
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  })

  // Load canonical letterhead asset
  const base64Letterhead = await getLetterheadBase64(companySettings)

  // 1. Draw Official Letterhead Background FIRST on Page 1 (Layer 0)
  if (base64Letterhead) {
    drawLetterheadOnPage(doc, base64Letterhead)
  }

  // STEP 1: SPLIT HEADER (Left: INVOICE Title & Date | Right: INVOICE NO Label & Number)

  // LEFT SIDE: INVOICE Title & Date
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.docTitle)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  doc.text('COMMERCIAL INVOICE', CONTENT_LEFT, CONTENT_TOP)

  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.docRef)
  setPdfMutedText(doc)
  const formattedInvoiceDate = formatDateSafe(invoice.invoice_date)
  if (formattedInvoiceDate) {
    drawTextWithOrdinalSuperscript(doc, `Date: ${formattedInvoiceDate}`, CONTENT_LEFT, CONTENT_TOP + 6.2)
  }

  // RIGHT SIDE: INVOICE NO Label & Number
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.smallLabel)
  setPdfLightMutedText(doc)
  doc.text('INVOICE NO:', CONTENT_RIGHT, CONTENT_TOP, { align: 'right' })

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.docTitle)
  setPdfDarkText(doc)
  doc.text(invoice.invoice_number || 'TT-IN-10001', CONTENT_RIGHT, CONTENT_TOP + 6.2, { align: 'right' })

  // Divider Line below Header
  doc.setLineWidth(0.25)
  doc.setDrawColor(PDF_COLORS.border.rgb[0], PDF_COLORS.border.rgb[1], PDF_COLORS.border.rgb[2])
  doc.line(CONTENT_LEFT, CONTENT_TOP + 11.5, CONTENT_RIGHT, CONTENT_TOP + 11.5)

  let currentY = CONTENT_TOP + 17.0

  // STEP 2: 2-Column Details Block
  const customer = invoice.customer || invoice.lessee_snapshot || {}
  const customerSnap = invoice.customer_snapshot || {}
  const vehicleSnap = invoice.rental_vehicle_snapshot || {}
  const booking = invoice.booking || {}

  const custName = hasMeaningfulValue(customerSnap.full_name)
    ? customerSnap.full_name
    : (hasMeaningfulValue(customer.full_name) ? customer.full_name : 'Valued Customer')

  const custPhone = hasMeaningfulValue(customerSnap.mobile)
    ? customerSnap.mobile
    : (hasMeaningfulValue(customer.mobile) ? customer.mobile : null)

  const custEmail = hasMeaningfulValue(customerSnap.email)
    ? customerSnap.email
    : (hasMeaningfulValue(customer.email) ? customer.email : null)

  const custCompany = hasMeaningfulValue(customerSnap.company_name)
    ? customerSnap.company_name
    : (hasMeaningfulValue(customer.company_name) ? customer.company_name : null)

  const custAddress = hasMeaningfulValue(customerSnap.address)
    ? customerSnap.address
    : (hasMeaningfulValue(customer.address) ? customer.address : (hasMeaningfulValue(customer.address_line_1) ? customer.address_line_1 : null))

  const vehicleName = hasMeaningfulValue(vehicleSnap.vehicle_name)
    ? vehicleSnap.vehicle_name
    : (hasMeaningfulValue(invoice.vehicle_name) ? invoice.vehicle_name : null)

  const vehicleReg = hasMeaningfulValue(vehicleSnap.registration_number)
    ? vehicleSnap.registration_number
    : (hasMeaningfulValue(invoice.vehicle_registration) ? invoice.vehicle_registration : null)

  let vehicleStr = null
  if (vehicleName && vehicleReg) {
    if (vehicleName.toLowerCase().includes(vehicleReg.toLowerCase())) {
      vehicleStr = vehicleName
    } else {
      vehicleStr = `${vehicleReg} (${vehicleName})`
    }
  } else if (vehicleName) {
    vehicleStr = vehicleName
  } else if (vehicleReg) {
    vehicleStr = `Vehicle (${vehicleReg})`
  }

  const rentalStart = hasMeaningfulValue(vehicleSnap.rental_start_date)
    ? vehicleSnap.rental_start_date
    : (hasMeaningfulValue(invoice.rental_start_date) ? invoice.rental_start_date : null)

  const rentalEnd = hasMeaningfulValue(vehicleSnap.rental_end_date)
    ? vehicleSnap.rental_end_date
    : (hasMeaningfulValue(invoice.rental_end_date) ? invoice.rental_end_date : null)

  const rentalDays = hasMeaningfulValue(vehicleSnap.rental_days)
    ? vehicleSnap.rental_days
    : (hasMeaningfulValue(invoice.rental_days) ? invoice.rental_days : null)

  // LEFT COLUMN: INVOICE TO
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  doc.text('INVOICE TO:', CONTENT_LEFT, currentY)

  let leftY = currentY + 4.8
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.docRef)
  setPdfDarkText(doc)
  doc.text(custName, CONTENT_LEFT, leftY)
  leftY += 4.5

  if (custPhone) {
    leftY = drawAlignedKeyValueRow(doc, 'Phone', custPhone, CONTENT_LEFT, leftY, { labelWidth: 16, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 65 })
  }
  if (custEmail) {
    leftY = drawAlignedKeyValueRow(doc, 'Email', custEmail, CONTENT_LEFT, leftY, { labelWidth: 16, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 65 })
  }
  if (custCompany) {
    leftY = drawAlignedKeyValueRow(doc, 'Company', custCompany, CONTENT_LEFT, leftY, { labelWidth: 16, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 65 })
  }
  if (custAddress) {
    leftY = drawAlignedKeyValueRow(doc, 'Address', custAddress, CONTENT_LEFT, leftY, { labelWidth: 16, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 65 })
  }

  // RIGHT COLUMN: INVOICE METADATA & RENTAL
  const rightX = 108
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  doc.text('INVOICE METADATA & RENTAL:', rightX, currentY)

  let rightY = currentY + 4.8

  const formattedDueDate = formatDateSafe(invoice.due_date || invoice.invoice_date)
  if (formattedDueDate) {
    rightY = drawAlignedKeyValueRow(doc, 'Due Date', formattedDueDate, rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  }

  if (hasMeaningfulValue(invoice.payment_terms)) {
    rightY = drawAlignedKeyValueRow(doc, 'Terms', invoice.payment_terms, rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  }

  if (vehicleStr) {
    rightY = drawAlignedKeyValueRow(doc, 'Vehicle', vehicleStr, rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  }

  if (rentalStart && rentalEnd) {
    rightY = drawAlignedKeyValueRow(doc, 'Rental Period', formatRentalPeriodOrdinal(rentalStart, rentalEnd, rentalDays), rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  }

  if (hasMeaningfulValue(booking.booking_number)) {
    rightY = drawAlignedKeyValueRow(doc, 'Booking', `#${booking.booking_number}`, rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  } else if (hasMeaningfulValue(invoice.quotation_number) || hasMeaningfulValue(invoice.quotation_id)) {
    rightY = drawAlignedKeyValueRow(doc, 'Quotation', `#${invoice.quotation_number}`, rightX, rightY, { labelWidth: 23, fontSize: PDF_FONT_SIZES.smallLabel, maxWidth: 60 })
  }

  currentY = Math.max(leftY, rightY) + 5.0

  // STEP 3: Items Table (Solid Cell Borders & Clean Vertical Padding)
  const tableHeaderY = currentY
  const headerHeight = 7.2
  setPdfDarkFill(doc) // Black Header #17171A
  doc.rect(CONTENT_LEFT, tableHeaderY, CONTENT_WIDTH, headerHeight, 'F')

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.tableHeader)
  setPdfWhiteText(doc)
  doc.text('#', 22, tableHeaderY + 5.0, { align: 'center' })
  doc.text('Description', 28, tableHeaderY + 5.0)
  doc.text('Qty', 124, tableHeaderY + 5.0, { align: 'right' })
  doc.text('Unit Price', 156, tableHeaderY + 5.0, { align: 'right' })
  doc.text('Line Total', 189, tableHeaderY + 5.0, { align: 'right' })

  currentY = tableHeaderY + headerHeight

  const items = invoice.items || []
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.tableBody)
  setPdfBodyText(doc)

  function checkPageOverflow(neededHeight: number, isTableContext: boolean = false) {
    if (currentY + neededHeight > CONTENT_BOTTOM) {
      doc.addPage()
      if (base64Letterhead) {
        drawLetterheadOnPage(doc, base64Letterhead)
      }
      currentY = CONTENT_TOP

      if (isTableContext) {
        setPdfDarkFill(doc)
        doc.rect(CONTENT_LEFT, currentY, CONTENT_WIDTH, headerHeight, 'F')
        doc.setFont(PDF_FONT_FAMILY, 'bold')
        doc.setFontSize(PDF_FONT_SIZES.tableHeader)
        setPdfWhiteText(doc)
        doc.text('#', 22, currentY + 5.0, { align: 'center' })
        doc.text('Description (Cont.)', 28, currentY + 5.0)
        doc.text('Qty', 124, currentY + 5.0, { align: 'right' })
        doc.text('Unit Price', 156, currentY + 5.0, { align: 'right' })
        doc.text('Line Total', 189, currentY + 5.0, { align: 'right' })
        currentY += headerHeight
        doc.setFont(PDF_FONT_FAMILY, 'normal')
        doc.setFontSize(PDF_FONT_SIZES.tableBody)
        setPdfBodyText(doc)
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items.forEach((it: any, idx: number) => {
    const rawDesc = String(it.description || 'Service Line Item')
    const descLines = doc.splitTextToSize(rawDesc, 78)
    const rowHeight = Math.max(6.8, descLines.length * 3.6 + 2.2)

    checkPageOverflow(rowHeight, true)

    if (idx % 2 === 1) {
      doc.setFillColor(PDF_COLORS.alternateRow.rgb[0], PDF_COLORS.alternateRow.rgb[1], PDF_COLORS.alternateRow.rgb[2])
      doc.rect(CONTENT_LEFT, currentY, CONTENT_WIDTH, rowHeight, 'F')
    }

    doc.text(String(idx + 1), 22, currentY + 4.5, { align: 'center' })
    doc.text(descLines, 28, currentY + 4.5)
    doc.text(String(it.quantity || 1), 124, currentY + 4.5, { align: 'right' })
    doc.text(`${cur} ${formatNumberSafe(it.unit_price)}`, 156, currentY + 4.5, { align: 'right' })
    doc.text(`${cur} ${formatNumberSafe(it.line_total || (Number(it.quantity || 1) * Number(it.unit_price || 0)))}`, 189, currentY + 4.5, { align: 'right' })

    currentY += rowHeight

    doc.setLineWidth(0.15)
    doc.setDrawColor(PDF_COLORS.border.rgb[0], PDF_COLORS.border.rgb[1], PDF_COLORS.border.rgb[2])
    doc.line(CONTENT_LEFT, currentY, CONTENT_RIGHT, currentY)
  })

  // STEP 4: TOTALS SUMMARY CARD (Right-Aligned, Left side kept clear)
  currentY += 4.5
  checkPageOverflow(45, false)

  let sumY = currentY
  const sumLabelX = 108

  const financials = calculateCommercialInvoiceFinancials({
    subtotal: Number(invoice.subtotal),
    discount_amount: Number(invoice.discount_amount),
    total_deductions: Number(invoice.total_deductions),
    additional_charges: Number(invoice.additional_charges),
    tax_rate: Number(invoice.tax_rate),
    refundable_deposit: Number(invoice.refundable_deposit),
    amount_paid: Number(invoice.amount_paid),
  })

  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.body)
  setPdfBodyText(doc)

  const finRowHeight = 4.2

  // Subtotal (Always rendered)
  doc.text('Subtotal', sumLabelX, sumY)
  doc.text(`${cur} ${formatNumberSafe(financials.subtotal)}`, 189, sumY, { align: 'right' })
  sumY += finRowHeight

  // Discount (Render ONLY if > 0)
  if (financials.discountAmount > 0 || hasMeaningfulValue(invoice.discount_description)) {
    const discLabel = hasMeaningfulValue(invoice.discount_description) ? `Discount (${invoice.discount_description})` : 'Discount'
    const discLabelClean = discLabel.length > 30 ? `${discLabel.slice(0, 29)}...` : discLabel
    doc.text(discLabelClean, sumLabelX, sumY)
    doc.text(`- ${cur} ${formatNumberSafe(financials.discountAmount)}`, 189, sumY, { align: 'right' })
    sumY += finRowHeight
  }

  // Deductions (Render ONLY if > 0)
  const deductionList = unwrapDeductionsRelation(
    invoice.deductions || invoice.deduction_items,
    Number(invoice.total_deductions),
    invoice.deduction_description
  )

  if (deductionList.length > 1) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.text('Deductions:', sumLabelX, sumY)
    sumY += 4.0
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    for (const d of deductionList) {
      const label = d.description.length > 24 ? `${d.description.slice(0, 23)}...` : d.description
      doc.text(`  ${label}`, sumLabelX, sumY)
      doc.text(`- ${cur} ${formatNumberSafe(d.amount)}`, 189, sumY, { align: 'right' })
      sumY += 4.0
    }
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.text('Total Deductions', sumLabelX, sumY)
    doc.text(`- ${cur} ${formatNumberSafe(financials.deductions)}`, 189, sumY, { align: 'right' })
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    sumY += finRowHeight
  } else if (financials.deductions > 0) {
    const dedLabel = hasMeaningfulValue(invoice.deduction_description) ? `Deductions (${invoice.deduction_description})` : 'Deductions'
    const dedLabelClean = dedLabel.length > 30 ? `${dedLabel.slice(0, 29)}...` : dedLabel
    doc.text(dedLabelClean, sumLabelX, sumY)
    doc.text(`- ${cur} ${formatNumberSafe(financials.deductions)}`, 189, sumY, { align: 'right' })
    sumY += finRowHeight
  }

  // Additional Charges (Render ONLY if > 0)
  if (financials.additionalCharges > 0) {
    const addLabel = hasMeaningfulValue(invoice.additional_charge_description) ? `Add. Charges (${invoice.additional_charge_description})` : 'Additional Charges'
    const addLabelClean = addLabel.length > 30 ? `${addLabel.slice(0, 29)}...` : addLabel
    doc.text(addLabelClean, sumLabelX, sumY)
    doc.text(`+ ${cur} ${formatNumberSafe(financials.additionalCharges)}`, 189, sumY, { align: 'right' })
    sumY += finRowHeight
  }

  // Tax (Render ONLY if > 0)
  if (financials.taxAmount > 0) {
    doc.text(`Tax (${financials.taxRate}%)`, sumLabelX, sumY)
    doc.text(`${cur} ${formatNumberSafe(financials.taxAmount)}`, 189, sumY, { align: 'right' })
    sumY += finRowHeight
  }

  // Refundable Deposit (Render ONLY if > 0)
  if (financials.refundableDeposit > 0) {
    doc.text('Refundable Deposit (Separate)', sumLabelX, sumY)
    doc.text(`${cur} ${formatNumberSafe(financials.refundableDeposit)}`, 189, sumY, { align: 'right' })
    sumY += finRowHeight
  }

  // Net Amount (Always rendered)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.body)
  setPdfDarkText(doc)
  doc.text('Net Amount', sumLabelX, sumY)
  doc.text(`${cur} ${formatNumberSafe(financials.netAmount)}`, 189, sumY, { align: 'right' })
  sumY += finRowHeight

  // Amount Paid
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.body)
  setPdfBodyText(doc)
  doc.text('Amount Paid', sumLabelX, sumY)
  doc.text(`- ${cur} ${formatNumberSafe(financials.amountPaid)}`, 189, sumY, { align: 'right' })
  sumY += 4.8

  // BALANCE DUE HIGHLIGHT BAR
  const barWidth = 192 - 105
  const barHeight = 8.2
  setPdfDarkFill(doc) // Black Bar #17171A
  doc.rect(105, sumY - 3.2, barWidth, barHeight, 'F')
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  doc.text('BALANCE DUE', 108, sumY + 2.3)
  doc.text(`${cur} ${formatNumberSafe(financials.balanceDue)}`, 189, sumY + 2.3, { align: 'right' })
  sumY += barHeight

  currentY = sumY

  // STEP 5: FULL-WIDTH HORIZONTAL DIVIDER LINE DIRECTLY UNDERNEATH TOTALS CARD
  currentY += 3.5
  doc.setLineWidth(0.2)
  doc.setDrawColor(PDF_COLORS.border.rgb[0], PDF_COLORS.border.rgb[1], PDF_COLORS.border.rgb[2])
  doc.line(CONTENT_LEFT, currentY, CONTENT_RIGHT, currentY)

  currentY += 4.5

  // STEP 6: SECTION 1 (BELOW DIVIDER): PAYMENT & BANK DETAILS
  let bankY = currentY
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  doc.text('PAYMENT & BANK DETAILS:', CONTENT_LEFT, bankY)
  bankY += 4.4

  doc.setFontSize(PDF_FONT_SIZES.body)
  const bankLabels = [
    { label: 'Account Name', val: COMPANY_CONFIG.bank.accountName, boldVal: false },
    { label: 'Bank', val: COMPANY_CONFIG.bank.bankName, boldVal: false },
    { label: 'Account No', val: COMPANY_CONFIG.bank.accountNumber, boldVal: true },
    { label: 'Swift Code', val: COMPANY_CONFIG.bank.swiftCode, boldVal: false },
  ]

  for (const b of bankLabels) {
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    setPdfBodyText(doc)
    doc.text(b.label, CONTENT_LEFT, bankY)
    doc.text(':', CONTENT_LEFT + 25, bankY)

    if (b.boldVal) {
      doc.setFont(PDF_FONT_FAMILY, 'bold')
      setPdfDarkText(doc)
    } else {
      doc.setFont(PDF_FONT_FAMILY, 'normal')
      setPdfBodyText(doc)
    }
    doc.text(b.val, CONTENT_LEFT + 28, bankY)
    bankY += 4.0
  }

  currentY = bankY + 3.5

  // STEP 7: SECTION 2: SPECIAL NOTES
  const rawSpecialNotes =
    invoice.special_notes ||
    invoice.notes ||
    companySettings?.default_special_notes ||
    COMPANY_CONFIG.defaultInvoiceSpecialNotes
  const specialNotesText = normalizeNewlines(String(rawSpecialNotes || ''))

  if (hasMeaningfulValue(specialNotesText)) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    setPdfBrandGoldText(doc) // Brand Gold #997711
    doc.text('SPECIAL NOTES:', CONTENT_LEFT, currentY)
    currentY += 4.4

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.body)
    setPdfMutedText(doc)
    const specialLines = doc.splitTextToSize(specialNotesText, CONTENT_WIDTH)
    doc.text(specialLines, CONTENT_LEFT, currentY)
    currentY += specialLines.length * PDF_LINE_HEIGHTS.compact + 3.5
  }

  // STEP 8: SECTION 3: IMPORTANT TERMS & CONDITIONS
  const invTerms = String(invoice.terms_and_conditions || invoice.important_message || '')
  const csTerms = String(companySettings?.default_invoice_terms || '')

  let rawTerms = ''
  if (invTerms.trim() && !invTerms.includes('Payment due upon receipt')) {
    rawTerms = invTerms
  } else if (csTerms.trim() && !csTerms.includes('Payment due upon receipt')) {
    rawTerms = csTerms
  } else {
    rawTerms = COMPANY_CONFIG.defaultInvoiceImportantTerms
  }
  const termsText = normalizeNewlines(rawTerms)

  if (hasMeaningfulValue(termsText)) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    setPdfBrandGoldText(doc) // Brand Gold #997711
    doc.text('IMPORTANT TERMS & CONDITIONS:', CONTENT_LEFT, currentY)
    currentY += 4.4

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.body)
    setPdfMutedText(doc)
    const termsLines = doc.splitTextToSize(termsText, CONTENT_WIDTH)
    doc.text(termsLines, CONTENT_LEFT, currentY)
    currentY += termsLines.length * PDF_LINE_HEIGHTS.compact + 3.8
  }

  // STEP 9: SECTION 4: PREPARED BY (Bottom Left)
  const staffName = invoice.prepared_by_name_snapshot || invoice.prepared_by_profile?.full_name || 'Rashanthi Gunasekara'
  const staffDesignation = invoice.prepared_by_designation_snapshot || 'Director'
  const signatureUrl = invoice.prepared_by_profile?.signature_url || companySettings?.signature_url

  drawPreparedBySection(
    doc,
    'PREPARED BY:',
    staffName,
    staffDesignation,
    COMPANY_CONFIG.name,
    CONTENT_LEFT,
    currentY,
    signatureUrl
  )

  // STEP 10: Footer
  // Do NOT render footer text, icons, contacts, or slogans in code.
  // The pre-printed letterhead background handles all footer elements.

  return doc
}
