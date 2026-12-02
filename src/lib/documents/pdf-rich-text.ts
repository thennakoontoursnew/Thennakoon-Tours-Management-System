import type { jsPDF } from './pdf-engine'
import { PDF_FONT_FAMILY, PDF_FONT_SIZES, PDF_LINE_HEIGHTS } from './pdf-typography'
import {
  formatOrderedListLabel,
  parseRichContentToPdfBlocks,
  type PdfRichBlock,
  type PdfTextSegment,
  type RichTextAlign,
} from '@/lib/agreements/rich-text-utils'

export const DEFAULT_PDF_LINE_HEIGHT = PDF_LINE_HEIGHTS.body
const DEFAULT_PARAGRAPH_SPACING = 2.8
const DEFAULT_LIST_ITEM_SPACING = 2.6
const DEFAULT_SUB_LIST_ITEM_SPACING = 1.9
const HEADING_SPACING_BEFORE = 2.4
const HEADING_SPACING_AFTER = 1.8

export interface DrawRichPdfOptions {
  x: number
  startY: number
  maxWidth: number
  lineHeight?: number
  blockSpacing?: number
  listItemSpacing?: number
  subListItemSpacing?: number
  fontSize?: number
  textColor?: [number, number, number]
  fontFamily?: typeof PDF_FONT_FAMILY
  pageBottomY?: number
  topMarginOnNewPage?: number
  onNewPage?: () => void
}

interface WordToken {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  newline?: boolean
}

interface WrappedLine {
  tokens: WordToken[]
  hardBreak: boolean
}

function getTokenFontStyle(token: WordToken): 'bolditalic' | 'bold' | 'italic' | 'normal' {
  if (token.bold && token.italic) return 'bolditalic'
  if (token.bold) return 'bold'
  if (token.italic) return 'italic'
  return 'normal'
}

function measureTokenWidth(
  doc: jsPDF,
  token: WordToken,
  fontFamily: string,
  fontSize?: number
): number {
  if (fontSize) doc.setFontSize(fontSize)
  doc.setFont(fontFamily, getTokenFontStyle(token))
  return doc.getTextWidth(token.text)
}

function tokenizeSegmentsForLines(
  doc: jsPDF,
  segments: PdfTextSegment[],
  maxWidth: number,
  fontFamily: string,
  fontSize?: number
): WrappedLine[] {
  if (fontSize) {
    doc.setFontSize(fontSize)
  }

  const words: WordToken[] = []

  for (const seg of segments) {
    if (seg.text === '\n') {
      words.push({ text: '\n', bold: false, italic: false, underline: false, newline: true })
      continue
    }

    const collapsed = String(seg.text || '')
      .replace(/\u00A0/g, ' ')
      .replace(/\s+/g, ' ')
    const parts = collapsed.split(/(\s+)/)
    for (const part of parts) {
      if (part.length > 0) {
        words.push({
          text: part,
          bold: Boolean(seg.bold),
          italic: Boolean(seg.italic),
          underline: Boolean(seg.underline),
        })
      }
    }
  }

  const lines: WrappedLine[] = []
  let currentLine: WordToken[] = []
  let currentWidth = 0

  for (const token of words) {
    if (token.newline) {
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentLine.pop()
      }
      lines.push({ tokens: currentLine, hardBreak: true })
      currentLine = []
      currentWidth = 0
      continue
    }

    const isWhitespace = /^\s+$/.test(token.text)
    if (isWhitespace && currentLine.length === 0) continue

    const tokenWidth = measureTokenWidth(doc, token, fontFamily, fontSize)

    if (!isWhitespace && tokenWidth > maxWidth) {
      if (currentLine.length > 0) {
        while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
          currentLine.pop()
        }
        if (currentLine.length > 0) lines.push({ tokens: currentLine, hardBreak: false })
        currentLine = []
        currentWidth = 0
      }
      const chunks = doc.splitTextToSize(token.text, maxWidth) as string[]
      chunks.forEach((chunk, cIdx) => {
        const chunkToken: WordToken = {
          text: chunk,
          bold: token.bold,
          italic: token.italic,
          underline: token.underline,
        }
        if (cIdx < chunks.length - 1) {
          lines.push({ tokens: [chunkToken], hardBreak: false })
        } else {
          currentLine = [chunkToken]
          currentWidth = doc.getTextWidth(chunk)
        }
      })
      continue
    }

    if (!isWhitespace && currentWidth + tokenWidth > maxWidth && currentLine.length > 0) {
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentLine.pop()
      }
      lines.push({ tokens: currentLine, hardBreak: false })
      currentLine = [token]
      currentWidth = tokenWidth
    } else {
      currentLine.push(token)
      currentWidth += tokenWidth
    }
  }

  if (currentLine.length > 0) {
    while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
      currentLine.pop()
    }
    if (currentLine.length > 0) lines.push({ tokens: currentLine, hardBreak: true })
  }

  return lines
}

function drawAlignedLine(
  doc: jsPDF,
  line: WrappedLine,
  isLastLineInBlock: boolean,
  drawX: number,
  y: number,
  availWidth: number,
  align: RichTextAlign,
  fontFamily: string,
  fontSize: number | undefined,
  textColor: [number, number, number]
) {
  const tokenWidths = line.tokens.map((tok) => measureTokenWidth(doc, tok, fontFamily, fontSize))
  const totalWidth = tokenWidths.reduce((sum, w) => sum + w, 0)

  let cursorX = drawX
  let extraSpacePerGap = 0

  if (align === 'center') {
    cursorX = drawX + Math.max(0, (availWidth - totalWidth) / 2)
  } else if (align === 'right') {
    cursorX = drawX + Math.max(0, availWidth - totalWidth)
  } else if (align === 'justify' && !isLastLineInBlock && !line.hardBreak) {
    const gapIndices: number[] = []
    line.tokens.forEach((tok, idx) => {
      if (/^\s+$/.test(tok.text)) gapIndices.push(idx)
    })
    const remaining = availWidth - totalWidth
    if (gapIndices.length > 0 && remaining > 0 && remaining < availWidth * 0.45) {
      extraSpacePerGap = remaining / gapIndices.length
    }
  }

  for (let tIdx = 0; tIdx < line.tokens.length; tIdx++) {
    const token = line.tokens[tIdx]
    const tokenWidth = tokenWidths[tIdx]
    const isWhitespace = /^\s+$/.test(token.text)

    if (!isWhitespace) {
      if (fontSize) doc.setFontSize(fontSize)
      doc.setFont(fontFamily, getTokenFontStyle(token))
      doc.setTextColor(textColor[0], textColor[1], textColor[2])
      doc.text(token.text, cursorX, y)

      if (token.underline && token.text.trim().length > 0) {
        doc.setDrawColor(textColor[0], textColor[1], textColor[2])
        doc.setLineWidth(0.22)
        doc.line(cursorX, y + 0.9, cursorX + tokenWidth, y + 0.9)
      }
    }

    cursorX += tokenWidth + (isWhitespace ? extraSpacePerGap : 0)
  }
}

interface PreparedPdfBlock {
  block: PdfRichBlock
  levelOffset: number
  orderedLabel: string
  drawX: number
  availWidth: number
  blockAlign: RichTextAlign
  lines: WrappedLine[]
  isHeading: boolean
  contentHeight: number
  spacingBefore: number
  spacingAfter: number
  blockHeight: number
}

function isBlockHeading(
  block: PdfRichBlock,
  lines: WrappedLine[],
  hasNextBlock: boolean
): boolean {
  if (block.type !== 'paragraph') return false
  if (block.isHeading) return true
  if (!hasNextBlock || lines.length === 0 || lines.length > 2) return false
  let hasText = false
  for (const seg of block.segments) {
    const trimmed = String(seg.text || '').trim()
    if (!trimmed) continue
    hasText = true
    if (!seg.bold) return false
  }
  return hasText
}

function preparePdfBlockLayouts(
  doc: jsPDF,
  blocks: PdfRichBlock[],
  options: Pick<
    DrawRichPdfOptions,
    | 'x'
    | 'maxWidth'
    | 'lineHeight'
    | 'blockSpacing'
    | 'listItemSpacing'
    | 'subListItemSpacing'
    | 'fontSize'
    | 'fontFamily'
  >
): PreparedPdfBlock[] {
  const fontFamily = options.fontFamily || PDF_FONT_FAMILY
  const fontSize = options.fontSize ?? PDF_FONT_SIZES.body
  const lineHeight = options.lineHeight ?? DEFAULT_PDF_LINE_HEIGHT
  const blockSpacing = options.blockSpacing ?? DEFAULT_PARAGRAPH_SPACING
  const listItemSpacing = options.listItemSpacing ?? DEFAULT_LIST_ITEM_SPACING
  const subListItemSpacing = options.subListItemSpacing ?? DEFAULT_SUB_LIST_ITEM_SPACING

  const renderable: Array<{
    block: PdfRichBlock
    isList: boolean
    levelOffset: number
    orderedLabel: string
    drawX: number
    availWidth: number
    blockAlign: RichTextAlign
    lines: WrappedLine[]
  }> = []

  for (const block of blocks) {
    const isList = block.type === 'bullet_item' || block.type === 'ordered_item'
    const levelOffset = (block.indentLevel || 0) * 7
    const orderedLabel =
      block.type === 'ordered_item' ? formatOrderedListLabel(block.index, block.listType) : ''

    doc.setFontSize(fontSize)
    doc.setFont(fontFamily, 'bold')
    const orderedLabelWidth =
      block.type === 'ordered_item' ? doc.getTextWidth(orderedLabel) + 3.2 : 0
    const baseIndent =
      block.type === 'bullet_item'
        ? 6
        : block.type === 'ordered_item'
        ? Math.max(7.5, orderedLabelWidth)
        : 0
    const indentX = levelOffset + baseIndent
    const drawX = options.x + indentX
    const availWidth = Math.max(20, options.maxWidth - indentX)
    const blockAlign: RichTextAlign = block.textAlign || 'left'

    const lines = tokenizeSegmentsForLines(doc, block.segments, availWidth, fontFamily, fontSize)
    if (lines.length === 0) continue

    renderable.push({
      block,
      isList,
      levelOffset,
      orderedLabel,
      drawX,
      availWidth,
      blockAlign,
      lines,
    })
  }

  return renderable.map((item, idx) => {
    const isFirst = idx === 0
    const isLast = idx === renderable.length - 1
    const isHeading = isBlockHeading(item.block, item.lines, !isLast)
    const spacingBefore = isHeading && !isFirst ? HEADING_SPACING_BEFORE : 0
    const spacingAfter = isLast
      ? 0
      : isHeading
      ? HEADING_SPACING_AFTER
      : item.isList
      ? (item.block.indentLevel || 0) > 0
        ? subListItemSpacing
        : listItemSpacing
      : blockSpacing
    const contentHeight = item.lines.length * lineHeight
    const blockHeight = contentHeight + spacingAfter

    return {
      block: item.block,
      levelOffset: item.levelOffset,
      orderedLabel: item.orderedLabel,
      drawX: item.drawX,
      availWidth: item.availWidth,
      blockAlign: item.blockAlign,
      lines: item.lines,
      isHeading,
      contentHeight,
      spacingBefore,
      spacingAfter,
      blockHeight,
    }
  })
}

/**
 * Measures the height (in PDF units / mm) required by the first renderable block of rich text
 * so callers can keep section headings attached to their opening paragraph or clause item.
 */
export function measureFirstRichPdfBlockHeight(
  doc: jsPDF,
  input: string | PdfRichBlock[],
  options: Pick<
    DrawRichPdfOptions,
    | 'x'
    | 'maxWidth'
    | 'lineHeight'
    | 'blockSpacing'
    | 'listItemSpacing'
    | 'subListItemSpacing'
    | 'fontSize'
    | 'fontFamily'
  >
): number {
  const blocks = typeof input === 'string' ? parseRichContentToPdfBlocks(input) : input
  if (!blocks || blocks.length === 0) return 0
  const prepared = preparePdfBlockLayouts(doc, blocks.slice(0, 2), options)
  const first = prepared[0]
  if (!first) return 0
  if (first.isHeading && prepared[1]) {
    return first.blockHeight + prepared[1].contentHeight
  }
  return first.contentHeight
}

/**
 * Renders structured PdfRichBlock[] (paragraphs, unordered bullet lists, ordered numbered lists,
 * hierarchical indent levels, text alignment, and bold/italic/underline inline spans) onto jsPDF
 * cleanly with atomic block page-break protection so paragraphs and clause items never split mid-sentence.
 */
export function drawRichPdfBlocks(
  doc: jsPDF,
  input: string | PdfRichBlock[],
  options: DrawRichPdfOptions
): number {
  const blocks = typeof input === 'string' ? parseRichContentToPdfBlocks(input) : input
  if (!blocks || blocks.length === 0) return options.startY

  const fontFamily = options.fontFamily || PDF_FONT_FAMILY
  const fontSize = options.fontSize ?? PDF_FONT_SIZES.body
  const lineHeight = options.lineHeight ?? DEFAULT_PDF_LINE_HEIGHT
  const textColor = options.textColor || [30, 41, 59]
  const topMargin = options.topMarginOnNewPage ?? 20
  const usablePageHeight = options.pageBottomY
    ? Math.max(lineHeight * 2, options.pageBottomY - topMargin)
    : Infinity

  doc.setFontSize(fontSize)

  const prepared = preparePdfBlockLayouts(doc, blocks, options)
  if (prepared.length === 0) return options.startY

  let y = options.startY

  const triggerPageBreak = () => {
    doc.addPage()
    options.onNewPage?.()
    doc.setFontSize(fontSize)
    doc.setTextColor(textColor[0], textColor[1], textColor[2])
    y = topMargin
  }

  const ensureLineSpace = () => {
    if (options.pageBottomY && y + lineHeight > options.pageBottomY) {
      triggerPageBreak()
    }
  }

  for (let pIdx = 0; pIdx < prepared.length; pIdx++) {
    const item = prepared[pIdx]
    const nextItem = prepared[pIdx + 1]
    const atFreshPageTop = Boolean(options.pageBottomY && y <= topMargin + 0.01)
    const effectiveBefore = atFreshPageTop ? 0 : item.spacingBefore
    let didBreakBeforeBlock = false

    if (options.pageBottomY) {
      // Keep headings paired with at least the full opening paragraph / clause item below them
      const requiredWithFollowing =
        item.isHeading && nextItem ? item.blockHeight + nextItem.contentHeight : item.blockHeight

      if (item.isHeading && nextItem && requiredWithFollowing <= usablePageHeight) {
        if (y + effectiveBefore + requiredWithFollowing > options.pageBottomY) {
          triggerPageBreak()
          didBreakBeforeBlock = true
        }
      } else if (item.blockHeight <= usablePageHeight) {
        if (y + effectiveBefore + item.blockHeight > options.pageBottomY) {
          triggerPageBreak()
          didBreakBeforeBlock = true
        }
      } else if (item.contentHeight <= usablePageHeight) {
        if (y + effectiveBefore + item.contentHeight > options.pageBottomY) {
          triggerPageBreak()
          didBreakBeforeBlock = true
        }
      } else if (y + effectiveBefore + lineHeight > options.pageBottomY) {
        triggerPageBreak()
        didBreakBeforeBlock = true
      }
    }

    if (!didBreakBeforeBlock) {
      y += effectiveBefore
    }

    doc.setTextColor(textColor[0], textColor[1], textColor[2])

    for (let lIdx = 0; lIdx < item.lines.length; lIdx++) {
      // Only break mid-block if a single block is taller than an entire usable page
      ensureLineSpace()
      if (lIdx === 0) {
        if (item.block.type === 'bullet_item') {
          doc.setFont(fontFamily, 'bold')
          doc.text('•', options.x + item.levelOffset + 2.2, y)
        } else if (item.block.type === 'ordered_item') {
          doc.setFont(fontFamily, 'bold')
          doc.text(item.orderedLabel, options.x + item.levelOffset + 1.5, y)
        }
      }

      drawAlignedLine(
        doc,
        item.lines[lIdx],
        lIdx === item.lines.length - 1,
        item.drawX,
        y,
        item.availWidth,
        item.blockAlign,
        fontFamily,
        fontSize,
        textColor
      )

      y += lineHeight
    }

    if (pIdx < prepared.length - 1) {
      y += item.spacingAfter
    }
  }

  return y
}
