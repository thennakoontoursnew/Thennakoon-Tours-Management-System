import { jsPDF, drawTextWithOrdinalSuperscript, drawAlignedKeyValueRow, LEGAL_MARGINS } from './pdf-engine'
import { USER_AGREEMENT_COMPANY_REG_NO } from '@/lib/agreements/templates/user-agreement-v1'
import { formatDateOrdinal } from '@/lib/utils/formatters'
import { setPdfBrandGoldText } from './pdf-theme'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import { parseRichContentToPdfBlocks } from '@/lib/agreements/rich-text-utils'
import { buildMileageTemplateVariables } from '@/lib/agreements/template-renderer'
import { drawRichPdfBlocks } from './pdf-rich-text'

function formatDateSafe(val: unknown): string {
  if (!val) return 'N/A'
  return formatDateOrdinal(val) || 'N/A'
}

function formatNumberSafe(val: unknown, decimals: number = 2): string {
  const num = Number(val ?? 0)
  if (isNaN(num)) return '0.00'
  return num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
export async function generateAgreementPDF(agreement: any, companySettings?: any) {
  console.log('AgreementDocument mounted (Clean White US Legal Paper — NO APPLICATION UI — NO LETTERHEAD)')

  // US LEGAL Paper: 215.9 x 355.6 mm (8.5 x 14 in)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [215.9, 355.6],
  })

  let currentY = LEGAL_MARGINS.top

  // STEP 1: Agreement Header & Company Information Box
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  setPdfBrandGoldText(doc) // Brand Gold #997711
  const headerTitle =
    agreement?.is_sample_preview && agreement?.vehicle_owner_id
      ? 'VEHICLE OWNER RENTAL AGREEMENT'
      : 'VEHICLE RENTAL AGREEMENT'
  doc.text(headerTitle, LEGAL_MARGINS.left, currentY)

  if (agreement?.is_sample_preview) {
    doc.setFillColor(254, 243, 199)
    doc.setDrawColor(217, 119, 6)
    doc.roundedRect(LEGAL_MARGINS.right - 34, currentY - 9, 34, 5, 1.2, 1.2, 'FD')
    doc.setFontSize(6.5)
    doc.setTextColor(146, 64, 14)
    doc.text('SAMPLE PREVIEW', LEGAL_MARGINS.right - 17, currentY - 5.7, { align: 'center' })
  }

  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(15, 23, 42)
  doc.text(`Agreement No: #${agreement.agreement_number}`, LEGAL_MARGINS.right, currentY, { align: 'right' })

  currentY += 5.5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(71, 85, 105)
  drawTextWithOrdinalSuperscript(doc, `Date: ${formatDateSafe(agreement.agreement_date || agreement.created_at)}`, LEGAL_MARGINS.left, currentY)

  currentY += 7.0

  // STEP 2: Customer Details Section
  const customer = agreement.lessee_snapshot || agreement.customer || {}
  const booking = agreement.booking || {}
  const vehicleObj = agreement.vehicle_snapshot || {}
  const rentalObj = agreement.rental_snapshot || {}

  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(LEGAL_MARGINS.left, currentY, LEGAL_MARGINS.width, 36, 2, 2, 'FD')

  const leftX = LEGAL_MARGINS.left + 4
  const rightX = LEGAL_MARGINS.left + 95

  let leftY = currentY + 5
  let rightY = currentY + 5

  leftY = drawAlignedKeyValueRow(doc, 'HIRER', customer.full_name || 'N/A', leftX, leftY, { labelWidth: 26, isBoldLabel: true, maxWidth: 60 })
  leftY = drawAlignedKeyValueRow(doc, 'Phone', customer.mobile || customer.phone || 'N/A', leftX, leftY, { labelWidth: 26, maxWidth: 60 })
  const startStr = formatDateSafe(agreement.rental_start_at || booking.rental_start_at)
  const endStr = formatDateSafe(agreement.rental_end_at || booking.rental_end_at)
  leftY = drawAlignedKeyValueRow(doc, 'Rental Period', `${startStr} to ${endStr}`, leftX, leftY, { labelWidth: 26, maxWidth: 60 })

  const vReg = vehicleObj.registration_number || ''
  const vMakeModel = [vehicleObj.make, vehicleObj.model].filter(Boolean).join(' ')
  const vDisplay = vReg && vMakeModel ? `${vReg} (${vMakeModel})` : (vReg || vMakeModel || 'N/A')
  leftY = drawAlignedKeyValueRow(doc, 'Vehicle', vDisplay, leftX, leftY, { labelWidth: 26, maxWidth: 60 })
  leftY = drawAlignedKeyValueRow(doc, 'Daily Rate', `LKR ${formatNumberSafe(rentalObj.daily_rate)} | Total: LKR ${formatNumberSafe(rentalObj.total_amount)}`, leftX, leftY, { labelWidth: 26, maxWidth: 60 })

  rightY = drawAlignedKeyValueRow(doc, 'NIC / Passport', customer.identifier_no || customer.nic || customer.passport_number || 'N/A', rightX, rightY, { labelWidth: 26, maxWidth: 60 })
  rightY = drawAlignedKeyValueRow(doc, 'Address', customer.address || customer.address_line_1 || 'Sri Lanka', rightX, rightY, { labelWidth: 26, maxWidth: 60 })
  rightY = drawAlignedKeyValueRow(doc, 'Deposit', `LKR ${formatNumberSafe(rentalObj.refundable_deposit)}`, rightX, rightY, { labelWidth: 26, maxWidth: 60 })

  currentY += 42

  // STEP 3: Legal Terms & Conditions Clauses (Structured Rich Snapshot or Default Fallback)
  const snapshotSections: AgreementSection[] =
    Array.isArray(agreement.rendered_sections_snapshot) && agreement.rendered_sections_snapshot.length > 0
      ? [...agreement.rendered_sections_snapshot].sort(
          (a: AgreementSection, b: AgreementSection) => (a.order || 0) - (b.order || 0)
        )
      : typeof agreement.rendered_content_snapshot === 'string' && agreement.rendered_content_snapshot.trim()
      ? String(agreement.rendered_content_snapshot)
          .split(/\n(?=###\s+)/)
          .map((chunk: string, idx: number): AgreementSection | null => {
            const trimmed = chunk.trim()
            if (!trimmed) return null
            if (trimmed.startsWith('### ')) {
              const nl = trimmed.indexOf('\n')
              return {
                id: `snap_${idx}`,
                order: idx + 1,
                title: nl !== -1 ? trimmed.slice(4, nl).trim() : trimmed.slice(4).trim(),
                body: nl !== -1 ? trimmed.slice(nl + 1).trim() : '',
              }
            }
            return { id: `snap_${idx}`, order: idx + 1, title: '', body: trimmed }
          })
          .filter((s: AgreementSection | null): s is AgreementSection => s !== null)
      : []

  if (snapshotSections.length > 0) {
    const pageBottomY = 330
    const topMarginOnNewPage = 20
    const mileageVars = buildMileageTemplateVariables({
      agreement,
      vehicle: agreement.vehicle || agreement.vehicle_snapshot,
      isOwner: Boolean(agreement.vehicle_owner_id),
    })

    for (const sec of snapshotSections) {
      if (currentY > pageBottomY - 12) {
        doc.addPage()
        currentY = topMarginOnNewPage
      }

      if (sec.title) {
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9.5)
        doc.setTextColor(15, 23, 42)
        doc.text(sec.title.toUpperCase(), LEGAL_MARGINS.left, currentY)
        doc.setDrawColor(203, 213, 225)
        doc.setLineWidth(0.25)
        doc.line(LEGAL_MARGINS.left, currentY + 1.5, LEGAL_MARGINS.right, currentY + 1.5)
        currentY += 5.5
      }

      const resolvedSecBody = String(sec.body || '')
        .replace(/{{\s*monthly_km_quota\s*}}/gi, mileageVars.monthly_km_quota)
        .replace(/{{\s*allowed_km_per_day\s*}}/gi, mileageVars.allowed_km_per_day)
        .replace(/{{\s*(extra_km_charge|excess_km_rate)\s*}}/gi, mileageVars.extra_km_charge)

      const blocks = parseRichContentToPdfBlocks(resolvedSecBody)
      if (blocks.length > 0) {
        currentY = drawRichPdfBlocks(doc, blocks, {
          x: LEGAL_MARGINS.left,
          startY: currentY,
          maxWidth: LEGAL_MARGINS.width,
          lineHeight: 4.4,
          blockSpacing: 2.2,
          listItemSpacing: 1.4,
          fontSize: 8.5,
          textColor: [51, 65, 85],
          pageBottomY,
          topMarginOnNewPage,
        })
      }
      currentY += 3
    }

    if (currentY > pageBottomY - 28) {
      doc.addPage()
      currentY = topMarginOnNewPage
    }
  } else {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(15, 23, 42)
    doc.text('TERMS AND CONDITIONS', LEGAL_MARGINS.left, currentY)
    currentY += 5

    const terms = [
      '1. The Hirer agrees to return the vehicle in the same condition as received, ordinary wear and tear excepted.',
      '2. The Hirer shall be fully responsible for any loss, damage, or legal liabilities arising from reckless driving or breach of Sri Lankan traffic laws.',
      '3. The vehicle shall not be sub-rented, driven by unauthorized third parties, or used for illegal activities.',
      '4. The refundable deposit will be returned upon vehicle inspection and clearance of any outstanding tolls, fines, or fuel shortages.',
      '5. In case of mechanical breakdown, the Owner must be immediately notified before undertaking any third-party repairs.',
    ]

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(51, 65, 85)

    for (const clause of terms) {
      const splitClause = doc.splitTextToSize(clause, LEGAL_MARGINS.width)
      doc.text(splitClause, LEGAL_MARGINS.left, currentY)
      currentY += splitClause.length * 4 + 2
    }
  }

  currentY += 10

  // STEP 4: Signatures Block
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(15, 23, 42)

  doc.text('HIRER SIGNATURE', LEGAL_MARGINS.left + 10, currentY)
  doc.text('AUTHORIZED SIGNATURE', LEGAL_MARGINS.right - 55, currentY)

  const signatureUrl = agreement.prepared_by_profile?.signature_url || companySettings?.signature_url
  if (signatureUrl && typeof signatureUrl === 'string') {
    try {
      const isJpg = signatureUrl.includes('image/jpeg') || signatureUrl.includes('image/jpg')
      doc.addImage(signatureUrl, isJpg ? 'JPEG' : 'PNG', LEGAL_MARGINS.right - 55, currentY + 2, 32, 12)
    } catch (e) {
      console.warn('[Agreement PDF] Could not embed signature:', e)
    }
  }

  currentY += 15
  doc.setLineWidth(0.3)
  doc.setDrawColor(148, 163, 184)
  doc.line(LEGAL_MARGINS.left + 5, currentY, LEGAL_MARGINS.left + 65, currentY)
  doc.line(LEGAL_MARGINS.right - 55, currentY, LEGAL_MARGINS.right - 5, currentY)

  currentY += 4
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text(`Date: ____________________`, LEGAL_MARGINS.left + 5, currentY)
  doc.text(`Date: ____________________`, LEGAL_MARGINS.right - 55, currentY)

  return doc
}
