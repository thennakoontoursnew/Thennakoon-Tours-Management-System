import type { jsPDF } from './pdf-engine'
import {
  formatOrderedListLabel,
  parseRichContentToPdfBlocks,
  type PdfRichBlock,
  type PdfTextSegment,
  type RichTextAlign,
} from '@/lib/agreements/rich-text-utils'

export interface DrawRichPdfOptions {
  x: number
  startY: number
  maxWidth: number
  lineHeight: number
  blockSpacing?: number
  listItemSpacing?: number
  fontSize?: number
  textColor?: [number, number, number]
  fontFamily?: 'helvetica' | 'times' | 'courier'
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

/**
 * Renders structured PdfRichBlock[] (paragraphs, unordered bullet lists, ordered numbered lists,
 * hierarchical indent levels, text alignment, and bold/italic/underline inline spans) onto jsPDF
 * cleanly with multi-page pagination.
 */
export function drawRichPdfBlocks(
  doc: jsPDF,
  input: string | PdfRichBlock[],
  options: DrawRichPdfOptions
): number {
  const blocks = typeof input === 'string' ? parseRichContentToPdfBlocks(input) : input
  if (!blocks || blocks.length === 0) return options.startY

  const fontFamily = options.fontFamily || 'helvetica'
  const textColor = options.textColor || [30, 41, 59]
  const blockSpacing = options.blockSpacing ?? 3.5
  const listItemSpacing = options.listItemSpacing ?? 1.8

  if (options.fontSize) {
    doc.setFontSize(options.fontSize)
  }

  let y = options.startY

  const ensurePageSpace = () => {
    if (options.pageBottomY && y + options.lineHeight > options.pageBottomY) {
      doc.addPage()
      options.onNewPage?.()
      if (options.fontSize) doc.setFontSize(options.fontSize)
      doc.setTextColor(textColor[0], textColor[1], textColor[2])
      y = options.topMarginOnNewPage ?? 20
    }
  }

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx]
    const nextBlock = blocks[bIdx + 1]
    const isList = block.type === 'bullet_item' || block.type === 'ordered_item'
    const isNextSameListType =
      nextBlock && (nextBlock.type === 'bullet_item' || nextBlock.type === 'ordered_item')

    const levelOffset = (block.indentLevel || 0) * 7
    const orderedLabel =
      block.type === 'ordered_item'
        ? formatOrderedListLabel(block.index, block.listType)
        : ''

    if (options.fontSize) doc.setFontSize(options.fontSize)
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

    const lines = tokenizeSegmentsForLines(doc, block.segments, availWidth, fontFamily, options.fontSize)
    if (lines.length === 0) continue

    ensurePageSpace()
    doc.setTextColor(textColor[0], textColor[1], textColor[2])

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      ensurePageSpace()
      if (lIdx === 0) {
        if (block.type === 'bullet_item') {
          doc.setFont(fontFamily, 'bold')
          doc.text('•', options.x + levelOffset + 2.2, y)
        } else if (block.type === 'ordered_item') {
          doc.setFont(fontFamily, 'bold')
          doc.text(orderedLabel, options.x + levelOffset + 1.5, y)
        }
      }

      drawAlignedLine(
        doc,
        lines[lIdx],
        lIdx === lines.length - 1,
        drawX,
        y,
        availWidth,
        blockAlign,
        fontFamily,
        options.fontSize,
        textColor
      )

      y += options.lineHeight
    }

    if (isList && isNextSameListType) {
      y += listItemSpacing
    } else if (bIdx < blocks.length - 1) {
      y += blockSpacing
    }
  }

  return y
}
