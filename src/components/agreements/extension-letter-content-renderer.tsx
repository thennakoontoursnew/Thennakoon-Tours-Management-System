'use client'

import React from 'react'
import { AgreementSection } from '@/lib/agreements/section-template-renderer'
import {
  parseExtensionLetterBlocks,
  ExtensionRenderBlock,
} from '@/lib/agreements/extension-template-renderer'
import {
  containsHtmlFormatting,
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from '@/lib/agreements/rich-text-utils'

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={idx} className="italic text-slate-700">
          {part.slice(1, -1)}
        </em>
      )
    }
    return part
  })
}

function renderSanitizedRichHtml(html: string) {
  const safeHtml = sanitizeRichHtml(html).replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
  return <span dangerouslySetInnerHTML={{ __html: safeHtml }} />
}

export function ExtensionLetterContentRenderer({
  sections,
  content,
}: {
  sections?: AgreementSection[] | null
  content?: string | null
}) {
  const blocks: ExtensionRenderBlock[] = parseExtensionLetterBlocks(sections, content)
  if (blocks.length === 0) return null

  return (
    <div className="rich-legal-content space-y-4 text-[13.5px] leading-[1.75] text-slate-800 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-1.5 [&_ol]:pl-6 [&_ol]:my-1.5 [&_ol_ol]:pl-6 [&_ul_ul]:pl-6 [&_ol_ol_ol]:pl-6 [&_li]:my-0.5 [&_b]:font-bold [&_strong]:font-bold">
      {blocks.map((block, idx) => {
        if (block.type === 'ref_date_row') {
          return (
            <div
              key={idx}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/80 pb-2 text-[12.5px] font-sans font-bold text-slate-900"
            >
              <span>{renderInlineMarkdown(block.left)}</span>
              <span>{renderInlineMarkdown(block.right)}</span>
            </div>
          )
        }

        if (block.type === 'subject') {
          return (
            <div key={idx} className="mt-5 mb-4">
              <h1 className="font-sans text-[14px] font-extrabold uppercase tracking-tight text-slate-950 underline underline-offset-4 decoration-slate-800">
                {renderInlineMarkdown(block.text)}
              </h1>
            </div>
          )
        }

        if (block.type === 'note') {
          if (containsHtmlFormatting(block.text)) {
            const safeHtml = sanitizeRichHtml(block.text).replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
            return (
              <div
                key={idx}
                className="text-justify bg-slate-50/85 border-l-2 border-slate-400 pl-3 py-1.5 text-[13px] [&_p]:my-0"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            )
          }
          return (
            <p
              key={idx}
              className="text-justify bg-slate-50/85 border-l-2 border-slate-400 pl-3 py-1.5 text-[13px] whitespace-pre-line"
            >
              {renderInlineMarkdown(block.text)}
            </p>
          )
        }

        const plainText = stripHtmlToPlainText(block.text)
        const isRecipientOrGreeting =
          /^To\s*:/i.test(plainText) || /^Dear\s+/i.test(plainText)

        if (containsHtmlFormatting(block.text)) {
          const isBlockWrapper = /^<(?:p|ul|ol|div)\b/i.test(block.text.trim())
          const safeHtml = sanitizeRichHtml(block.text).replace(/\*\*([^*<>]+)\*\*/g, '<b>$1</b>')
          if (isBlockWrapper) {
            return (
              <div
                key={idx}
                className={
                  isRecipientOrGreeting
                    ? 'font-sans text-[13.5px] text-slate-900 [&_p]:my-0'
                    : 'text-justify [&_p]:my-0'
                }
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            )
          }
          return (
            <p
              key={idx}
              className={
                isRecipientOrGreeting
                  ? 'font-sans text-[13.5px] text-slate-900'
                  : 'text-justify'
              }
            >
              {renderSanitizedRichHtml(block.text)}
            </p>
          )
        }

        return (
          <p
            key={idx}
            className={
              isRecipientOrGreeting
                ? 'font-sans text-[13.5px] text-slate-900 whitespace-pre-line'
                : 'text-justify whitespace-pre-line'
            }
          >
            {renderInlineMarkdown(block.text)}
          </p>
        )
      })}
    </div>
  )
}
