import {
  jsPDF,
  autoTable,
  loadPdfImageAsset,
  type LoadedPdfImage,
} from './pdf-engine'
import { USER_AGREEMENT_COMPANY_REG_NO } from '@/lib/agreements/templates/user-agreement-v1'
import type { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  buildMileageTemplateVariables,
  replaceResidualMileageTagsInText,
  replaceSigningLocationInText,
} from '@/lib/agreements/template-renderer'
import {
  buildUserScheduleTemplateVariables,
  extractScheduleTableRows,
  formatScheduleRowDisplayValue,
  isScheduleSectionTitle,
  isPermittedDriversSection,
  extractPermittedDriversContent,
  resolveAgreementPermittedDrivers,
  resolveUserAgreementExecutionBlock,
  resolveOwnerAgreementExecutionBlock,
  type WitnessExecutionInfo,
} from '@/lib/agreements/schedule-utils'
import {
  DEFAULT_PDF_LINE_HEIGHT,
  drawRichPdfBlocks,
  measureFirstRichPdfBlockHeight,
} from './pdf-rich-text'
import { PDF_FONT_FAMILY, PDF_FONT_SIZES } from './pdf-typography'

const AGREEMENT_BODY_TYPOGRAPHY = {
  lineHeight: DEFAULT_PDF_LINE_HEIGHT,
  blockSpacing: 2.8,
  listItemSpacing: 2.6,
  subListItemSpacing: 1.9,
  fontSize: PDF_FONT_SIZES.body,
  fontFamily: PDF_FONT_FAMILY,
} as const

const SECTION_SPACING_BEFORE = 8.0
const SECTION_HEADING_LINE_HEIGHT = 5.0
const SCHEDULE_LABEL_COL_WIDTH = 64
const SCHEDULE_HEAD_FONT_SIZE = PDF_FONT_SIZES.tableHeader
const SCHEDULE_FONT_SIZE = PDF_FONT_SIZES.tableBody
const SCHEDULE_HEAD_PADDING = { top: 1.4, right: 3, bottom: 1.4, left: 3 } as const
const SCHEDULE_BODY_PADDING = { top: 1.25, right: 3, bottom: 1.25, left: 3 } as const

function stripCheckboxGlyphs(text: string): string {
  return text
    .replace(/[☑☐✓□]/g, '')
    .replace(/\[[xX ]?\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function estimateScheduleTableHeight(
  doc: jsPDF,
  rows: Array<[string, string]>,
  contentWidth: number
): number {
  if (rows.length === 0) return 0
  const ptToMm = 25.4 / 72
  const lineFactor = doc.getLineHeightFactor() || 1.15
  const headLineH = SCHEDULE_HEAD_FONT_SIZE * lineFactor * ptToMm
  const headHeight = headLineH + SCHEDULE_HEAD_PADDING.top + SCHEDULE_HEAD_PADDING.bottom + 0.6
  const bodyLineH = SCHEDULE_FONT_SIZE * lineFactor * ptToMm
  const labelAvailW = Math.max(
    20,
    SCHEDULE_LABEL_COL_WIDTH - SCHEDULE_BODY_PADDING.left - SCHEDULE_BODY_PADDING.right
  )
  const valAvailW = Math.max(
    20,
    contentWidth - SCHEDULE_LABEL_COL_WIDTH - SCHEDULE_BODY_PADDING.left - SCHEDULE_BODY_PADDING.right
  )

  doc.setFontSize(SCHEDULE_FONT_SIZE)
  let bodyHeight = 0
  for (const [label, value] of rows) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    const labelLines = Math.max(1, (doc.splitTextToSize(label || '', labelAvailW) as string[]).length)
    doc.setFont(PDF_FONT_FAMILY, 'normal')
    const valLines = Math.max(1, (doc.splitTextToSize(value || '', valAvailW) as string[]).length)
    const rowLines = Math.max(labelLines, valLines)
    bodyHeight += rowLines * bodyLineH + SCHEDULE_BODY_PADDING.top + SCHEDULE_BODY_PADDING.bottom + 0.35
  }
  return headHeight + bodyHeight
}

/**
 * Normalizes non-WinAnsi symbols (like checkboxes & horizontal ellipsis)
 * so jsPDF's built-in Helvetica Type1 font renders clean ASCII characters.
 */
function sanitizePdfScheduleCell(text: string): string {
  return text
    .replace(/☑/g, '[X]')
    .replace(/☐/g, '[ ]')
    .replace(/…/g, '...')
    .replace(/—/g, '-')
}

function embedScaledImageAboveLine(
  doc: jsPDF,
  img: LoadedPdfImage,
  x: number,
  lineY: number,
  maxW: number,
  maxH: number,
  offsetBelow = 1.2
): number {
  const ratio = Math.min(maxW / img.width, maxH / img.height)
  const drawW = img.width * ratio
  const drawH = img.height * ratio
  doc.addImage(img.dataUrl, img.format, x, lineY - drawH - offsetBelow, drawW, drawH)
  return drawW
}

function measureMetaRowsPdfHeight(
  doc: jsPDF,
  rows: Array<[string, string]>,
  maxValueWidth: number
): number {
  doc.setFontSize(PDF_FONT_SIZES.smallLabel)
  let total = 0
  for (const [label, rawValue] of rows) {
    doc.setFont(PDF_FONT_FAMILY, label === 'Name' ? 'bold' : 'normal')
    const wrapped = doc.splitTextToSize(sanitizePdfScheduleCell(String(rawValue || '')), maxValueWidth) as string[]
    total += Math.max(4.6, wrapped.length * 4.4)
  }
  return total
}

function drawMetaRowsPdf(
  doc: jsPDF,
  rows: Array<[string, string]>,
  marginLeft: number,
  startY: number,
  contentWidth: number
): number {
  let metaY = startY
  const labelX = marginLeft
  const colonX = marginLeft + 24
  const valueX = marginLeft + 27.5
  const maxValueWidth = contentWidth - 28

  doc.setFontSize(PDF_FONT_SIZES.smallLabel)
  for (const [label, rawValue] of rows) {
    const safeVal = sanitizePdfScheduleCell(String(rawValue || ''))
    doc.setFont(PDF_FONT_FAMILY, label === 'Name' ? 'bold' : 'normal')
    const wrappedLines = doc.splitTextToSize(safeVal, maxValueWidth) as string[]
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setTextColor(30, 41, 59)
    doc.text(label, labelX, metaY)
    doc.text(':', colonX, metaY)
    doc.setFont(PDF_FONT_FAMILY, label === 'Name' ? 'bold' : 'normal')
    doc.setTextColor(15, 23, 42)
    doc.text(wrappedLines, valueX, metaY)
    metaY += Math.max(4.6, wrappedLines.length * 4.4)
  }
  return metaY
}

const WITNESS_COL_TEXT_WIDTH = 57

function estimateWitnessColumnHeightPdf(
  doc: jsPDF,
  w: WitnessExecutionInfo,
  hasSig: boolean
): number {
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.smallLabel)

  const fieldValues = [w?.name, w?.idNo, w?.address, w?.mobile]
  let fieldsHeight = 0
  for (const val of fieldValues) {
    if (val) {
      const wrapped = doc.splitTextToSize(
        sanitizePdfScheduleCell(String(val)),
        WITNESS_COL_TEXT_WIDTH
      ) as string[]
      fieldsHeight += Math.max(8.5, wrapped.length * 4.5 + 3.5)
    } else {
      fieldsHeight += 8.5
    }
  }

  return 7.5 + (hasSig ? 11 : 10) + fieldsHeight
}

function drawUniformDottedLine(
  doc: jsPDF,
  lineStartX: number,
  lineY: number,
  lineEndX: number
): void {
  doc.setDrawColor(100, 116, 139)
  doc.setLineWidth(0.28)
  doc.setLineDashPattern([0.8, 0.8], 0)
  doc.line(lineStartX, lineY, lineEndX, lineY)
  doc.setLineDashPattern([], 0)
}

function drawWitnessColumnsPdf(
  doc: jsPDF,
  params: {
    witnessStartY: number
    marginLeft: number
    rightX: number
    leftColX: number
    rightColX: number
    witness1: WitnessExecutionInfo
    witness2: WitnessExecutionInfo
    witness1SigImg: LoadedPdfImage | null
    witness2SigImg: LoadedPdfImage | null
  }
): number {
  const {
    witnessStartY,
    marginLeft,
    rightX,
    leftColX,
    rightColX,
    witness1,
    witness2,
    witness1SigImg,
    witness2SigImg,
  } = params

  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.25)
  doc.line(marginLeft, witnessStartY - 3, rightX, witnessStartY - 3)

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.body)
  doc.setTextColor(15, 23, 42)
  doc.text('In the Presence of:', marginLeft, witnessStartY + 1.5)
  const witnessColsTopY = witnessStartY + 8

  const witnessEntries: Array<[string, WitnessExecutionInfo, LoadedPdfImage | null, number]> = [
    ['Witness 1', witness1, witness1SigImg, leftColX],
    ['Witness 2', witness2, witness2SigImg, rightColX],
  ]

  let maxWitnessBottomY = witnessColsTopY

  for (const [wTitle, wData, wSigImg, colX] of witnessEntries) {
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.tableHeader)
    doc.setTextColor(15, 23, 42)
    doc.text(wTitle, colX, witnessColsTopY)

    let wRowY = witnessColsTopY + 7.5
    const wColonX = colX + 19.5
    const lineStartX = colX + 22.5
    const lineEndX = colX + 79

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    doc.setTextColor(30, 41, 59)
    doc.text('Signature', colX, wRowY)
    doc.text(':', wColonX, wRowY)
    if (wSigImg) {
      embedScaledImageAboveLine(doc, wSigImg, lineStartX, wRowY + 0.8, 38, 10, 0.3)
      drawUniformDottedLine(doc, lineStartX, wRowY + 0.8, lineEndX)
      wRowY += 11
    } else {
      drawUniformDottedLine(doc, lineStartX, wRowY + 0.5, lineEndX)
      wRowY += 10
    }

    const textFields: Array<[string, string]> = [
      ['Name', wData?.name || ''],
      ['ID No.', wData?.idNo || ''],
      ['Address', wData?.address || ''],
      ['Mobile No', wData?.mobile || ''],
    ]

    for (const [fLabel, fVal] of textFields) {
      doc.setFont(PDF_FONT_FAMILY, 'bold')
      doc.setFontSize(PDF_FONT_SIZES.smallLabel)
      doc.setTextColor(30, 41, 59)
      doc.text(fLabel, colX, wRowY)
      doc.text(':', wColonX, wRowY)

      if (fVal) {
        doc.setFont(PDF_FONT_FAMILY, 'normal')
        doc.setTextColor(15, 23, 42)
        const wrapped = doc.splitTextToSize(sanitizePdfScheduleCell(fVal), WITNESS_COL_TEXT_WIDTH) as string[]
        doc.text(wrapped, lineStartX, wRowY)
        wRowY += Math.max(8.5, wrapped.length * 4.5 + 3.5)
      } else {
        drawUniformDottedLine(doc, lineStartX, wRowY + 0.5, lineEndX)
        wRowY += 8.5
      }
    }

    if (wRowY > maxWitnessBottomY) {
      maxWitnessBottomY = wRowY
    }
  }

  return maxWitnessBottomY
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function generateAgreementPDF(agreement: any, companySettings?: any) {
  // Sri Lankan Legal Paper: format 'legal' (215.9 x 355.6 mm / 8.5 x 14 in)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'legal',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginLeft = 18
  const marginRight = 18
  const rightX = pageWidth - marginRight
  const contentWidth = pageWidth - marginLeft - marginRight
  const topMarginOnNewPage = 20
  const bottomMargin = 22
  const pageBottomY = pageHeight - bottomMargin

  const isOwner = Boolean(
    agreement?.vehicle_owner_id || agreement?.isOwner || agreement?.settlement_rule
  )
  const lesseeSnap = agreement?.lessee_snapshot || agreement?.customer || {}
  const userExecution = !isOwner
    ? resolveUserAgreementExecutionBlock(agreement, companySettings)
    : null
  const ownerExecution = isOwner
    ? resolveOwnerAgreementExecutionBlock(agreement, companySettings)
    : null

  const activeWitnessSource = userExecution ?? ownerExecution

  const officerSigUrl = !isOwner && userExecution
    ? userExecution.includeLessorSignature
      ? userExecution.lessorSignatureUrl
      : null
    : ownerExecution && ownerExecution.signatureMode !== 'manual'
      ? ownerExecution.companyRepSignatureUrl
      : null
  const sealUrl = companySettings?.company_seal_url || null
  const recipientSigUrl = isOwner
    ? ownerExecution?.ownerSignatureUrl ||
      agreement?.customer_signature_path ||
      agreement?.owner_signature_path ||
      (lesseeSnap?.include_signature ? lesseeSnap?.saved_signature_url : null) ||
      null
    : null

  const [officerSigImg, sealImg, recipientSigImg, lessee1SigImg, lessee2SigImg, witness1SigImg, witness2SigImg] = await Promise.all([
    loadPdfImageAsset(officerSigUrl),
    loadPdfImageAsset(sealUrl),
    loadPdfImageAsset(recipientSigUrl),
    loadPdfImageAsset(userExecution?.lessee1SignatureUrl || null),
    loadPdfImageAsset(userExecution?.lessee2SignatureUrl || null),
    loadPdfImageAsset(activeWitnessSource?.witness1?.signatureUrl || null),
    loadPdfImageAsset(activeWitnessSource?.witness2?.signatureUrl || null),
  ])

  let currentY = 17

  // STEP 1: Clean Centered Corporate Letterhead & Reference Strip (unified with Print preview)
  const agreementRefNumber = agreement?.agreement_number || 'N/A'
  const documentTitle = isOwner ? 'VEHICLE OWNER RENTAL AGREEMENT' : 'VEHICLE RENTAL AGREEMENT'

  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.companyTitle)
  doc.setTextColor(15, 23, 42)
  doc.text('THENNAKOON TOURS (PRIVATE) LIMITED', pageWidth / 2, currentY, { align: 'center' })

  currentY += 5.4
  doc.setFontSize(PDF_FONT_SIZES.companyMeta)
  const subPrefix = 'Company Registration No: '
  const subReg = USER_AGREEMENT_COMPANY_REG_NO
  const subSuffix = ' \u2022 Registered under the Companies Act No. 07 of 2007'
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  const wPrefix = doc.getTextWidth(subPrefix)
  const wSuffix = doc.getTextWidth(subSuffix)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  const wReg = doc.getTextWidth(subReg)
  const subStartX = (pageWidth - (wPrefix + wReg + wSuffix)) / 2

  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setTextColor(71, 85, 105)
  doc.text(subPrefix, subStartX, currentY)
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setTextColor(15, 23, 42)
  doc.text(subReg, subStartX + wPrefix, currentY)
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setTextColor(71, 85, 105)
  doc.text(subSuffix, subStartX + wPrefix + wReg, currentY)

  currentY += 4.6
  doc.setFont(PDF_FONT_FAMILY, 'normal')
  doc.setFontSize(PDF_FONT_SIZES.companyMeta)
  doc.setTextColor(71, 85, 105)
  doc.text(
    'Registered Office: No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka.',
    pageWidth / 2,
    currentY,
    { align: 'center' }
  )

  currentY += 3.4
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.25)
  doc.line(marginLeft, currentY, rightX, currentY)

  currentY += 5.8
  doc.setFont(PDF_FONT_FAMILY, 'bold')
  doc.setFontSize(PDF_FONT_SIZES.docTitle)
  doc.setTextColor(30, 41, 59)
  doc.text(documentTitle, marginLeft, currentY)
  doc.setFontSize(PDF_FONT_SIZES.docRef)
  doc.setTextColor(15, 23, 42)
  doc.text(`Ref: ${agreementRefNumber}`, rightX, currentY, { align: 'right' })

  currentY += 2.6
  doc.setDrawColor(15, 23, 42)
  doc.setLineWidth(0.55)
  doc.line(marginLeft, currentY, rightX, currentY)

  currentY += 7.0

  // STEP 2: Legal Clauses, Schedule Table & Signatories
  const snapshotSections: AgreementSection[] =
    Array.isArray(agreement?.rendered_sections_snapshot) &&
    agreement.rendered_sections_snapshot.length > 0
      ? [...agreement.rendered_sections_snapshot].sort(
          (a: AgreementSection, b: AgreementSection) => (a.order || 0) - (b.order || 0)
        )
      : typeof agreement?.rendered_content_snapshot === 'string' &&
        agreement.rendered_content_snapshot.trim()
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

  const mileageVars = buildMileageTemplateVariables({
    agreement,
    vehicle: agreement?.vehicle || agreement?.vehicle_snapshot,
    isOwner,
  })
  const scheduleFallbackVars = isOwner
    ? undefined
    : buildUserScheduleTemplateVariables({ agreement })
  const agreementDrivers = isOwner ? undefined : resolveAgreementPermittedDrivers(agreement)
  let deferredSigningAttestation: string | null = null
  let hasRenderedSection = false

  if (snapshotSections.length > 0) {
    for (const sec of snapshotSections) {
      const upperTitle = (sec.title || '').toUpperCase()
      const isSignatories =
        Boolean(sec.is_signatories) ||
        upperTitle.includes('SIGNATOR') ||
        upperTitle.includes('WITNESS')

      // Signatories block is rendered cleanly once at Step 3 below
      if (isSignatories) {
        continue
      }

      const isSchedule = isScheduleSectionTitle(sec.title, sec.is_schedule)
      const isDrivers =
        !isSchedule &&
        isPermittedDriversSection(sec.title, sec.body)
      const baseTitle = replaceResidualMileageTagsInText(sec.title || '', mileageVars)
      const baseBody = replaceResidualMileageTagsInText(sec.body || '', mileageVars)
      const activeSigningLocation =
        userExecution?.signingLocation || ownerExecution?.signingLocation || ''
      const resolvedSecTitle = activeSigningLocation
        ? replaceSigningLocationInText(baseTitle, activeSigningLocation)
        : baseTitle
      const resolvedSecBody = activeSigningLocation
        ? replaceSigningLocationInText(baseBody, activeSigningLocation)
        : baseBody

      const plainAttestationCheck = resolvedSecBody
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (
        !isOwner &&
        !isSchedule &&
        !isDrivers &&
        plainAttestationCheck.length > 0 &&
        plainAttestationCheck.length < 400 &&
        /^Signed?\s+before\s+us\s+on\s+this/i.test(plainAttestationCheck)
      ) {
        deferredSigningAttestation = resolvedSecBody
        continue
      }

      const extractedScheduleRows = isSchedule
        ? extractScheduleTableRows(resolvedSecBody, scheduleFallbackVars)
        : []
      const scheduleRows: Array<[string, string]> = extractedScheduleRows.map((row) => {
        if (row.isPickupRow) {
          const feeText = sanitizePdfScheduleCell(row.value || '0.00')
          const windowLabel = sanitizePdfScheduleCell(
            stripCheckboxGlyphs(row.secondaryValue || 'From (8.am to 6.P.M)')
          )
          return [sanitizePdfScheduleCell(row.label), `${feeText}   |      ${windowLabel}`]
        }
        return [
          sanitizePdfScheduleCell(row.label),
          sanitizePdfScheduleCell(formatScheduleRowDisplayValue(row)),
        ]
      })

      let headingLines: string[] = []
      let headingHeight = 0
      if (resolvedSecTitle) {
        doc.setFont(PDF_FONT_FAMILY, 'bold')
        doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
        headingLines = doc.splitTextToSize(
          sanitizePdfScheduleCell(resolvedSecTitle.toUpperCase()),
          contentWidth
        ) as string[]
        headingHeight = Math.max(0, headingLines.length - 1) * SECTION_HEADING_LINE_HEIGHT + 6.5
      }

      const usableHeight = Math.max(24, pageBottomY - topMarginOnNewPage)
      let minSectionBlockHeight = isSchedule || isDrivers ? 28 : 18
      if (isSchedule && scheduleRows.length > 0) {
        minSectionBlockHeight =
          headingHeight + estimateScheduleTableHeight(doc, scheduleRows, contentWidth)
      } else if (resolvedSecTitle && !isSchedule && !isDrivers && resolvedSecBody.trim()) {
        const firstBlockHeight = measureFirstRichPdfBlockHeight(doc, resolvedSecBody, {
          x: marginLeft,
          maxWidth: contentWidth,
          ...AGREEMENT_BODY_TYPOGRAPHY,
        })
        if (firstBlockHeight > 0) {
          minSectionBlockHeight = Math.min(usableHeight, headingHeight + firstBlockHeight)
        }
      }

      const atFreshPageTop = currentY <= topMarginOnNewPage + 0.5
      const spacingBefore = hasRenderedSection && !atFreshPageTop ? SECTION_SPACING_BEFORE : 0
      if (!atFreshPageTop && currentY + spacingBefore + minSectionBlockHeight > pageBottomY) {
        doc.addPage()
        currentY = topMarginOnNewPage
      } else {
        currentY += spacingBefore
      }
      hasRenderedSection = true

      if (headingLines.length > 0) {
        doc.setFont(PDF_FONT_FAMILY, 'bold')
        doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
        doc.setTextColor(15, 23, 42)
        for (let hIdx = 0; hIdx < headingLines.length; hIdx++) {
          doc.text(headingLines[hIdx], marginLeft, currentY + hIdx * SECTION_HEADING_LINE_HEIGHT)
        }
        const lastHeadingBaselineY =
          currentY + (headingLines.length - 1) * SECTION_HEADING_LINE_HEIGHT
        doc.setDrawColor(203, 213, 225)
        doc.setLineWidth(0.25)
        doc.line(marginLeft, lastHeadingBaselineY + 1.8, rightX, lastHeadingBaselineY + 1.8)
        currentY = lastHeadingBaselineY + 6.5
      }

      if (isDrivers) {
        const { introText, drivers } = extractPermittedDriversContent(
          resolvedSecBody,
          agreementDrivers
        )
        doc.setFont(PDF_FONT_FAMILY, 'bold')
        doc.setFontSize(PDF_FONT_SIZES.body)
        doc.setTextColor(15, 23, 42)
        const introLines = doc.splitTextToSize(sanitizePdfScheduleCell(introText), contentWidth)
        for (const line of introLines) {
          if (currentY + 5 > pageBottomY) {
            doc.addPage()
            currentY = topMarginOnNewPage
          }
          doc.text(String(line), marginLeft, currentY)
          currentY += 4.6
        }
        currentY += 1.5

        if (drivers.length > 0) {
          autoTable(doc, {
            startY: currentY,
            margin: {
              left: marginLeft,
              right: marginRight,
              top: topMarginOnNewPage,
              bottom: bottomMargin,
            },
            tableWidth: contentWidth,
            theme: 'grid',
            styles: {
              font: PDF_FONT_FAMILY,
              fontSize: PDF_FONT_SIZES.tableBody,
              cellPadding: { top: 2.2, right: 3.5, bottom: 2.2, left: 3.5 },
              textColor: [30, 41, 59],
              lineColor: [203, 213, 225],
              lineWidth: 0.25,
              valign: 'middle',
              overflow: 'linebreak',
            },
            columnStyles: {
              0: { cellWidth: contentWidth * 0.56, fillColor: [248, 250, 252] },
              1: { cellWidth: contentWidth * 0.44, fillColor: [255, 255, 255] },
            },
            body: drivers.map((d) => [
              `Driver Name : ${sanitizePdfScheduleCell(d.name || '-')}`,
              `Driving license Number : ${sanitizePdfScheduleCell(d.license_number || '-')}`,
            ]),
            showHead: 'never',
          })
          const finalAutoY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
          currentY = finalAutoY ?? currentY
        } else {
          if (currentY + 6 > pageBottomY) {
            doc.addPage()
            currentY = topMarginOnNewPage
          }
          doc.setFont(PDF_FONT_FAMILY, 'italic')
          doc.setFontSize(PDF_FONT_SIZES.body)
          doc.setTextColor(71, 85, 105)
          doc.text('None (Lessee Only)', marginLeft, currentY)
          currentY += 4.5
        }
        continue
      }

      if (isSchedule) {
        if (scheduleRows.length > 0) {
          autoTable(doc, {
            startY: currentY,
            margin: {
              left: marginLeft,
              right: marginRight,
              top: topMarginOnNewPage,
              bottom: bottomMargin,
            },
            tableWidth: contentWidth,
            theme: 'grid',
            rowPageBreak: 'avoid',
            head: [['Field / Particular', 'Details / Value']],
            headStyles: {
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              font: PDF_FONT_FAMILY,
              fontStyle: 'bold',
              fontSize: SCHEDULE_HEAD_FONT_SIZE,
              cellPadding: SCHEDULE_HEAD_PADDING,
            },
            styles: {
              font: PDF_FONT_FAMILY,
              fontSize: SCHEDULE_FONT_SIZE,
              cellPadding: SCHEDULE_BODY_PADDING,
              textColor: [30, 41, 59],
              lineColor: [203, 213, 225],
              lineWidth: 0.25,
              valign: 'middle',
              overflow: 'linebreak',
            },
            columnStyles: {
              0: {
                cellWidth: SCHEDULE_LABEL_COL_WIDTH,
                fontStyle: 'bold',
                fillColor: [248, 250, 252],
                textColor: [15, 23, 42],
              },
              1: {
                cellWidth: contentWidth - SCHEDULE_LABEL_COL_WIDTH,
                fillColor: [255, 255, 255],
              },
            },
            body: scheduleRows,
            showHead: 'everyPage',
            didDrawCell: (data) => {
              if (data.section !== 'body' || data.column.index !== 1) return
              const rowMeta = extractedScheduleRows[data.row.index]
              if (!rowMeta?.isPickupRow) return

              // Repaint cell interior cleanly and draw crisp vector 3.2x3.2 checkbox next to From (8.am to 6.P.M)
              doc.setFillColor(255, 255, 255)
              doc.rect(
                data.cell.x + 0.35,
                data.cell.y + 0.35,
                data.cell.width - 0.7,
                data.cell.height - 0.7,
                'F'
              )

              const startX = data.cell.x + SCHEDULE_BODY_PADDING.left
              const baselineY = data.cell.y + data.cell.height / 2 + 1.25
              const feePrefix = `${sanitizePdfScheduleCell(rowMeta.value || '0.00')}   |   `
              const windowLabel = sanitizePdfScheduleCell(
                stripCheckboxGlyphs(rowMeta.secondaryValue || 'From (8.am to 6.P.M)')
              )

              doc.setFont(PDF_FONT_FAMILY, 'normal')
              doc.setFontSize(SCHEDULE_FONT_SIZE)
              doc.setTextColor(30, 41, 59)
              doc.text(feePrefix, startX, baselineY)

              const boxX = startX + doc.getTextWidth(feePrefix)
              const boxY = baselineY - 3.0
              doc.setDrawColor(51, 65, 85)
              doc.setLineWidth(0.32)
              doc.rect(boxX, boxY, 3.2, 3.2, 'S')

              if (rowMeta.pickupChecked) {
                doc.setDrawColor(15, 23, 42)
                doc.setLineWidth(0.45)
                doc.line(boxX + 0.65, boxY + 1.7, boxX + 1.3, boxY + 2.45)
                doc.line(boxX + 1.3, boxY + 2.45, boxX + 2.55, boxY + 0.75)
              }

              doc.setTextColor(30, 41, 59)
              doc.text(windowLabel, boxX + 3.2 + 1.6, baselineY)
            },
          })
          const finalAutoY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
          currentY = finalAutoY ?? currentY
          continue
        }
      }

      if (resolvedSecBody.trim()) {
        currentY = drawRichPdfBlocks(doc, resolvedSecBody, {
          x: marginLeft,
          startY: currentY,
          maxWidth: contentWidth,
          ...AGREEMENT_BODY_TYPOGRAPHY,
          textColor: [30, 41, 59],
          pageBottomY,
          topMarginOnNewPage,
        })
      }
    }
  } else {
    const terms = [
      '1. The Hirer agrees to return the vehicle in the same condition as received, ordinary wear and tear excepted.',
      '2. The Hirer shall be fully responsible for any loss, damage, or legal liabilities arising from reckless driving or breach of Sri Lankan traffic laws.',
      '3. The vehicle shall not be sub-rented, driven by unauthorized third parties, or used for illegal activities.',
      '4. The refundable deposit will be returned upon vehicle inspection and clearance of any outstanding tolls, fines, or fuel shortages.',
      '5. In case of mechanical breakdown, the Owner must be immediately notified before undertaking any third-party repairs.',
    ]
    currentY = drawRichPdfBlocks(doc, terms.join('\n\n'), {
      x: marginLeft,
      startY: currentY,
      maxWidth: contentWidth,
      ...AGREEMENT_BODY_TYPOGRAPHY,
      textColor: [30, 41, 59],
      pageBottomY,
      topMarginOnNewPage,
    })
  }

  // STEP 3: Signatories Block (never splits across pages)
  currentY += 8
  if (!isOwner && userExecution) {
    if (currentY + 68 > pageBottomY) {
      doc.addPage()
      currentY = topMarginOnNewPage
    }

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    doc.setTextColor(15, 23, 42)
    doc.text('SIGNATORIES', marginLeft, currentY)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.25)
    doc.line(marginLeft, currentY + 1.6, rightX, currentY + 1.6)
    currentY += 8

    // Top Left-Aligned Lessor Execution Block
    const lessorLineY = currentY + 14
    let sealOffsetX = marginLeft
    if (userExecution.includeLessorSignature && officerSigImg) {
      const drawW = embedScaledImageAboveLine(doc, officerSigImg, marginLeft, lessorLineY, 44, 12.5)
      sealOffsetX = Math.max(marginLeft + drawW - 3, marginLeft + 34)
    }
    if (userExecution.includeLessorSignature && sealImg) {
      embedScaledImageAboveLine(doc, sealImg, sealOffsetX, lessorLineY, 15, 15, 0.5)
    }

    drawUniformDottedLine(doc, marginLeft, lessorLineY, marginLeft + 62)

    let metaY = lessorLineY + 5
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.body)
    doc.setTextColor(15, 23, 42)
    doc.text('The Lessor/ on behalf of the Lessor', marginLeft, metaY)
    metaY += 5.2

    const metaRows: Array<[string, string]> = [
      ['NIC', userExecution.lessorOfficerNic || '........................'],
      ['Designation', userExecution.lessorOfficerDesignation || 'Authorized Officer'],
      ['Name', userExecution.lessorOfficerName || 'Authorized Officer'],
      ['Address', userExecution.lessorOfficerAddress],
    ]
    metaY = drawMetaRowsPdf(doc, metaRows, marginLeft, metaY, contentWidth)

    // Bottom Side-by-Side 2-Column Lessee Strip
    currentY = metaY + 8
    if (currentY + 24 > pageBottomY) {
      doc.addPage()
      currentY = topMarginOnNewPage
    }

    const leftColX = marginLeft
    const rightColX = pageWidth / 2 + 6
    const lesseeSigLineY = currentY + 14

    if (lessee1SigImg) {
      embedScaledImageAboveLine(doc, lessee1SigImg, leftColX, lesseeSigLineY, 44, 12.5)
    }
    if (lessee2SigImg) {
      embedScaledImageAboveLine(doc, lessee2SigImg, rightColX, lesseeSigLineY, 44, 12.5)
    }

    drawUniformDottedLine(doc, leftColX, lesseeSigLineY, leftColX + 62)
    drawUniformDottedLine(doc, rightColX, lesseeSigLineY, rightColX + 62)

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.tableHeader)
    doc.setTextColor(15, 23, 42)
    doc.text('The Lessee----01', leftColX, lesseeSigLineY + 4.8)
    doc.text('The Lessee----02', rightColX, lesseeSigLineY + 4.8)

    // Witnesses Block ("In the Presence of: Witness 1 & Witness 2")
    let witnessStartY = lesseeSigLineY + 14
    const maxWitnessHeight =
      7 +
      Math.max(
        estimateWitnessColumnHeightPdf(doc, userExecution.witness1, Boolean(witness1SigImg)),
        estimateWitnessColumnHeightPdf(doc, userExecution.witness2, Boolean(witness2SigImg))
      )

    if (witnessStartY + maxWitnessHeight > pageBottomY) {
      doc.addPage()
      witnessStartY = topMarginOnNewPage
    }

    const maxWitnessBottomY = drawWitnessColumnsPdf(doc, {
      witnessStartY,
      marginLeft,
      rightX,
      leftColX,
      rightColX,
      witness1: userExecution.witness1,
      witness2: userExecution.witness2,
      witness1SigImg,
      witness2SigImg,
    })

    if (deferredSigningAttestation) {
      let attY = maxWitnessBottomY + 4
      if (attY + 12 > pageBottomY) {
        doc.addPage()
        attY = topMarginOnNewPage
      }
      drawRichPdfBlocks(doc, deferredSigningAttestation, {
        x: marginLeft,
        startY: attY,
        maxWidth: contentWidth,
        ...AGREEMENT_BODY_TYPOGRAPHY,
        textColor: [15, 23, 42],
        pageBottomY,
        topMarginOnNewPage,
      })
    }
  } else if (isOwner && ownerExecution) {
    const repMetaRows: Array<[string, string]> = [
      ['NIC', ownerExecution.companyRepNic || '........................'],
      ['Designation', ownerExecution.companyRepDesignation || 'Authorized Officer'],
      ['Name', ownerExecution.companyRepName || 'Authorized Officer'],
      ['Address', ownerExecution.companyRepAddress],
    ]
    const repMetaHeight = measureMetaRowsPdfHeight(doc, repMetaRows, contentWidth - 28)

    const ownerNameText = sanitizePdfScheduleCell(ownerExecution.ownerName || 'Vehicle Owner')
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    const ownerNameLines = doc.splitTextToSize(ownerNameText, contentWidth) as string[]
    const ownerNameExtraH = Math.max(0, ownerNameLines.length - 1) * 4.4
    const ownerExtraLinesHeight = ownerNameExtraH + (ownerExecution.ownerNic ? 4.4 : 0)

    const witnessBlockHeight =
      8 +
      Math.max(
        estimateWitnessColumnHeightPdf(doc, ownerExecution.witness1, Boolean(witness1SigImg)),
        estimateWitnessColumnHeightPdf(doc, ownerExecution.witness2, Boolean(witness2SigImg))
      )

    const totalOwnerSigHeight =
      8 + // SIGNATORIES heading + rule
      14 + 5 + 5.2 + repMetaHeight + // Company Rep signature + heading + metadata rows
      7 + 14 + 5 + 4.8 + ownerExtraLinesHeight + 11 + // Single Owner signature + dotted line + name/NIC + spacing
      witnessBlockHeight +
      4 // Bottom buffer ensuring all 5 witness rows clear >= 15mm bottom margin

    const sigSafeBottomY = Math.min(pageBottomY, pageHeight - Math.max(bottomMargin + 4, 24))

    // Keep entire Owner Signatories & Witnesses block atomically on one Legal page
    if (currentY > topMarginOnNewPage + 0.5 && currentY + totalOwnerSigHeight > sigSafeBottomY) {
      doc.addPage()
      currentY = topMarginOnNewPage
    }

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.sectionHeading)
    doc.setTextColor(15, 23, 42)
    doc.text('SIGNATORIES', marginLeft, currentY)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.25)
    doc.line(marginLeft, currentY + 1.6, rightX, currentY + 1.6)
    currentY += 8

    // 1. Top Left-Aligned Company Representative ("The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd")
    const repSigLineY = currentY + 14
    const includeDigitalRepSig =
      ownerExecution.signatureMode !== 'manual' && Boolean(officerSigImg)
    let sealOffsetX = marginLeft
    if (includeDigitalRepSig && officerSigImg) {
      const drawW = embedScaledImageAboveLine(doc, officerSigImg, marginLeft, repSigLineY, 44, 12.5)
      sealOffsetX = Math.max(marginLeft + drawW - 3, marginLeft + 34)
    }
    if (includeDigitalRepSig && sealImg) {
      embedScaledImageAboveLine(doc, sealImg, sealOffsetX, repSigLineY, 15, 15, 0.5)
    }

    drawUniformDottedLine(doc, marginLeft, repSigLineY, marginLeft + 62)

    let metaY = repSigLineY + 5
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.body)
    doc.setTextColor(15, 23, 42)
    doc.text('The Lessee / on behalf of Thennakoon Tours (Pvt) Ltd', marginLeft, metaY)
    metaY += 5.2
    metaY = drawMetaRowsPdf(doc, repMetaRows, marginLeft, metaY, contentWidth)

    // 2. Single Vehicle Owner / Lessor Execution Block
    currentY = metaY + 7
    const ownerSigLineY = currentY + 14
    if (recipientSigImg) {
      embedScaledImageAboveLine(doc, recipientSigImg, marginLeft, ownerSigLineY, 44, 12.5)
    }
    drawUniformDottedLine(doc, marginLeft, ownerSigLineY, marginLeft + 62)

    let ownerMetaY = ownerSigLineY + 5
    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.body)
    doc.setTextColor(15, 23, 42)
    doc.text('The Vehicle Owner / Lessor', marginLeft, ownerMetaY)
    ownerMetaY += 4.8

    doc.setFont(PDF_FONT_FAMILY, 'bold')
    doc.setFontSize(PDF_FONT_SIZES.smallLabel)
    doc.setTextColor(15, 23, 42)
    doc.text(ownerNameLines, marginLeft, ownerMetaY)
    ownerMetaY += ownerNameExtraH
    if (ownerExecution.ownerNic) {
      ownerMetaY += 4.4
      doc.setFont(PDF_FONT_FAMILY, 'normal')
      doc.setTextColor(71, 85, 105)
      doc.text(sanitizePdfScheduleCell(`NIC: ${ownerExecution.ownerNic}`), marginLeft, ownerMetaY)
    }

    // 3. Shared 2-Column Witnesses Block ("In the Presence of: Witness 1 & Witness 2")
    const leftColX = marginLeft
    const rightColX = pageWidth / 2 + 6
    drawWitnessColumnsPdf(doc, {
      witnessStartY: ownerMetaY + 11,
      marginLeft,
      rightX,
      leftColX,
      rightColX,
      witness1: ownerExecution.witness1,
      witness2: ownerExecution.witness2,
      witness1SigImg,
      witness2SigImg,
    })
  }

  // Add consistent top-ruled footer on every Legal page: Ref left, Page X of Y right
  const totalPages = doc.getNumberOfPages()
  const footerRuleY = pageHeight - 15.5
  const footerTextY = pageHeight - 11
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setDrawColor(203, 213, 225)
    doc.setLineWidth(0.25)
    doc.line(marginLeft, footerRuleY, rightX, footerRuleY)

    doc.setFont(PDF_FONT_FAMILY, 'normal')
    doc.setFontSize(PDF_FONT_SIZES.footer)
    doc.setTextColor(100, 116, 139)
    doc.text(`Ref: ${agreementRefNumber}`, marginLeft, footerTextY)
    doc.text(`Page ${p} of ${totalPages}`, rightX, footerTextY, { align: 'right' })
  }

  return doc
}
