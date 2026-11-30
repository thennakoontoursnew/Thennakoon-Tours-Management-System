/**
 * Shared Rich Text utilities for Legal Agreement & Extension Letter Templates.
 * Supports safe sanitized HTML (<b>, <strong>, <i>, <em>, <u>, <ul>, <ol>, <li>, <p>, <br>, <span>),
 * backward-compatible Markdown/plain-text normalization, {{merge_tags}}, and jsPDF token extraction.
 */

const ALLOWED_HTML_TAG_REGEX =
  /<\/?(?:b|strong|i|em|u|ul|ol|li|p|br|div|span|h1|h2|h3)\b[^>]*>/i

export type OrderedListStyleType = '1' | 'A' | 'a' | 'i'

export const ORDERED_LIST_STYLE_CSS: Record<OrderedListStyleType, string> = {
  '1': 'decimal',
  A: 'upper-alpha',
  a: 'lower-alpha',
  i: 'lower-roman',
}

export function normalizeOrderedListType(rawType?: string | null): OrderedListStyleType {
  if (!rawType) return '1'
  if (rawType === 'A' || rawType === 'a' || rawType === 'i') return rawType
  const lower = rawType.trim().toLowerCase()
  if (lower === 'upper-alpha' || lower === 'upper-latin') return 'A'
  if (lower === 'lower-alpha' || lower === 'lower-latin') return 'a'
  if (lower === 'lower-roman') return 'i'
  return '1'
}

function toAlphabeticLabel(n: number, uppercase: boolean): string {
  let num = Math.max(1, Math.floor(n))
  let res = ''
  while (num > 0) {
    num--
    res = String.fromCharCode((uppercase ? 65 : 97) + (num % 26)) + res
    num = Math.floor(num / 26)
  }
  return res
}

function toRomanLabel(n: number): string {
  let num = Math.max(1, Math.floor(n))
  if (num >= 4000) return String(num)
  const table: Array<[number, string]> = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ]
  let res = ''
  for (const [val, sym] of table) {
    while (num >= val) {
      res += sym
      num -= val
    }
  }
  return res
}

/**
 * Formats an ordered-list item label (with trailing period) for '1', 'A', 'a', or 'i' lists.
 */
export function formatOrderedListLabel(
  index: number,
  listType: OrderedListStyleType = '1'
): string {
  const safeIndex = Math.max(1, Math.floor(index))
  if (listType === 'A') return `${toAlphabeticLabel(safeIndex, true)}.`
  if (listType === 'a') return `${toAlphabeticLabel(safeIndex, false)}.`
  if (listType === 'i') return `${toRomanLabel(safeIndex)}.`
  return `${safeIndex}.`
}

function extractOlAttributes(attrs: string): {
  listType: OrderedListStyleType
  hasExplicitType: boolean
  hasStyle: boolean
  start: number
} {
  const startMatch = attrs.match(/\bstart\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i)
  const rawStart = startMatch ? Number(startMatch[1] || startMatch[2] || startMatch[3]) : 1
  const start = Number.isInteger(rawStart) && rawStart > 0 ? rawStart : 1

  const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
  const explicitTypeRaw = typeMatch ? (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? '').trim() : ''
  const styleMatch = attrs.match(/style\s*=\s*["']([^"']*)["']/i)
  const styleVal = (styleMatch?.[1] || '').toLowerCase()
  const hasListStyleProp = /list-style-type\s*:/.test(styleVal)

  if (explicitTypeRaw === '1' || explicitTypeRaw === 'A' || explicitTypeRaw === 'a' || explicitTypeRaw === 'i') {
    return { listType: explicitTypeRaw, hasExplicitType: true, hasStyle: hasListStyleProp, start }
  }

  if (/list-style-type\s*:\s*(?:upper-alpha|upper-latin)/.test(styleVal)) {
    return { listType: 'A', hasExplicitType: true, hasStyle: true, start }
  }
  if (/list-style-type\s*:\s*(?:lower-alpha|lower-latin)/.test(styleVal)) {
    return { listType: 'a', hasExplicitType: true, hasStyle: true, start }
  }
  if (/list-style-type\s*:\s*lower-roman/.test(styleVal)) {
    return { listType: 'i', hasExplicitType: true, hasStyle: true, start }
  }
  if (/list-style-type\s*:\s*decimal/.test(styleVal)) {
    return { listType: '1', hasExplicitType: true, hasStyle: true, start }
  }

  return { listType: '1', hasExplicitType: false, hasStyle: false, start }
}

function parseOlOpenTag(olHtmlOrOpenTag: string): {
  listType: OrderedListStyleType
  hasExplicitType: boolean
  start: number
} | null {
  const openMatch = olHtmlOrOpenTag.trim().match(/^<ol(?:\s+([^>]*))?>/i)
  if (!openMatch) return null
  return extractOlAttributes(openMatch[1] || '')
}

function findMatchingClosingTagEnd(
  html: string,
  searchFromIndex: number,
  tagName: 'p' | 'ul' | 'ol' | 'li'
): number {
  const tagRegex = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi')
  tagRegex.lastIndex = searchFromIndex
  let depth = 1
  let match: RegExpExecArray | null
  while ((match = tagRegex.exec(html)) !== null) {
    if (match[1]) {
      depth--
      if (depth === 0) {
        return match.index + match[0].length
      }
    } else {
      depth++
    }
  }
  return html.length
}

export function containsHtmlFormatting(value?: string | null): boolean {
  if (!value) return false
  return ALLOWED_HTML_TAG_REGEX.test(value)
}

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
}

function convertInlineMarkdownToHtml(escapedText: string): string {
  return escapedText
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<i>$1</i>')
}

/**
 * Sanitizes rich HTML strictly to an allowlist of safe structural/inline formatting tags.
 * Strips attributes, dangerous elements (<script>, <style>, <iframe>, <svg>), and translates
 * common inline CSS weight/style/decoration spans into semantic <b>/<i>/<u> tags.
 */
export function sanitizeRichHtml(rawHtml?: string | null): string {
  if (!rawHtml) return ''

  let cleaned = String(rawHtml)
    // Remove dangerous elements along with their content
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|textarea|button)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math|form|input|textarea|button)[^>]*\/?>/gi, '')
    // Strip HTML comments
    .replace(/<!--[\s\S]*?-->/g, '')
    // Normalize semantic tags and preserve clean structure
    .replace(/\r\n/g, '\n')

  const allowedSimpleTags = new Set([
    'b',
    'strong',
    'i',
    'em',
    'u',
    'ul',
    'ol',
    'li',
    'p',
    'br',
    'div',
    'span',
    'h1',
    'h2',
    'h3',
  ])

  const spanCloseStack: string[] = []

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (fullMatch, rawTag: string, attrs: string) => {
    const tag = rawTag.toLowerCase()
    const isClosing = fullMatch.startsWith('</')

    if (!allowedSimpleTags.has(tag)) {
      return ''
    }

    if (tag === 'br') {
      return isClosing ? '' : '<br />'
    }

    if (tag === 'span') {
      if (isClosing) {
        const mappedClose = spanCloseStack.pop()
        return mappedClose || '</span>'
      }
      const styleMatch = attrs.match(/style\s*=\s*["']([^"']*)["']/i)
      const styleVal = (styleMatch?.[1] || '').toLowerCase()
      const wrappers: string[] = []
      const closeWrappers: string[] = []

      if (/font-weight\s*:\s*(bold|[6-9]00)/.test(styleVal)) {
        wrappers.push('<b>')
        closeWrappers.unshift('</b>')
      }
      if (/font-style\s*:\s*italic/.test(styleVal)) {
        wrappers.push('<i>')
        closeWrappers.unshift('</i>')
      }
      if (/text-decoration(?:-line)?\s*:\s*[^;]*underline/.test(styleVal)) {
        wrappers.push('<u>')
        closeWrappers.unshift('</u>')
      }

      if (wrappers.length > 0) {
        spanCloseStack.push(closeWrappers.join(''))
        return wrappers.join('')
      }
      spanCloseStack.push('</span>')
      return '<span>'
    }

    if (tag === 'div') {
      return isClosing ? '</p>' : '<p>'
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      return isClosing ? '</b></p>' : '<p><b>'
    }

    if (tag === 'ol' && !isClosing) {
      const { listType, hasExplicitType, hasStyle, start } = extractOlAttributes(attrs)
      const attrParts: string[] = []
      if (hasExplicitType || hasStyle || listType !== '1') {
        attrParts.push(`type="${listType}"`)
      }
      if (start > 1) {
        attrParts.push(`start="${start}"`)
      }
      if (hasExplicitType || hasStyle || listType !== '1') {
        attrParts.push(`style="list-style-type: ${ORDERED_LIST_STYLE_CSS[listType]};"`)
      }
      return attrParts.length > 0 ? `<ol ${attrParts.join(' ')}>` : '<ol>'
    }

    // Strip all attributes from allowed tags (<b>, <strong>, <i>, <em>, <u>, <ul>, <ol>, <li>, <p>)
    return isClosing ? `</${tag}>` : `<${tag}>`
  })

  return cleaned.trim()
}

/**
 * Converts plain text / legacy markdown sections into sanitized HTML suitable for
 * both the RichClauseEditor and HTML viewers. Preserves {{merge_tags}} cleanly.
 */
export function normalizePlainTextToHtml(input?: string | null): string {
  if (!input) return ''
  const raw = String(input).replace(/\r\n/g, '\n').trim()
  if (!raw) return ''

  if (containsHtmlFormatting(raw)) {
    // Also convert any residual **bold** inside mixed HTML safely
    return sanitizeRichHtml(raw).replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
  }

  const blocks = raw.split(/\n\n+/)
  const htmlBlocks: string[] = []

  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed) continue

    const lines = trimmed.split('\n')
    const bulletGroups: Array<{ isBullet: boolean; lines: string[] }> = []

    for (const line of lines) {
      const bulletMatch = line.match(/^\s*[-•]\s+(.+)$/)
      if (bulletMatch) {
        const lastGroup = bulletGroups[bulletGroups.length - 1]
        if (lastGroup && lastGroup.isBullet) {
          lastGroup.lines.push(bulletMatch[1])
        } else {
          bulletGroups.push({ isBullet: true, lines: [bulletMatch[1]] })
        }
      } else {
        const lastGroup = bulletGroups[bulletGroups.length - 1]
        if (lastGroup && !lastGroup.isBullet) {
          lastGroup.lines.push(line)
        } else {
          bulletGroups.push({ isBullet: false, lines: [line] })
        }
      }
    }

    for (const group of bulletGroups) {
      if (group.isBullet) {
        const itemsHtml = group.lines
          .map((item) => `<li>${convertInlineMarkdownToHtml(escapeHtmlText(item.trim()))}</li>`)
          .join('')
        htmlBlocks.push(`<ul>${itemsHtml}</ul>`)
      } else {
        const paraInner = group.lines
          .map((line) => convertInlineMarkdownToHtml(escapeHtmlText(line)))
          .join('<br />')
        htmlBlocks.push(`<p>${paraInner}</p>`)
      }
    }
  }

  return htmlBlocks.join('')
}

/**
 * Splits rich HTML or plain text into top-level HTML/text chunks (preserving lists & paragraphs)
 * so extension template optional-paragraph filtering & block classification work cleanly.
 */
export function splitRichContentBlocks(value?: string | null): string[] {
  if (!value) return []
  const raw = String(value).replace(/\r\n/g, '\n').trim()
  if (!raw) return []

  if (!containsHtmlFormatting(raw)) {
    return raw
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter(Boolean)
  }

  const sanitized = sanitizeRichHtml(raw)
  const blocks: string[] = []
  let cursor = 0
  const openBlockRegex = /<(p|ul|ol)(?:\s[^>]*)?>/gi

  while (cursor < sanitized.length) {
    openBlockRegex.lastIndex = cursor
    const match = openBlockRegex.exec(sanitized)
    if (!match) break

    const preceding = sanitized.slice(cursor, match.index).trim()
    if (preceding) {
      preceding
        .split(/(?:<br\s*\/?>\s*){2,}|\n\n+/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .forEach((chunk) => blocks.push(chunk))
    }

    const tagName = match[1].toLowerCase() as 'p' | 'ul' | 'ol'
    const closeEnd = findMatchingClosingTagEnd(
      sanitized,
      match.index + match[0].length,
      tagName
    )
    blocks.push(sanitized.slice(match.index, closeEnd).trim())
    cursor = closeEnd
  }

  const trailing = sanitized.slice(cursor).trim()
  if (trailing) {
    trailing
      .split(/(?:<br\s*\/?>\s*){2,}|\n\n+/)
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .forEach((chunk) => blocks.push(chunk))
  }

  return blocks
}

export function stripHtmlToPlainText(value?: string | null): string {
  if (!value) return ''
  return decodeHtmlEntities(
    String(value)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h1|h2|h3)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface PdfTextSegment {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

export type PdfRichBlock =
  | { type: 'paragraph'; segments: PdfTextSegment[]; indentLevel?: number }
  | { type: 'bullet_item'; segments: PdfTextSegment[]; indentLevel?: number }
  | {
      type: 'ordered_item'
      index: number
      listType: OrderedListStyleType
      segments: PdfTextSegment[]
      indentLevel?: number
    }

function extractDirectLiContents(listInnerHtml: string): string[] {
  const items: string[] = []
  let cursor = 0
  const openLiRegex = /<li\b[^>]*>/gi
  while (cursor < listInnerHtml.length) {
    openLiRegex.lastIndex = cursor
    const match = openLiRegex.exec(listInnerHtml)
    if (!match) break
    const contentStart = match.index + match[0].length
    const closeEnd = findMatchingClosingTagEnd(listInnerHtml, contentStart, 'li')
    const inner = listInnerHtml.slice(contentStart, closeEnd).replace(/<\/li>\s*$/i, '').trim()
    items.push(inner)
    cursor = closeEnd
  }
  return items
}

function extractListBlocks(
  listTag: 'ul' | 'ol',
  olStartNum: number,
  olType: OrderedListStyleType,
  innerHtml: string,
  indentLevel: number,
  out: PdfRichBlock[]
) {
  const directItems = extractDirectLiContents(innerHtml)
  directItems.forEach((liHtml, idx) => {
    const nestedRegex = /<(ul|ol)(?:\s[^>]*)?>/gi
    let cursor = 0
    const textParts: string[] = []
    const nestedLists: Array<{ tag: 'ul' | 'ol'; html: string }> = []

    while (cursor < liHtml.length) {
      nestedRegex.lastIndex = cursor
      const nMatch = nestedRegex.exec(liHtml)
      if (!nMatch) break
      const before = liHtml.slice(cursor, nMatch.index).trim()
      if (before) textParts.push(before)
      const childTag = nMatch[1].toLowerCase() as 'ul' | 'ol'
      const closeEnd = findMatchingClosingTagEnd(liHtml, nMatch.index + nMatch[0].length, childTag)
      nestedLists.push({ tag: childTag, html: liHtml.slice(nMatch.index, closeEnd) })
      cursor = closeEnd
    }

    const trailing = liHtml.slice(cursor).trim()
    if (trailing) textParts.push(trailing)

    const ownContent = textParts
      .join(' ')
      .replace(/<\/p>\s*<p[^>]*>/gi, '<br />')
      .replace(/^<p[^>]*>|<\/p>$/gi, '')
      .trim()
    const segments = parseInlineFragmentToPdfSegments(ownContent)
    if (segments.length > 0) {
      if (listTag === 'ul') {
        out.push({ type: 'bullet_item', segments, indentLevel })
      } else {
        out.push({
          type: 'ordered_item',
          index: olStartNum + idx,
          listType: olType,
          segments,
          indentLevel,
        })
      }
    }

    for (const child of nestedLists) {
      if (child.tag === 'ul') {
        const childInner = child.html.replace(/^<ul[^>]*>|<\/ul>$/gi, '')
        extractListBlocks('ul', 1, '1', childInner, indentLevel + 1, out)
      } else {
        const childMeta = parseOlOpenTag(child.html) || { listType: '1' as OrderedListStyleType, start: 1 }
        const childInner = child.html.replace(/^<ol[^>]*>|<\/ol>$/gi, '')
        extractListBlocks('ol', childMeta.start, childMeta.listType, childInner, indentLevel + 1, out)
      }
    }
  })
}

function parseInlineFragmentToPdfSegments(fragmentHtml: string): PdfTextSegment[] {
  // Also normalize any **bold** / *italic* markdown tokens cleanly before tag scanning
  const normalized = String(fragmentHtml || '')
    .replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*<>]+)\*/g, '<i>$1</i>')

  const tokens = normalized.split(/(<\/?(?:b|strong|i|em|u|br|span)[^>]*\/?>)/gi)
  const segments: PdfTextSegment[] = []

  let boldDepth = 0
  let italicDepth = 0
  let underlineDepth = 0

  for (const token of tokens) {
    if (!token) continue
    const lower = token.toLowerCase()

    if (/^<(?:b|strong)\b/.test(lower)) {
      boldDepth++
      continue
    }
    if (/^<\/(?:b|strong)>/.test(lower)) {
      boldDepth = Math.max(0, boldDepth - 1)
      continue
    }
    if (/^<(?:i|em)\b/.test(lower)) {
      italicDepth++
      continue
    }
    if (/^<\/(?:i|em)>/.test(lower)) {
      italicDepth = Math.max(0, italicDepth - 1)
      continue
    }
    if (/^<u\b/.test(lower)) {
      underlineDepth++
      continue
    }
    if (/^<\/u>/.test(lower)) {
      underlineDepth = Math.max(0, underlineDepth - 1)
      continue
    }
    if (/^<br\b/.test(lower)) {
      segments.push({ text: '\n', bold: boldDepth > 0, italic: italicDepth > 0, underline: underlineDepth > 0 })
      continue
    }
    if (/^<\/?span\b/.test(lower)) {
      continue
    }

    let collapsed = decodeHtmlEntities(token.replace(/<[^>]+>/g, ''))
      .replace(/\u00A0/g, ' ')
      .replace(/\s+/g, ' ')
    if (segments.length === 0 || segments[segments.length - 1]?.text === '\n') {
      collapsed = collapsed.replace(/^\s+/, '')
    }
    if (collapsed.length > 0) {
      segments.push({
        text: collapsed,
        bold: boldDepth > 0,
        italic: italicDepth > 0,
        underline: underlineDepth > 0,
      })
    }
  }

  return segments
}

/**
 * Parses sanitized HTML or legacy Markdown into structured paragraph, bullet_item,
 * and ordered_item blocks with bold/italic/underline inline segments for jsPDF rendering.
 */
export function parseRichContentToPdfBlocks(input?: string | null): PdfRichBlock[] {
  if (!input) return []
  const html = normalizePlainTextToHtml(input)
  if (!html) return []

  const results: PdfRichBlock[] = []
  const topBlocks = splitRichContentBlocks(html)

  for (const block of topBlocks) {
    const trimmed = block.trim()
    if (!trimmed) continue

    if (/^<ul(?:\s[^>]*)?>/i.test(trimmed)) {
      const inner = trimmed.replace(/^<ul[^>]*>|<\/ul>$/gi, '')
      extractListBlocks('ul', 1, '1', inner, 0, results)
      continue
    }

    const olMeta = parseOlOpenTag(trimmed)
    if (olMeta) {
      const inner = trimmed.replace(/^<ol[^>]*>|<\/ol>$/gi, '')
      extractListBlocks('ol', olMeta.start, olMeta.listType, inner, 0, results)
      continue
    }

    const innerPara = trimmed.replace(/^<(?:p|div)[^>]*>|<\/(?:p|div)>$/gi, '')
    const segments = parseInlineFragmentToPdfSegments(innerPara)
    if (segments.length > 0) {
      results.push({ type: 'paragraph', segments })
    }
  }

  return results
}

/**
 * Computes the next sequential ordered list number following any matching-<type> top-level <ol> blocks
 * present in a list of preceding HTML strings.
 */
export function getNextOrderedListStart(
  precedingHtmlList: Array<string | null | undefined>,
  fallbackStart: number = 1,
  targetType: OrderedListStyleType = '1'
): number {
  let nextNum = Math.max(1, fallbackStart)
  let foundAnyOl = false

  for (const rawHtml of precedingHtmlList) {
    if (!rawHtml || !containsHtmlFormatting(rawHtml)) continue
    const blocks = splitRichContentBlocks(rawHtml)
    for (const block of blocks) {
      const olMeta = parseOlOpenTag(block)
      if (!olMeta || olMeta.listType !== targetType) continue
      foundAnyOl = true
      const inner = block.trim().replace(/^<ol[^>]*>|<\/ol>$/gi, '')
      const liCount = extractDirectLiContents(inner).length
      nextNum = olMeta.start + Math.max(0, liCount)
    }
  }

  return foundAnyOl ? nextNum : Math.max(1, fallbackStart)
}
