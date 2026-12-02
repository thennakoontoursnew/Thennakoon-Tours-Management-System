/**
 * Shared Rich Text utilities for Legal Agreement & Extension Letter Templates.
 * Supports safe sanitized HTML (<b>, <strong>, <i>, <em>, <u>, <ul>, <ol>, <li>, <p>, <br>, <span>),
 * backward-compatible Markdown/plain-text normalization, {{merge_tags}}, and jsPDF token extraction.
 */

const ALLOWED_HTML_TAG_REGEX =
  /<\/?(?:b|strong|i|em|u|ul|ol|li|p|br|div|span|h1|h2|h3|h4)\b[^>]*>/i

export type OrderedListStyleType = '1' | 'A' | 'a' | 'i'
export type RichTextAlign = 'left' | 'center' | 'right' | 'justify'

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

function isEmptyRichFragment(fragment: string): boolean {
  const withoutTagsAndNbsp = fragment
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<\/?(?:p|b|strong|i|em|u|span)\b[^>]*>/gi, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '')
  return withoutTagsAndNbsp.length === 0
}

function unwrapListsFromParagraphs(html: string): string {
  const tokenRe = /<[^>]+>|[^<]+/g
  const out: string[] = []
  let openParagraphTag: string | null = null
  let paraSegmentBuf: string[] = []
  let hasSeenListInsideParagraph = false
  let listDepth = 0

  const flushParagraphSegment = (trimMode: 'leading' | 'trailing' | 'both') => {
    if (!openParagraphTag) return
    let body = paraSegmentBuf.join('')
    paraSegmentBuf = []
    if (isEmptyRichFragment(body)) {
      if (!hasSeenListInsideParagraph && /<br\b/i.test(body)) {
        out.push(`${openParagraphTag}<br /></p>`)
      }
      return
    }
    if (trimMode === 'trailing' || trimMode === 'both') {
      body = body.replace(/(?:\s|&nbsp;|&#160;|<br\s*\/?>)+$/gi, '')
    }
    if (trimMode === 'leading' || trimMode === 'both') {
      body = body.replace(/^(?:\s|&nbsp;|&#160;|<br\s*\/?>)+/gi, '')
    }
    if (!isEmptyRichFragment(body)) {
      out.push(`${openParagraphTag}${body}</p>`)
    }
  }

  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(html)) !== null) {
    const token = match[0]
    if (token.startsWith('<')) {
      const tagMatch = token.match(/^<(\/)?([a-z0-9]+)\b/i)
      const isClose = Boolean(tagMatch?.[1])
      const tag = (tagMatch?.[2] || '').toLowerCase()

      if (listDepth > 0) {
        if ((tag === 'ol' || tag === 'ul') && !isClose) {
          listDepth += 1
        } else if ((tag === 'ol' || tag === 'ul') && isClose) {
          listDepth = Math.max(0, listDepth - 1)
        }
        out.push(token)
        continue
      }

      if (tag === 'p' && !isClose) {
        if (openParagraphTag) {
          flushParagraphSegment('both')
        }
        openParagraphTag = token
        paraSegmentBuf = []
        hasSeenListInsideParagraph = false
        continue
      }

      if (tag === 'p' && isClose) {
        if (openParagraphTag) {
          flushParagraphSegment(hasSeenListInsideParagraph ? 'leading' : 'both')
          openParagraphTag = null
          hasSeenListInsideParagraph = false
        }
        continue
      }

      if ((tag === 'ol' || tag === 'ul') && !isClose) {
        if (openParagraphTag) {
          flushParagraphSegment('trailing')
          hasSeenListInsideParagraph = true
        }
        listDepth += 1
        out.push(token)
        continue
      }
    }

    if (listDepth === 0 && openParagraphTag) {
      paraSegmentBuf.push(token)
    } else {
      out.push(token)
    }
  }

  if (openParagraphTag) {
    flushParagraphSegment(hasSeenListInsideParagraph ? 'leading' : 'both')
  }

  return out.join('')
}

function stripListAdjacentSpacers(html: string): string {
  // Remove non-list completely empty paragraphs anywhere (`<p></p>`, `<p>&nbsp;</p>` without `<br>`)
  let result = html.replace(
    /<p\b[^>]*>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li)|<br)\b)[\s\S])*?)<\/p>/gi,
    (full, inner) => (isEmptyRichFragment(inner) ? '' : full)
  )

  // Iteratively collapse spacer `<p><br /></p>` or bare `<br />` directly before or after any `<ul>` / `<ol>`
  let prev = ''
  while (result !== prev) {
    prev = result
    result = result
      .replace(/(<\/(?:ol|ul)>)(?:\s|&nbsp;|&#160;|<br\s*\/?>)+/gi, '$1')
      .replace(
        /(<\/(?:ol|ul)>)\s*<p\b[^>]*>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li))\b)[\s\S])*?)<\/p>/gi,
        (full, closeTag, paraInner) => (isEmptyRichFragment(paraInner) ? closeTag : full)
      )
      .replace(/(?:\s|&nbsp;|&#160;|<br\s*\/?>)+(<(?:ol|ul)\b)/gi, '$1')
      .replace(
        /<p\b[^>]*>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li))\b)[\s\S])*?)<\/p>\s*(<(?:ol|ul)\b)/gi,
        (full, paraInner, openTag) => (isEmptyRichFragment(paraInner) ? openTag : full)
      )
  }

  return result
}

function mergeStyleStrings(primaryAttrs: string, fallbackAttrs: string): string {
  const extractAlign = (attrs: string) => {
    const m = attrs.match(/style\s*=\s*"([^"]*)"/i)
    return m ? m[1] : ''
  }
  const primaryStyle = extractAlign(primaryAttrs)
  const fallbackStyle = extractAlign(fallbackAttrs)
  if (!primaryStyle) return fallbackAttrs
  if (!fallbackStyle) return primaryAttrs
  const merged = `${fallbackStyle.replace(/;\s*$/, '')}; ${primaryStyle}`
  return ` style="${merged}"`
}

function cleanListItemContents(html: string): string {
  let result = html
  let prev = ''
  while (result !== prev) {
    prev = result
    // Strip empty spacer `<p>` inside list items before `</li>`, after `<li>`, or before nested lists
    result = result
      .replace(/(<li\b[^>]*>)(?:\s|&nbsp;|&#160;|<br\s*\/?>)+/gi, '$1')
      .replace(
        /(<li\b[^>]*>)\s*<p\b[^>]*>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li))\b)[\s\S])*?)<\/p>/gi,
        (full, liOpen, paraInner) => (isEmptyRichFragment(paraInner) ? liOpen : full)
      )
      .replace(/(?:\s|&nbsp;|&#160;|<br\s*\/?>)+(<\/li>|<(?:ul|ol)\b)/gi, '$1')
      .replace(
        /<p\b[^>]*>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li))\b)[\s\S])*?)<\/p>\s*(<\/li>|<(?:ul|ol)\b)/gi,
        (full, paraInner, tail) => (isEmptyRichFragment(paraInner) ? tail : full)
      )
  }

  // Unwrap single-paragraph `<p>` inside `<li>` so `<p>` vertical margins never double item spacing
  result = result.replace(
    /<li([^>]*)><p([^>]*)>((?:(?!(?:<\/?p|<\/?(?:ul|ol|li))\b)[\s\S])*)<\/p>(\s*(?:<(?:ul|ol)\b|<\/li>))/gi,
    (_full, liAttrs: string, pAttrs: string, inner: string, tail: string) => {
      const mergedAttrs = liAttrs.trim() && pAttrs.trim()
        ? mergeStyleStrings(liAttrs, pAttrs)
        : liAttrs.trim()
          ? liAttrs
          : pAttrs
      return `<li${mergedAttrs}>${inner.trim()}${tail}`
    }
  )

  return result
}

function mergeContinuingOrderedLists(html: string): string {
  const tokenRe = /<\/?(?:ol|ul|li)\b[^>]*>/gi
  const out: string[] = []
  const listStack: Array<{
    tag: 'ol' | 'ul'
    attrs: string
    listType: OrderedListStyleType
    start: number
    topLiCount: number
  }> = []

  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(html)) !== null) {
    const token = match[0]
    const idx = match.index
    if (idx > cursor) {
      out.push(html.slice(cursor, idx))
    }
    cursor = idx + token.length

    const parsed = token.match(/^<(\/)?(ol|ul|li)\b([^>]*)>$/i)
    if (!parsed) {
      out.push(token)
      continue
    }
    const isClose = Boolean(parsed[1])
    const tag = parsed[2].toLowerCase() as 'ol' | 'ul' | 'li'
    const attrs = parsed[3] || ''

    if (tag === 'li') {
      if (!isClose && listStack.length > 0) {
        listStack[listStack.length - 1].topLiCount += 1
      }
      out.push(token)
      continue
    }

    if (!isClose) {
      const olInfo = tag === 'ol' ? extractOlAttributes(attrs) : { listType: '1' as OrderedListStyleType, start: 1 }
      listStack.push({
        tag,
        attrs,
        listType: olInfo.listType,
        start: olInfo.start,
        topLiCount: 0,
      })
      out.push(token)
      continue
    }

    // Closing </ol> or </ul>
    const top = listStack[listStack.length - 1]
    if (tag === 'ol' && top && top.tag === 'ol') {
      const rest = html.slice(cursor)
      const nextOlMatch = rest.match(/^\s*<ol\b([^>]*)>/i)
      if (nextOlMatch) {
        const nextAttrs = nextOlMatch[1] || ''
        const hasExplicitStart = /\bstart\s*=/i.test(nextAttrs)
        const nextInfo = extractOlAttributes(nextAttrs)
        const prevLayoutKey = buildSafeBlockAttributes(extractSafeBlockLayout(top.attrs))
        const nextLayoutKey = buildSafeBlockAttributes(extractSafeBlockLayout(nextAttrs))
        const layoutCompatible = !nextLayoutKey || prevLayoutKey === nextLayoutKey

        if (
          hasExplicitStart &&
          nextInfo.listType === top.listType &&
          nextInfo.start === top.start + top.topLiCount &&
          layoutCompatible
        ) {
          // Stitch continuing <ol> items directly into the open list
          cursor += nextOlMatch[0].length
          tokenRe.lastIndex = cursor
          continue
        }
      }
    }

    if (listStack.length > 0) {
      listStack.pop()
    }
    out.push(token)
  }

  if (cursor < html.length) {
    out.push(html.slice(cursor))
  }

  return out.join('')
}

function cleanRichListHtml(html: string): string {
  const unwrapped = unwrapListsFromParagraphs(html)
  const despaced = stripListAdjacentSpacers(unwrapped)
  const cleanedItems = cleanListItemContents(despaced)
  return mergeContinuingOrderedLists(cleanedItems)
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

  // CSS list-style-type wins over default type="1" when pasted or mutated via style
  if (/list-style-type\s*:\s*(?:upper-alpha|upper-latin)/.test(styleVal)) {
    return { listType: 'A', hasExplicitType: true, hasStyle: true, start }
  }
  if (/list-style-type\s*:\s*(?:lower-alpha|lower-latin)/.test(styleVal)) {
    return { listType: 'a', hasExplicitType: true, hasStyle: true, start }
  }
  if (/list-style-type\s*:\s*(?:lower-roman|upper-roman)/.test(styleVal)) {
    return { listType: 'i', hasExplicitType: true, hasStyle: true, start }
  }

  if (explicitTypeRaw === 'A' || explicitTypeRaw === 'a' || explicitTypeRaw === 'i' || explicitTypeRaw === 'I') {
    const mappedType: OrderedListStyleType = explicitTypeRaw === 'I' ? 'i' : explicitTypeRaw
    return { listType: mappedType, hasExplicitType: true, hasStyle: hasListStyleProp, start }
  }

  if (/list-style-type\s*:\s*decimal/.test(styleVal)) {
    return { listType: '1', hasExplicitType: true, hasStyle: true, start }
  }
  if (explicitTypeRaw === '1') {
    return { listType: '1', hasExplicitType: true, hasStyle: hasListStyleProp, start }
  }

  return { listType: '1', hasExplicitType: false, hasStyle: false, start }
}

interface SafeBlockLayout {
  textAlign?: RichTextAlign
  marginLeft?: string
  paddingLeft?: string
  dataIndent?: number
  indentLevel: number
}

function clampCssLength(rawVal: string, maxPx = 240, maxRem = 15): { css: string; levels: number } | null {
  const m = rawVal.trim().match(/^(\d+(?:\.\d+)?)\s*(px|rem|em)$/i)
  if (!m) return null
  const num = Number(m[1])
  const unit = m[2].toLowerCase()
  if (!Number.isFinite(num) || num <= 0) return null
  if (unit === 'px') {
    const clamped = Math.min(maxPx, Math.round(num))
    return { css: `${clamped}px`, levels: Math.min(6, Math.max(0, Math.round(clamped / 24))) }
  }
  const clamped = Math.min(maxRem, Math.round(num * 100) / 100)
  return { css: `${clamped}${unit}`, levels: Math.min(6, Math.max(0, Math.round(clamped / 1.5))) }
}

function extractSafeBlockLayout(attrs: string): SafeBlockLayout {
  let textAlign: RichTextAlign | undefined
  let marginLeft: string | undefined
  let paddingLeft: string | undefined
  let dataIndent: number | undefined
  let styleLevels = 0

  const styleMatch = attrs.match(/style\s*=\s*["']([^"']*)["']/i)
  const styleVal = styleMatch?.[1] || ''

  const textAlignMatch = styleVal.match(/text-align\s*:\s*(left|center|right|justify)\b/i)
  if (textAlignMatch) {
    textAlign = textAlignMatch[1].toLowerCase() as RichTextAlign
  } else {
    const alignAttrMatch = attrs.match(/\balign\s*=\s*(?:"(left|center|right|justify)"|'(left|center|right|justify)'|(left|center|right|justify))/i)
    const rawAlign = alignAttrMatch?.[1] || alignAttrMatch?.[2] || alignAttrMatch?.[3]
    if (rawAlign) {
      textAlign = rawAlign.toLowerCase() as RichTextAlign
    }
  }

  const mlMatch = styleVal.match(/margin-left\s*:\s*([^;]+)/i)
  if (mlMatch) {
    const parsed = clampCssLength(mlMatch[1])
    if (parsed) {
      marginLeft = parsed.css
      styleLevels = Math.max(styleLevels, parsed.levels)
    }
  }

  const plMatch = styleVal.match(/padding-left\s*:\s*([^;]+)/i)
  if (plMatch) {
    const parsed = clampCssLength(plMatch[1])
    if (parsed) {
      paddingLeft = parsed.css
      styleLevels = Math.max(styleLevels, parsed.levels)
    }
  }

  const indentMatch = attrs.match(/\bdata-indent\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i)
  if (indentMatch) {
    const rawIndent = Number(indentMatch[1] || indentMatch[2] || indentMatch[3])
    if (Number.isInteger(rawIndent) && rawIndent > 0) {
      dataIndent = Math.min(6, rawIndent)
    }
  }

  const indentLevel = dataIndent ?? styleLevels
  return { textAlign, marginLeft, paddingLeft, dataIndent, indentLevel }
}

function buildSafeBlockAttributes(
  layout: SafeBlockLayout,
  extraStyles: string[] = [],
  extraAttrs: string[] = []
): string {
  const styleParts = [...extraStyles]
  if (layout.textAlign) styleParts.push(`text-align: ${layout.textAlign}`)
  if (layout.marginLeft) styleParts.push(`margin-left: ${layout.marginLeft}`)
  if (layout.paddingLeft) styleParts.push(`padding-left: ${layout.paddingLeft}`)

  const attrParts = [...extraAttrs]
  if (layout.dataIndent && layout.dataIndent > 0) {
    attrParts.push(`data-indent="${layout.dataIndent}"`)
  }
  if (styleParts.length > 0) {
    attrParts.push(`style="${styleParts.join('; ')};"`)
  }
  return attrParts.length > 0 ? ` ${attrParts.join(' ')}` : ''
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
    'h4',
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
      if (isClosing) return '</p>'
      const layout = extractSafeBlockLayout(attrs)
      return `<p${buildSafeBlockAttributes(layout)}>`
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      if (isClosing) return '</b></p>'
      const layout = extractSafeBlockLayout(attrs)
      return `<p${buildSafeBlockAttributes(layout)}><b>`
    }

    if (tag === 'ol') {
      if (isClosing) return '</ol>'
      const { listType, start } = extractOlAttributes(attrs)
      const layout = extractSafeBlockLayout(attrs)
      const extraAttrs: string[] = [`type="${listType}"`]
      const extraStyles: string[] = [`list-style-type: ${ORDERED_LIST_STYLE_CSS[listType]}`]
      if (start > 1) {
        extraAttrs.push(`start="${start}"`)
      }
      return `<ol${buildSafeBlockAttributes(layout, extraStyles, extraAttrs)}>`
    }

    if (tag === 'p' || tag === 'li' || tag === 'ul') {
      if (isClosing) return `</${tag}>`
      const layout = extractSafeBlockLayout(attrs)
      return `<${tag}${buildSafeBlockAttributes(layout)}>`
    }

    // Strip all attributes from inline tags (<b>, <strong>, <i>, <em>, <u>)
    return isClosing ? `</${tag}>` : `<${tag}>`
  })

  return cleanRichListHtml(cleaned).trim()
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
      .replace(/<\/(p|div|li|h1|h2|h3|h4)>/gi, '\n')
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
  | {
      type: 'paragraph'
      segments: PdfTextSegment[]
      indentLevel?: number
      textAlign?: RichTextAlign
      isHeading?: boolean
    }
  | { type: 'bullet_item'; segments: PdfTextSegment[]; indentLevel?: number; textAlign?: RichTextAlign }
  | {
      type: 'ordered_item'
      index: number
      listType: OrderedListStyleType
      segments: PdfTextSegment[]
      indentLevel?: number
      textAlign?: RichTextAlign
    }

function extractDirectLiContents(listInnerHtml: string): string[] {
  const items: string[] = []
  let cursor = 0
  const openChildRegex = /<(li|ul|ol)\b[^>]*>/gi
  while (cursor < listInnerHtml.length) {
    openChildRegex.lastIndex = cursor
    const match = openChildRegex.exec(listInnerHtml)
    if (!match) break
    const childTag = match[1].toLowerCase() as 'li' | 'ul' | 'ol'
    const contentStart = match.index + match[0].length
    const closeEnd = findMatchingClosingTagEnd(listInnerHtml, contentStart, childTag)
    if (childTag === 'li') {
      const inner = listInnerHtml.slice(contentStart, closeEnd).replace(/<\/li>\s*$/i, '').trim()
      items.push(inner)
    }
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
  out: PdfRichBlock[],
  listAlign?: RichTextAlign
) {
  let cursor = 0
  let itemIdx = 0
  const openChildRegex = /<(li|ul|ol)(?:\s+([^>]*))?>/gi

  while (cursor < innerHtml.length) {
    openChildRegex.lastIndex = cursor
    const match = openChildRegex.exec(innerHtml)
    if (!match) break

    const childTag = match[1].toLowerCase() as 'li' | 'ul' | 'ol'
    const childAttrs = match[2] || ''
    const contentStart = match.index + match[0].length
    const closeEnd = findMatchingClosingTagEnd(innerHtml, contentStart, childTag)

    // Direct nested sibling <ul>/<ol> directly inside a parent list -> indentLevel + 1
    if (childTag === 'ul' || childTag === 'ol') {
      const childLayout = extractSafeBlockLayout(childAttrs)
      const childInner = innerHtml
        .slice(contentStart, closeEnd)
        .replace(new RegExp(`</${childTag}>\\s*$`, 'i'), '')
      if (childTag === 'ul') {
        extractListBlocks(
          'ul',
          1,
          '1',
          childInner,
          Math.max(indentLevel + 1, childLayout.indentLevel),
          out,
          childLayout.textAlign ?? listAlign
        )
      } else {
        const meta = extractOlAttributes(childAttrs)
        extractListBlocks(
          'ol',
          meta.start,
          meta.listType,
          childInner,
          Math.max(indentLevel + 1, childLayout.indentLevel),
          out,
          childLayout.textAlign ?? listAlign
        )
      }
      cursor = closeEnd
      continue
    }

    // Standard <li> item
    const liInner = innerHtml.slice(contentStart, closeEnd).replace(/<\/li>\s*$/i, '').trim()
    const liLayout = extractSafeBlockLayout(childAttrs)
    const effectiveIndent = Math.min(6, Math.max(indentLevel, liLayout.indentLevel))
    const effectiveAlign = liLayout.textAlign ?? listAlign

    const nestedRegex = /<(ul|ol)(?:\s+([^>]*))?>/gi
    let liCursor = 0
    const textParts: string[] = []
    const nestedLists: Array<{ tag: 'ul' | 'ol'; attrs: string; inner: string }> = []

    while (liCursor < liInner.length) {
      nestedRegex.lastIndex = liCursor
      const nMatch = nestedRegex.exec(liInner)
      if (!nMatch) break
      const before = liInner.slice(liCursor, nMatch.index).trim()
      if (before) textParts.push(before)
      const nestedTag = nMatch[1].toLowerCase() as 'ul' | 'ol'
      const nestedAttrs = nMatch[2] || ''
      const nContentStart = nMatch.index + nMatch[0].length
      const nCloseEnd = findMatchingClosingTagEnd(liInner, nContentStart, nestedTag)
      const nInner = liInner
        .slice(nContentStart, nCloseEnd)
        .replace(new RegExp(`</${nestedTag}>\\s*$`, 'i'), '')
      nestedLists.push({ tag: nestedTag, attrs: nestedAttrs, inner: nInner })
      liCursor = nCloseEnd
    }

    const trailing = liInner.slice(liCursor).trim()
    if (trailing) textParts.push(trailing)

    const ownContent = textParts
      .join(' ')
      .replace(/<\/p>\s*<p[^>]*>/gi, '<br />')
      .replace(/^<p[^>]*>|<\/p>$/gi, '')
      .trim()
    const segments = parseInlineFragmentToPdfSegments(ownContent)
    if (segments.length > 0) {
      if (listTag === 'ul') {
        out.push({
          type: 'bullet_item',
          segments,
          indentLevel: effectiveIndent,
          textAlign: effectiveAlign,
        })
      } else {
        out.push({
          type: 'ordered_item',
          index: olStartNum + itemIdx,
          listType: olType,
          segments,
          indentLevel: effectiveIndent,
          textAlign: effectiveAlign,
        })
      }
      itemIdx++
    } else if (nestedLists.length === 0) {
      itemIdx++
    }

    for (const child of nestedLists) {
      const childLayout = extractSafeBlockLayout(child.attrs)
      const nextIndent = Math.min(6, Math.max(effectiveIndent + 1, childLayout.indentLevel))
      if (child.tag === 'ul') {
        extractListBlocks('ul', 1, '1', child.inner, nextIndent, out, childLayout.textAlign ?? effectiveAlign)
      } else {
        const meta = extractOlAttributes(child.attrs)
        extractListBlocks(
          'ol',
          meta.start,
          meta.listType,
          child.inner,
          nextIndent,
          out,
          childLayout.textAlign ?? effectiveAlign
        )
      }
    }

    cursor = closeEnd
  }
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

    const ulOpenMatch = trimmed.match(/^<ul(?:\s+([^>]*))?>/i)
    if (ulOpenMatch) {
      const ulLayout = extractSafeBlockLayout(ulOpenMatch[1] || '')
      const inner = trimmed.replace(/^<ul[^>]*>|<\/ul>$/gi, '')
      extractListBlocks('ul', 1, '1', inner, ulLayout.indentLevel, results, ulLayout.textAlign)
      continue
    }

    const olOpenMatch = trimmed.match(/^<ol(?:\s+([^>]*))?>/i)
    if (olOpenMatch) {
      const olAttrs = olOpenMatch[1] || ''
      const olMeta = extractOlAttributes(olAttrs)
      const olLayout = extractSafeBlockLayout(olAttrs)
      const inner = trimmed.replace(/^<ol[^>]*>|<\/ol>$/gi, '')
      extractListBlocks(
        'ol',
        olMeta.start,
        olMeta.listType,
        inner,
        olLayout.indentLevel,
        results,
        olLayout.textAlign
      )
      continue
    }

    const isHeadingBlock = /^<h[1-4]\b/i.test(trimmed)
    const paraOpenMatch = trimmed.match(/^<(?:h[1-4]|p|div)(?:\s+([^>]*))?>/i)
    const paraLayout = extractSafeBlockLayout(paraOpenMatch?.[1] || '')
    const innerPara = trimmed.replace(/^<(?:h[1-4]|p|div)[^>]*>|<\/(?:h[1-4]|p|div)>$/gi, '')
    const segments = parseInlineFragmentToPdfSegments(innerPara)
    if (segments.length > 0) {
      results.push({
        type: 'paragraph',
        segments,
        indentLevel: paraLayout.indentLevel || undefined,
        textAlign: paraLayout.textAlign,
        ...(isHeadingBlock ? { isHeading: true } : {}),
      })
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
