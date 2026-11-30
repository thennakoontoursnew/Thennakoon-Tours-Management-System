/**
 * Shared Rich Text utilities for Legal Agreement & Extension Letter Templates.
 * Supports safe sanitized HTML (<b>, <strong>, <i>, <em>, <u>, <ul>, <ol>, <li>, <p>, <br>, <span>),
 * backward-compatible Markdown/plain-text normalization, {{merge_tags}}, and jsPDF token extraction.
 */

const ALLOWED_HTML_TAG_REGEX =
  /<\/?(?:b|strong|i|em|u|ul|ol|li|p|br|div|span|h1|h2|h3)\b[^>]*>/i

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
      const startMatch = attrs.match(/\bstart\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i)
      const rawStart = startMatch ? Number(startMatch[1] || startMatch[2] || startMatch[3]) : NaN
      if (Number.isInteger(rawStart) && rawStart > 1) {
        return `<ol start="${rawStart}">`
      }
      return '<ol>'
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
  const topBlockRegex = /<(p|ul|ol)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi
  let match: RegExpExecArray | null

  while ((match = topBlockRegex.exec(sanitized)) !== null) {
    const preceding = sanitized.slice(cursor, match.index).trim()
    if (preceding) {
      preceding
        .split(/(?:<br\s*\/?>\s*){2,}|\n\n+/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .forEach((chunk) => blocks.push(chunk))
    }
    blocks.push(match[0].trim())
    cursor = match.index + match[0].length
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
  | { type: 'paragraph'; segments: PdfTextSegment[] }
  | { type: 'bullet_item'; segments: PdfTextSegment[] }
  | { type: 'ordered_item'; index: number; segments: PdfTextSegment[] }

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

    const decoded = decodeHtmlEntities(token.replace(/<[^>]+>/g, ''))
    if (decoded.length > 0) {
      segments.push({
        text: decoded,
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
      const liMatches = inner.match(/<li>[\s\S]*?<\/li>/gi) || []
      for (const li of liMatches) {
        const liContent = li.replace(/^<li>|<\/li>$/gi, '').trim()
        const segments = parseInlineFragmentToPdfSegments(liContent)
        if (segments.length > 0) {
          results.push({ type: 'bullet_item', segments })
        }
      }
      continue
    }

    const olStartMatch = trimmed.match(/^<ol(?:\s+start\s*=\s*["']?(\d+)["']?)?\s*>/i)
    if (olStartMatch) {
      const rawStart = olStartMatch[1] ? Number(olStartMatch[1]) : 1
      const startNum = Number.isInteger(rawStart) && rawStart > 0 ? rawStart : 1
      const inner = trimmed.replace(/^<ol[^>]*>|<\/ol>$/gi, '')
      const liMatches = inner.match(/<li>[\s\S]*?<\/li>/gi) || []
      liMatches.forEach((li, idx) => {
        const liContent = li.replace(/^<li>|<\/li>$/gi, '').trim()
        const segments = parseInlineFragmentToPdfSegments(liContent)
        if (segments.length > 0) {
          results.push({ type: 'ordered_item', index: startNum + idx, segments })
        }
      })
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
 * Computes the next sequential ordered list number following any <ol> blocks
 * present in an HTML string (or list of preceding HTML strings).
 */
export function getNextOrderedListStart(
  precedingHtmlList: Array<string | null | undefined>,
  fallbackStart: number = 1
): number {
  let nextNum = Math.max(1, fallbackStart)
  let foundAnyOl = false

  for (const rawHtml of precedingHtmlList) {
    if (!rawHtml || !containsHtmlFormatting(rawHtml)) continue
    const blocks = splitRichContentBlocks(rawHtml)
    for (const block of blocks) {
      const olMatch = block.trim().match(/^<ol(?:\s+start\s*=\s*["']?(\d+)["']?)?\s*>/i)
      if (!olMatch) continue
      foundAnyOl = true
      const rawStart = olMatch[1] ? Number(olMatch[1]) : 1
      const startNum = Number.isInteger(rawStart) && rawStart > 0 ? rawStart : 1
      const liCount = (block.match(/<li\b/gi) || []).length
      nextNum = startNum + Math.max(0, liCount)
    }
  }

  return foundAnyOl ? nextNum : Math.max(1, fallbackStart)
}
