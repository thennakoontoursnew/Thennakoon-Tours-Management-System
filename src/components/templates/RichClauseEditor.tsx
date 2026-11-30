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
  normalizePlainTextToHtml,
  sanitizeRichHtml,
  stripHtmlToPlainText,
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
}

interface ActiveFormatState {
  bold: boolean
  italic: boolean
  underline: boolean
  unorderedList: boolean
  orderedList: boolean
}

const DEFAULT_ACTIVE_STATE: ActiveFormatState = {
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
}

export const RichClauseEditor = forwardRef<RichClauseEditorHandle, RichClauseEditorProps>(
  function RichClauseEditor(
    {
      value,
      onChange,
      onFocus,
      placeholder = 'Write legal clause wording and insert {{merge_tags}} here...',
      minHeightClass = 'min-h-[116px]',
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement | null>(null)
    const savedRangeRef = useRef<Range | null>(null)
    const lastEmittedValueRef = useRef<string | null>(null)
    const [activeFormats, setActiveFormats] = useState<ActiveFormatState>(DEFAULT_ACTIVE_STATE)
    const [isEmpty, setIsEmpty] = useState(() => stripHtmlToPlainText(value).length === 0)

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

    const refreshActiveFormats = useCallback(() => {
      if (!isSelectionInsideEditor() || typeof document === 'undefined') {
        return
      }
      saveSelectionRange()
      try {
        setActiveFormats({
          bold: Boolean(document.queryCommandState('bold')),
          italic: Boolean(document.queryCommandState('italic')),
          underline: Boolean(document.queryCommandState('underline')),
          unorderedList: Boolean(document.queryCommandState('insertUnorderedList')),
          orderedList: Boolean(document.queryCommandState('insertOrderedList')),
        })
      } catch {
        // Ignore browser selection edge cases
      }
    }, [isSelectionInsideEditor, saveSelectionRange])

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
        setIsEmpty(stripHtmlToPlainText(htmlToRender).length === 0)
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
      setIsEmpty(plainLen === 0)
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
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('bold')}
              title="Bold (Ctrl+B)"
              className={toolbarBtnClass(activeFormats.bold)}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('italic')}
              title="Italic (Ctrl+I)"
              className={toolbarBtnClass(activeFormats.italic)}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('underline')}
              title="Underline (Ctrl+U)"
              className={toolbarBtnClass(activeFormats.underline)}
            >
              <Underline size={14} />
            </button>

            <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('insertUnorderedList')}
              title="Bullet List"
              className={toolbarBtnClass(activeFormats.unorderedList)}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('insertOrderedList')}
              title="Numbered List"
              className={toolbarBtnClass(activeFormats.orderedList)}
            >
              <ListOrdered size={14} />
            </button>

            <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runFormatCommand('removeFormat')}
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
            onKeyUp={refreshActiveFormats}
            onMouseUp={refreshActiveFormats}
            onBlur={() => {
              saveSelectionRange()
              emitNormalizedHtml()
            }}
            onPaste={handlePaste}
            className={`w-full ${minHeightClass} p-4 text-sm leading-relaxed text-slate-900 dark:text-slate-100 outline-none [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-1.5 [&_li]:my-0.5 [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0`}
          />
        </div>
      </div>
    )
  }
)
