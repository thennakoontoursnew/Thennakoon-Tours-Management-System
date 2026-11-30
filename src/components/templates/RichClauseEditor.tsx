'use client'

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  RemoveFormatting,
} from 'lucide-react'
import {
  ORDERED_LIST_STYLE_CSS,
  normalizeOrderedListType,
  normalizePlainTextToHtml,
  sanitizeRichHtml,
  stripHtmlToPlainText,
  type OrderedListStyleType,
} from '@/lib/agreements/rich-text-utils'

export interface RichClauseEditorHandle {
  focus: () => void
  insertTextAtCursor: (text: string) => void
}

interface RichClauseEditorProps {
  value: string
  onChange: (nextHtml: string) => void
  onFocus?: () => void
  placeholder?: string
  minHeightClass?: string
  /** Initial sequential number if starting a brand-new ordered list with no prior <ol> in this editor */
  defaultOrderedStart?: number
  /** Optional per-list-style default starting numbers computed across preceding sections */
  defaultOrderedStartByType?: Partial<Record<OrderedListStyleType, number>>
}

const ORDERED_LIST_STYLES: Array<{
  type: OrderedListStyleType
  label: string
  title: string
}> = [
  { type: '1', label: '1, 2', title: 'Decimal Numbers (1., 2., 3.)' },
  { type: 'A', label: 'A, B', title: 'Uppercase Letters (A., B., C.)' },
  { type: 'a', label: 'a, b', title: 'Lowercase Letters (a., b., c.)' },
  { type: 'i', label: 'i, ii', title: 'Lowercase Roman Numerals (i., ii., iii.)' },
]

interface ActiveFormatState {
  bold: boolean
  italic: boolean
  underline: boolean
  unorderedList: boolean
  orderedList: boolean
  olStart: number | null
  olType: OrderedListStyleType
}

const DEFAULT_ACTIVE_STATE: ActiveFormatState = {
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
  olStart: null,
  olType: '1',
}

function findAncestorElement<T extends HTMLElement>(
  node: Node | null,
  root: HTMLElement | null,
  tagName: 'OL' | 'UL' | 'LI'
): T | null {
  if (!node || !root) return null
  let cur: Node | null = node
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE && cur.nodeName === tagName) {
      return cur as T
    }
    cur = cur.parentNode
  }
  return null
}

function findAncestorOrderedList(node: Node | null, root: HTMLElement | null): HTMLOListElement | null {
  return findAncestorElement<HTMLOListElement>(node, root, 'OL')
}

function findAncestorUnorderedList(node: Node | null, root: HTMLElement | null): HTMLUListElement | null {
  return findAncestorElement<HTMLUListElement>(node, root, 'UL')
}

function findAncestorListItem(node: Node | null, root: HTMLElement | null): HTMLLIElement | null {
  return findAncestorElement<HTMLLIElement>(node, root, 'LI')
}

function detectOrderedListElementType(ol: HTMLOListElement): OrderedListStyleType {
  const rawAttr = ol.getAttribute('type')
  if (rawAttr === 'A' || rawAttr === 'a' || rawAttr === 'i' || rawAttr === '1') {
    return rawAttr
  }
  if (ol.style?.listStyleType) {
    return normalizeOrderedListType(ol.style.listStyleType)
  }
  return '1'
}

function findOrderedListAtSelection(root: HTMLElement, sel: Selection | null): HTMLOListElement | null {
  if (!sel) return null
  const fromAnchor = findAncestorOrderedList(sel.anchorNode, root)
  if (fromAnchor) return fromAnchor
  const fromFocus = findAncestorOrderedList(sel.focusNode, root)
  if (fromFocus) return fromFocus
  if (sel.rangeCount > 0) {
    const r = sel.getRangeAt(0)
    const fromCommon = findAncestorOrderedList(r.commonAncestorContainer, root)
    if (fromCommon) return fromCommon
    if (r.startContainer === root) {
      const candidateAfter = root.childNodes[r.startOffset] || null
      if (candidateAfter?.nodeName === 'OL') return candidateAfter as HTMLOListElement
      const candidateBefore = root.childNodes[Math.max(0, r.startOffset - 1)] || null
      if (candidateBefore?.nodeName === 'OL') return candidateBefore as HTMLOListElement
    }
  }
  return null
}

function findDirectChildOfRoot(node: Node, root: HTMLElement): Node | null {
  let cur: Node | null = node
  while (cur && cur.parentNode !== root) {
    cur = cur.parentNode
  }
  return cur
}

function computeNextOrderedStartForCursor(
  root: HTMLElement,
  range: Range | null,
  fallbackStart: number,
  targetType: OrderedListStyleType,
  excludeOl: HTMLOListElement | null = null
): number {
  const allOls = Array.from(root.querySelectorAll('ol'))
  let nextNum = Math.max(1, fallbackStart)

  const cursorParentOl = excludeOl
    ? findAncestorOrderedList(excludeOl.parentNode, root)
    : range
    ? findAncestorOrderedList(range.commonAncestorContainer, root)
    : null
  const cursorParentLi = cursorParentOl
    ? findAncestorListItem((excludeOl || range?.commonAncestorContainer || null)?.parentNode ?? null, root)
    : null

  for (const existingOl of allOls) {
    if (
      excludeOl &&
      (existingOl === excludeOl || existingOl.contains(excludeOl) || excludeOl.contains(existingOl))
    ) {
      continue
    }

    if (detectOrderedListElementType(existingOl) !== targetType) {
      continue
    }

    // Scope matches: top-level lists continue other top-level lists; nested lists stay scoped inside the same <li>
    const existingParentOl = findAncestorOrderedList(existingOl.parentNode, root)
    if (cursorParentOl !== existingParentOl) continue
    if (cursorParentOl) {
      const existingParentLi = findAncestorListItem(existingOl.parentNode, root)
      if (existingParentLi !== cursorParentLi) continue
    }

    let isPreceding = false

    if (!range) {
      isPreceding = true
    } else if (existingOl.contains(range.startContainer)) {
      isPreceding = false
    } else if (range.startContainer === root) {
      const topNode = findDirectChildOfRoot(existingOl, root)
      if (topNode) {
        const idx = Array.prototype.indexOf.call(root.childNodes, topNode)
        isPreceding = idx !== -1 && idx < range.startOffset
      }
    } else {
      const pos = range.startContainer.compareDocumentPosition(existingOl)
      isPreceding = Boolean(pos & Node.DOCUMENT_POSITION_PRECEDING)
    }

    if (isPreceding) {
      const olStartRaw = Number(existingOl.getAttribute('start') || '1')
      const olStart = Number.isInteger(olStartRaw) && olStartRaw > 0 ? olStartRaw : 1
      const liCount = Array.from(existingOl.children).filter((child) => child.nodeName === 'LI').length
      nextNum = olStart + Math.max(0, liCount)
    }
  }

  return Math.max(1, nextNum)
}

export const RichClauseEditor = forwardRef<RichClauseEditorHandle, RichClauseEditorProps>(
  function RichClauseEditor(
    {
      value,
      onChange,
      onFocus,
      placeholder = 'Write legal clause wording and insert {{merge_tags}} here...',
      minHeightClass = 'min-h-[116px]',
      defaultOrderedStart = 1,
      defaultOrderedStartByType,
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement | null>(null)
    const savedRangeRef = useRef<Range | null>(null)
    const lastEmittedValueRef = useRef<string | null>(null)
    const [selectedOrderedType, setSelectedOrderedType] = useState<OrderedListStyleType>('1')
    const selectedOrderedTypeRef = useRef<OrderedListStyleType>('1')
    const [activeFormats, setActiveFormats] = useState<ActiveFormatState>(DEFAULT_ACTIVE_STATE)
    const [startInputText, setStartInputText] = useState<string>('1')
    const [isEmpty, setIsEmpty] = useState(
      () => stripHtmlToPlainText(value).length === 0 && !/<(?:ul|ol)\b/i.test(value || '')
    )

    const updateSelectedOrderedType = useCallback((nextType: OrderedListStyleType) => {
      selectedOrderedTypeRef.current = nextType
      setSelectedOrderedType(nextType)
    }, [])

    const getFallbackStartForType = useCallback(
      (listType: OrderedListStyleType): number =>
        defaultOrderedStartByType?.[listType] ?? (listType === '1' ? defaultOrderedStart : 1),
      [defaultOrderedStart, defaultOrderedStartByType]
    )

    const isSelectionInsideEditor = useCallback((): boolean => {
      const el = editorRef.current
      if (!el || typeof window === 'undefined') return false
      const sel = window.getSelection()
      if (!sel || sel.rangeCount === 0) return false
      return el.contains(sel.anchorNode)
    }, [])

    const saveSelectionRange = useCallback(() => {
      const el = editorRef.current
      if (!el || typeof window === 'undefined') return
      const sel = window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      if (el.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange()
      }
    }, [])

    const refreshActiveFormats = useCallback(
      (explicitType?: OrderedListStyleType) => {
        const el = editorRef.current
        if (!el || !isSelectionInsideEditor() || typeof document === 'undefined' || typeof window === 'undefined') {
          return
        }
        saveSelectionRange()
        try {
          const sel = window.getSelection()
          const ol = findOrderedListAtSelection(el, sel)
          const orderedActive = Boolean(ol) || Boolean(document.queryCommandState('insertOrderedList'))
          const detectedStart = ol
            ? Math.max(1, Number(ol.getAttribute('start') || '1') || 1)
            : orderedActive
            ? 1
            : null
          const detectedType =
            explicitType ?? (ol ? detectOrderedListElementType(ol) : selectedOrderedTypeRef.current)

          if (ol && !explicitType && detectedType !== selectedOrderedTypeRef.current) {
            selectedOrderedTypeRef.current = detectedType
            setSelectedOrderedType(detectedType)
          }

          setActiveFormats({
            bold: Boolean(document.queryCommandState('bold')),
            italic: Boolean(document.queryCommandState('italic')),
            underline: Boolean(document.queryCommandState('underline')),
            unorderedList: Boolean(document.queryCommandState('insertUnorderedList')),
            orderedList: orderedActive,
            olStart: detectedStart,
            olType: detectedType,
          })
          if (detectedStart !== null) {
            setStartInputText(String(detectedStart))
          }
        } catch {
          // Ignore browser selection edge cases
        }
      },
      [isSelectionInsideEditor, saveSelectionRange]
    )

    // Sync initial or externally reset/duplicated content into contentEditable DOM
    useEffect(() => {
      const el = editorRef.current
      if (!el) return
      if (lastEmittedValueRef.current === value) return

      const htmlToRender = normalizePlainTextToHtml(value)
      if (el.innerHTML !== htmlToRender) {
        el.innerHTML = htmlToRender
      }
      lastEmittedValueRef.current = value
      savedRangeRef.current = null
      queueMicrotask(() => {
        setIsEmpty(
          stripHtmlToPlainText(htmlToRender).length === 0 && !/<(?:ul|ol)\b/i.test(htmlToRender)
        )
      })
    }, [value])

    // Track browser selection changes when caret moves inside this editor
    useEffect(() => {
      if (typeof document === 'undefined') return
      const handleSelectionChange = () => {
        if (isSelectionInsideEditor()) {
          refreshActiveFormats()
        }
      }
      document.addEventListener('selectionchange', handleSelectionChange)
      return () => {
        document.removeEventListener('selectionchange', handleSelectionChange)
      }
    }, [isSelectionInsideEditor, refreshActiveFormats])

    const emitNormalizedHtml = useCallback(() => {
      const el = editorRef.current
      if (!el) return
      const clean = sanitizeRichHtml(el.innerHTML)
      const plainLen = stripHtmlToPlainText(clean).length
      const hasList = Boolean(el.querySelector('ul, ol'))
      setIsEmpty(plainLen === 0 && !hasList)
      const output = plainLen === 0 ? '' : clean
      lastEmittedValueRef.current = output
      onChange(output)
    }, [onChange])

    const restoreOrCreateEndRange = useCallback((): Range | null => {
      const el = editorRef.current
      if (!el || typeof window === 'undefined' || typeof document === 'undefined') return null
      el.focus()
      const sel = window.getSelection()
      if (!sel) return null

      if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
        const cloned = savedRangeRef.current.cloneRange()
        sel.removeAllRanges()
        sel.addRange(cloned)
        return cloned
      }

      if (sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        return sel.getRangeAt(0)
      }

      const endRange = document.createRange()
      endRange.selectNodeContents(el)
      endRange.collapse(false)
      sel.removeAllRanges()
      sel.addRange(endRange)
      savedRangeRef.current = endRange.cloneRange()
      return endRange
    }, [])

    const runFormatCommand = (command: string) => {
      const el = editorRef.current
      if (!el || typeof document === 'undefined') return
      restoreOrCreateEndRange()
      try {
        document.execCommand(command, false)
      } catch {
        // Fallback no-op if unsupported
      }
      saveSelectionRange()
      refreshActiveFormats()
      emitNormalizedHtml()
    }

    const applyOlAttributes = (
      ol: HTMLOListElement,
      listType: OrderedListStyleType,
      startNum: number
    ) => {
      ol.setAttribute('type', listType)
      ol.style.listStyleType = ORDERED_LIST_STYLE_CSS[listType]
      if (startNum > 1) {
        ol.setAttribute('start', String(startNum))
      } else {
        ol.removeAttribute('start')
      }
    }

    const applyOrderedStyleAtSelection = (nextType: OrderedListStyleType, range: Range | null) => {
      const el = editorRef.current
      if (!el || typeof document === 'undefined' || typeof window === 'undefined') return

      const sel = window.getSelection()
      const existingOl =
        (range && findAncestorOrderedList(range.commonAncestorContainer, el)) ||
        findOrderedListAtSelection(el, sel)

      if (existingOl) {
        const nextSeqStart = computeNextOrderedStartForCursor(
          el,
          range,
          getFallbackStartForType(nextType),
          nextType,
          existingOl
        )
        applyOlAttributes(existingOl, nextType, nextSeqStart)
        setStartInputText(String(nextSeqStart))
        return
      }

      const existingUl =
        (range && findAncestorUnorderedList(range.commonAncestorContainer, el)) ||
        findAncestorUnorderedList(sel?.anchorNode || null, el)

      if (existingUl) {
        const activeRange =
          sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : range?.cloneRange() || null
        const ol = document.createElement('ol')
        while (existingUl.firstChild) {
          ol.appendChild(existingUl.firstChild)
        }
        existingUl.parentNode?.replaceChild(ol, existingUl)

        if (sel && activeRange) {
          try {
            sel.removeAllRanges()
            sel.addRange(activeRange)
          } catch {
            // Caret fallback below
          }
        }
        if (sel && (!sel.rangeCount || !ol.contains(sel.anchorNode))) {
          const firstLi = ol.querySelector('li')
          if (firstLi) {
            const fallbackRange = document.createRange()
            fallbackRange.selectNodeContents(firstLi)
            fallbackRange.collapse(false)
            sel.removeAllRanges()
            sel.addRange(fallbackRange)
          }
        }

        const nextSeqStart = computeNextOrderedStartForCursor(
          el,
          sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null,
          getFallbackStartForType(nextType),
          nextType,
          ol
        )
        applyOlAttributes(ol, nextType, nextSeqStart)
        setStartInputText(String(nextSeqStart))
        return
      }

      const nextSeqStart = computeNextOrderedStartForCursor(
        el,
        range,
        getFallbackStartForType(nextType),
        nextType,
        null
      )
      const olsBefore = new Set(Array.from(el.querySelectorAll('ol')))

      try {
        document.execCommand('insertOrderedList', false)
      } catch {
        // Ignore browser fallback
      }

      const selAfter = window.getSelection()
      let createdOl =
        findOrderedListAtSelection(el, selAfter) ||
        Array.from(el.querySelectorAll('ol')).find((node) => !olsBefore.has(node)) ||
        null

      if (!createdOl) {
        const fallbackOl = document.createElement('ol')
        const li = document.createElement('li')
        li.appendChild(document.createElement('br'))
        fallbackOl.appendChild(li)
        if (range) {
          range.deleteContents()
          range.insertNode(fallbackOl)
        } else {
          el.appendChild(fallbackOl)
        }
        if (selAfter) {
          const insideRange = document.createRange()
          insideRange.setStart(li, 0)
          insideRange.collapse(true)
          selAfter.removeAllRanges()
          selAfter.addRange(insideRange)
        }
        createdOl = fallbackOl
      }

      applyOlAttributes(createdOl, nextType, nextSeqStart)
      setStartInputText(String(nextSeqStart))
    }

    const handleToggleOrderedList = () => {
      const el = editorRef.current
      if (!el || typeof document === 'undefined' || typeof window === 'undefined') return

      const range = restoreOrCreateEndRange()
      const existingOl =
        (range && findAncestorOrderedList(range.commonAncestorContainer, el)) ||
        findOrderedListAtSelection(el, window.getSelection())

      if (existingOl) {
        try {
          document.execCommand('insertOrderedList', false)
        } catch {
          // Ignore browser fallback
        }
        saveSelectionRange()
        refreshActiveFormats()
        emitNormalizedHtml()
        return
      }

      const targetType = selectedOrderedTypeRef.current
      applyOrderedStyleAtSelection(targetType, range)
      saveSelectionRange()
      refreshActiveFormats(targetType)
      emitNormalizedHtml()
    }

    const handleSelectOrderedStyle = (nextType: OrderedListStyleType) => {
      updateSelectedOrderedType(nextType)
      const el = editorRef.current
      if (!el || typeof document === 'undefined' || typeof window === 'undefined') return

      const range = restoreOrCreateEndRange()
      applyOrderedStyleAtSelection(nextType, range)
      saveSelectionRange()
      refreshActiveFormats(nextType)
      emitNormalizedHtml()
    }

    const applyStartNumberToCurrentOl = (nextNum: number) => {
      const el = editorRef.current
      if (!el) return
      const targetNode =
        savedRangeRef.current?.commonAncestorContainer ||
        window.getSelection()?.anchorNode ||
        null
      const ol = findAncestorOrderedList(targetNode, el)
      if (!ol) return

      const clamped = Math.max(1, Math.floor(nextNum))
      if (clamped > 1) {
        ol.setAttribute('start', String(clamped))
      } else {
        ol.removeAttribute('start')
      }

      setActiveFormats((prev) => ({ ...prev, olStart: clamped }))
      emitNormalizedHtml()
    }

    const handleStartInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const rawVal = e.target.value
      setStartInputText(rawVal)
      const parsed = parseInt(rawVal, 10)
      if (!isNaN(parsed) && parsed >= 1) {
        applyStartNumberToCurrentOl(parsed)
      }
    }

    const handleStartInputBlur = () => {
      const parsed = parseInt(startInputText, 10)
      if (isNaN(parsed) || parsed < 1) {
        const fallback = activeFormats.olStart ?? 1
        setStartInputText(String(fallback))
      }
    }

    const insertHtmlOrTextAtCaret = useCallback(
      (rawFragmentHtml: string, isPlainText: boolean) => {
        const el = editorRef.current
        if (!el || typeof document === 'undefined' || typeof window === 'undefined') return
        const range = restoreOrCreateEndRange()
        if (!range) return

        range.deleteContents()

        let lastInsertedNode: Node | null = null
        if (isPlainText) {
          const textNode = document.createTextNode(rawFragmentHtml)
          range.insertNode(textNode)
          lastInsertedNode = textNode
        } else {
          const template = document.createElement('template')
          template.innerHTML = sanitizeRichHtml(rawFragmentHtml)
          const frag = template.content
          lastInsertedNode = frag.lastChild
          range.insertNode(frag)
        }

        const sel = window.getSelection()
        if (sel && lastInsertedNode) {
          const afterRange = document.createRange()
          afterRange.setStartAfter(lastInsertedNode)
          afterRange.collapse(true)
          sel.removeAllRanges()
          sel.addRange(afterRange)
          savedRangeRef.current = afterRange.cloneRange()
        }

        refreshActiveFormats()
        emitNormalizedHtml()
      },
      [emitNormalizedHtml, refreshActiveFormats, restoreOrCreateEndRange]
    )

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          restoreOrCreateEndRange()
        },
        insertTextAtCursor: (text: string) => {
          insertHtmlOrTextAtCaret(text, true)
        },
      }),
      [insertHtmlOrTextAtCaret, restoreOrCreateEndRange]
    )

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'b' || key === 'i' || key === 'u') {
          e.preventDefault()
          const cmdMap: Record<string, string> = {
            b: 'bold',
            i: 'italic',
            u: 'underline',
          }
          runFormatCommand(cmdMap[key])
          return
        }
      }
    }

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault()
      const htmlData = e.clipboardData.getData('text/html')
      const textData = e.clipboardData.getData('text/plain')

      if (htmlData) {
        const sanitized = sanitizeRichHtml(htmlData)
        if (sanitized) {
          insertHtmlOrTextAtCaret(sanitized, false)
          return
        }
      }

      if (textData) {
        const escapedWithBreaks = textData
          .replace(/\r\n/g, '\n')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br />')
        insertHtmlOrTextAtCaret(escapedWithBreaks, false)
      }
    }

    const toolbarBtnClass = (isActive: boolean) =>
      `p-1.5 rounded-lg border text-xs transition-all flex items-center justify-center cursor-pointer ${
        isActive
          ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 shadow-2xs font-bold'
          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
      }`

    return (
      <div className="bg-slate-50/80 dark:bg-slate-950/60 focus-within:bg-white dark:focus-within:bg-slate-900 border border-slate-200 dark:border-slate-800 focus-within:border-amber-500 rounded-xl overflow-hidden transition-colors">
        {/* Compact Formatting Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/80">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runFormatCommand('bold')
              }}
              onClick={(e) => {
                if (e.detail === 0) runFormatCommand('bold')
              }}
              title="Bold (Ctrl+B)"
              className={toolbarBtnClass(activeFormats.bold)}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runFormatCommand('italic')
              }}
              onClick={(e) => {
                if (e.detail === 0) runFormatCommand('italic')
              }}
              title="Italic (Ctrl+I)"
              className={toolbarBtnClass(activeFormats.italic)}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runFormatCommand('underline')
              }}
              onClick={(e) => {
                if (e.detail === 0) runFormatCommand('underline')
              }}
              title="Underline (Ctrl+U)"
              className={toolbarBtnClass(activeFormats.underline)}
            >
              <Underline size={14} />
            </button>

            <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runFormatCommand('insertUnorderedList')
              }}
              onClick={(e) => {
                if (e.detail === 0) runFormatCommand('insertUnorderedList')
              }}
              title="Bullet List"
              className={toolbarBtnClass(activeFormats.unorderedList)}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                handleToggleOrderedList()
              }}
              onClick={(e) => {
                if (e.detail === 0) handleToggleOrderedList()
              }}
              title="Numbered List (Auto-continues matching style)"
              className={toolbarBtnClass(activeFormats.orderedList)}
            >
              <ListOrdered size={14} />
            </button>

            <div
              role="group"
              aria-label="Numbered list style"
              className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 gap-0.5"
            >
              {ORDERED_LIST_STYLES.map((styleOpt) => {
                const activeStyle = activeFormats.orderedList
                  ? activeFormats.olType
                  : selectedOrderedType
                const isSelected = activeStyle === styleOpt.type
                return (
                  <button
                    key={styleOpt.type}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      handleSelectOrderedStyle(styleOpt.type)
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) handleSelectOrderedStyle(styleOpt.type)
                    }}
                    title={styleOpt.title}
                    aria-pressed={isSelected}
                    className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono leading-tight transition-all cursor-pointer ${
                      isSelected
                        ? activeFormats.orderedList
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-300 font-bold shadow-2xs'
                          : 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white font-bold'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {styleOpt.label}
                  </button>
                )
              })}
            </div>

            {activeFormats.orderedList && activeFormats.olStart !== null && (
              <label
                onClick={(e) => e.stopPropagation()}
                title="Override starting number for the active numbered list"
                className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-amber-100/80 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-[11px] font-bold text-amber-800 dark:text-amber-300"
              >
                <span>Start #</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={startInputText}
                  onChange={handleStartInputChange}
                  onBlur={handleStartInputBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      restoreOrCreateEndRange()
                    }
                  }}
                  aria-label="List starting number"
                  className="w-12 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-xs font-mono font-bold text-slate-900 dark:text-white text-center focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </label>
            )}

            <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                runFormatCommand('removeFormat')
              }}
              onClick={(e) => {
                if (e.detail === 0) runFormatCommand('removeFormat')
              }}
              title="Clear Inline Formatting"
              className={toolbarBtnClass(false)}
            >
              <RemoveFormatting size={14} />
            </button>
          </div>

          <span className="text-[10px] text-slate-400 hidden sm:inline">
            Shortcuts: Ctrl+B / Ctrl+I / Ctrl+U
          </span>
        </div>

        {/* Editable Surface */}
        <div className="relative">
          {isEmpty && (
            <div className="pointer-events-none select-none absolute top-4 left-4 right-4 text-sm text-slate-400">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            role="textbox"
            aria-multiline="true"
            onFocus={() => {
              onFocus?.()
              refreshActiveFormats()
            }}
            onInput={() => {
              saveSelectionRange()
              emitNormalizedHtml()
            }}
            onKeyDown={handleKeyDown}
            onKeyUp={() => refreshActiveFormats()}
            onMouseUp={() => refreshActiveFormats()}
            onBlur={() => {
              saveSelectionRange()
              emitNormalizedHtml()
            }}
            onPaste={handlePaste}
            className={`rich-clause-editor w-full ${minHeightClass} p-4 text-sm leading-relaxed text-slate-900 dark:text-slate-100 outline-none [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-1.5 [&_ol]:pl-6 [&_ol]:my-1.5 [&_li]:my-0.5 [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0`}
          />
        </div>
      </div>
    )
  }
)
