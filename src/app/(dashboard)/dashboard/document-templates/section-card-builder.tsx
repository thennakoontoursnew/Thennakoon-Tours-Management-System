'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  AgreementSection,
  DEFAULT_OWNER_AGREEMENT_SECTIONS,
  DEFAULT_USER_AGREEMENT_SECTIONS,
  sectionsToMarkdown,
} from '@/lib/agreements/section-template-renderer'
import {
  MERGE_TAGS_OWNER_AGREEMENT,
  MERGE_TAGS_USER_AGREEMENT,
  MergeTagDefinition,
} from '@/lib/agreements/template-renderer'
import {
  MERGE_TAGS_EXTENSION_LETTER,
  DEFAULT_USER_EXTENSION_LETTER_SECTIONS,
  DEFAULT_OWNER_EXTENSION_LETTER_SECTIONS,
} from '@/lib/agreements/extension-template-renderer'
import type {
  CompanySettingsPreview,
  SampleTemplateBranding,
} from '@/lib/agreements/template-sample-data'
import { downloadSampleTemplatePdf } from '@/lib/documents/sample-template-pdf'
import { TemplatePreviewModal } from '@/components/templates/TemplatePreviewModal'
import { RichClauseEditor, type RichClauseEditorHandle } from '@/components/templates/RichClauseEditor'
import { getNextOrderedListStart, sanitizeRichHtml } from '@/lib/agreements/rich-text-utils'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast as appToast } from '@/components/ui/app-toast'
import {
  Plus,
  Trash2,
  Copy,
  ChevronUp,
  ChevronDown,
  Save,
  RotateCcw,
  Eye,
  Download,
  GripVertical,
  Tag,
  Check,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Search,
} from 'lucide-react'

const HTML_BODY_RE = /<\/?(?:p|ul|ol|li|b|strong|i|em|u|div|span|br)\b/i

function normalizeSectionsForBuilder(raw: AgreementSection[]): AgreementSection[] {
  return raw.map((s, idx) => ({
    ...s,
    order: idx + 1,
    body: HTML_BODY_RE.test(s.body || '') ? sanitizeRichHtml(s.body || '') : s.body || '',
  }))
}

interface DocumentTemplateProp {
  document_type: string
  display_name?: string | null
  sections_json?: AgreementSection[] | null
}

interface Props {
  template: DocumentTemplateProp
  previewBranding?: SampleTemplateBranding
  companySettings?: CompanySettingsPreview | null
}

interface BuilderConfig {
  isOwner: boolean
  isExtension: boolean
  badgeLabel: string
  builderHeading: string
  builderSubtitle: string
  cardPrefix: string
  defaultSections: AgreementSection[]
  availableTags: MergeTagDefinition[]
}

function getBuilderConfig(documentType: string): BuilderConfig {
  if (documentType === 'user_extension_letter') {
    return {
      isOwner: false,
      isExtension: true,
      badgeLabel: 'User Extension Letter',
      builderHeading: 'Extension Letter Section Builder',
      builderSubtitle:
        'Customize the formal letterhead paragraphs and dynamic merge tags for Customer Rental Extension Letters.',
      cardPrefix: 'Section',
      defaultSections: DEFAULT_USER_EXTENSION_LETTER_SECTIONS,
      availableTags: MERGE_TAGS_EXTENSION_LETTER,
    }
  }
  if (documentType === 'owner_extension_letter') {
    return {
      isOwner: true,
      isExtension: true,
      badgeLabel: 'Owner Extension Letter',
      builderHeading: 'Extension Letter Section Builder',
      builderSubtitle:
        'Customize the formal letterhead paragraphs and dynamic merge tags for Vehicle Owner Extension Letters.',
      cardPrefix: 'Section',
      defaultSections: DEFAULT_OWNER_EXTENSION_LETTER_SECTIONS,
      availableTags: MERGE_TAGS_EXTENSION_LETTER,
    }
  }
  if (documentType === 'owner_agreement') {
    return {
      isOwner: true,
      isExtension: false,
      badgeLabel: 'Vehicle Owner Agreement',
      builderHeading: 'Section-by-Section Legal Builder',
      builderSubtitle:
        'Each clause is an independent card. Reorder, edit, insert dynamic merge tags, or add custom covenants.',
      cardPrefix: 'Clause',
      defaultSections: DEFAULT_OWNER_AGREEMENT_SECTIONS,
      availableTags: MERGE_TAGS_OWNER_AGREEMENT,
    }
  }
  return {
    isOwner: false,
    isExtension: false,
    badgeLabel: 'User Rental Agreement',
    builderHeading: 'Section-by-Section Legal Builder',
    builderSubtitle:
      'Each clause is an independent card. Reorder, edit, insert dynamic merge tags, or add custom covenants.',
    cardPrefix: 'Clause',
    defaultSections: DEFAULT_USER_AGREEMENT_SECTIONS,
    availableTags: MERGE_TAGS_USER_AGREEMENT,
  }
}

export default function SectionCardBuilder({
  template,
  previewBranding,
  companySettings,
}: Props) {
  const {
    isExtension,
    badgeLabel,
    builderHeading,
    builderSubtitle,
    cardPrefix,
    defaultSections,
    availableTags,
  } = getBuilderConfig(template.document_type)

  const initialSections: AgreementSection[] = normalizeSectionsForBuilder(
    template.sections_json && Array.isArray(template.sections_json) && template.sections_json.length > 0
      ? template.sections_json
      : defaultSections
  )

  const [sections, setSections] = useState<AgreementSection[]>(initialSections)
  const [displayName, setDisplayName] = useState(template.display_name || '')
  const [activeCardId, setActiveCardId] = useState<string | null>(initialSections[0]?.id || null)
  const [previewModalOpen, setPreviewModalOpen] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [tagSearch, setTagSearch] = useState('')
  const [selectedTagCategory, setSelectedTagCategory] = useState<string>('all')
  const [copiedTag, setCopiedTag] = useState<string | null>(null)

  // Map of rich editor refs by section ID
  const editorRefs = useRef<Record<string, RichClauseEditorHandle | null>>({})
  const router = useRouter()

  const prevDocTypeRef = useRef<string>(template.document_type)

  useEffect(() => {
    if (prevDocTypeRef.current === template.document_type) return
    prevDocTypeRef.current = template.document_type
    const nextConfig = getBuilderConfig(template.document_type)
    const synced: AgreementSection[] = normalizeSectionsForBuilder(
      template.sections_json && Array.isArray(template.sections_json) && template.sections_json.length > 0
        ? template.sections_json
        : nextConfig.defaultSections
    )
    setSections(synced)
    setDisplayName(template.display_name || '')
    setActiveCardId(synced[0]?.id || null)
  }, [template.document_type, template.sections_json, template.display_name])

  const categories = [
    { id: 'all', label: 'All Tags' },
    { id: 'dates', label: 'Dates & Term' },
    { id: 'party', label: 'Parties' },
    { id: 'vehicle', label: 'Vehicle' },
    { id: 'financial', label: 'Financials' },
    { id: 'bank', label: 'Bank' },
    { id: 'signatories', label: 'Signatories' },
    { id: 'notes', label: 'Notes' },
  ].filter((c) => c.id === 'all' || availableTags.some((t) => t.category === c.id))

  const filteredTags = availableTags.filter((t) => {
    const matchesCategory = selectedTagCategory === 'all' || t.category === selectedTagCategory
    const matchesSearch =
      !tagSearch ||
      t.tag.toLowerCase().includes(tagSearch.toLowerCase()) ||
      t.label.toLowerCase().includes(tagSearch.toLowerCase())
    return matchesCategory && matchesSearch
  })

  // 1. Move Section Up
  const handleMoveUp = (index: number) => {
    if (index === 0) return
    setSections((prev) => {
      const next = [...prev]
      const temp = next[index - 1]
      next[index - 1] = next[index]
      next[index] = temp
      return next.map((s, idx) => ({ ...s, order: idx + 1 }))
    })
  }

  // 2. Move Section Down
  const handleMoveDown = (index: number) => {
    if (index === sections.length - 1) return
    setSections((prev) => {
      const next = [...prev]
      const temp = next[index + 1]
      next[index + 1] = next[index]
      next[index] = temp
      return next.map((s, idx) => ({ ...s, order: idx + 1 }))
    })
  }

  // 3. Duplicate Section
  const handleDuplicate = (index: number) => {
    const target = sections[index]
    const clone: AgreementSection = {
      ...target,
      id: `sec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title: `${target.title} (Copy)`,
    }
    setSections((prev) => {
      const next = [...prev]
      next.splice(index + 1, 0, clone)
      return next.map((s, idx) => ({ ...s, order: idx + 1 }))
    })
    setActiveCardId(clone.id)
  }

  // 4. Delete Section
  const handleDelete = (id: string) => {
    if (sections.length <= 1) {
      alert('An agreement template must have at least one section.')
      return
    }
    if (!confirm('Are you sure you want to delete this section card?')) return
    setSections((prev) => {
      const next = prev.filter((s) => s.id !== id)
      return next.map((s, idx) => ({ ...s, order: idx + 1 }))
    })
  }

  // 5. Add New Section
  const handleAddSection = () => {
    const newSec: AgreementSection = {
      id: `sec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      order: sections.length + 1,
      title: `NEW CLAUSE ${sections.length + 1}`,
      body: '',
    }
    setSections((prev) => [...prev, newSec])
    setActiveCardId(newSec.id)

    setTimeout(() => {
      editorRefs.current[newSec.id]?.focus()
    }, 50)
  }

  // 6. Update Section Fields
  const updateSection = (id: string, updates: Partial<AgreementSection>) => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)))
  }

  // 7. Insert Tag into currently focused or selected card
  const handleInsertTag = (tag: string, targetId?: string) => {
    const sectionId = targetId || activeCardId || sections[0]?.id
    if (!sectionId) return

    const editor = editorRefs.current[sectionId]
    const targetSection = sections.find((s) => s.id === sectionId)
    if (!targetSection) return

    if (!editor) {
      updateSection(sectionId, { body: (targetSection.body ? targetSection.body + ' ' : '') + tag })
    } else {
      editor.insertTextAtCursor(tag)
    }

    setCopiedTag(tag)
    setTimeout(() => setCopiedTag(null), 1200)
  }

  const getFlushedSections = (): AgreementSection[] => {
    const flushedMap = new Map<string, string>()
    for (const s of sections) {
      const handle = editorRefs.current[s.id]
      if (handle) {
        flushedMap.set(s.id, handle.flush())
      }
    }
    const nextSections = sections.map((s, idx) => ({
      ...s,
      order: idx + 1,
      body: flushedMap.has(s.id) ? (flushedMap.get(s.id) ?? s.body) : s.body,
    }))
    setSections(nextSections)
    return nextSections
  }

  const handleOpenPreview = () => {
    getFlushedSections()
    setPreviewModalOpen(true)
  }

  // 8. Save Template Action
  const handleSave = async () => {
    if (saving || resetting) return
    setSaving(true)
    setToast(null)

    try {
      const normalizedSections = getFlushedSections()
      const res = await apiRequestJson<{
        template?: { sections_json?: AgreementSection[]; display_name?: string }
      }>('/api/settings/templates', 'POST', {
        action: 'update',
        documentType: template.document_type,
        values: {
          display_name: displayName,
          sections_json: normalizedSections,
          body_content: sectionsToMarkdown(normalizedSections),
        },
      })

      if (res.success) {
        const savedTemplate = (res as { template?: { sections_json?: AgreementSection[]; display_name?: string } })
          .template
        if (
          savedTemplate?.sections_json &&
          Array.isArray(savedTemplate.sections_json) &&
          savedTemplate.sections_json.length > 0
        ) {
          setSections(savedTemplate.sections_json)
        }
        setToast({ type: 'success', text: 'Master Agreement Template saved successfully!' })
        appToast.success('Master Agreement Template saved successfully!')
        router.refresh()
        setTimeout(() => setToast(null), 4000)
      } else {
        const msg = res.error || 'Failed to save template.'
        setToast({ type: 'error', text: msg })
        appToast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while saving template.'
      setToast({ type: 'error', text: msg })
      appToast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  // 9. Reset to Official Default Legal Clauses
  const handleReset = async () => {
    if (saving || resetting) return
    const confirmMsg =
      'Are you sure you want to restore the official Thennakoon Tours legal agreement clauses and merge tags? Any custom modifications will be replaced by the system defaults.'

    if (!confirm(confirmMsg)) return

    setResetting(true)
    setToast(null)

    try {
      const res = await apiRequestJson<{
        template?: { sections_json?: AgreementSection[]; display_name?: string }
      }>('/api/settings/templates', 'POST', {
        action: 'reset',
        documentType: template.document_type,
      })

      if (res.success && res.template) {
        const restored = normalizeSectionsForBuilder(
          res.template.sections_json && res.template.sections_json.length > 0
            ? res.template.sections_json
            : defaultSections
        )
        setSections(restored)
        setDisplayName(res.template.display_name || displayName)
        setActiveCardId(restored[0]?.id || null)
        setToast({ type: 'success', text: 'Template successfully reset to official Thennakoon Tours legal defaults!' })
        appToast.success('Template reset to official legal defaults.')
        router.refresh()
        setTimeout(() => setToast(null), 4000)
      } else {
        const msg = res.error || 'Failed to reset template.'
        setToast({ type: 'error', text: msg })
        appToast.error(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while resetting template.'
      setToast({ type: 'error', text: msg })
      appToast.error(msg)
    } finally {
      setResetting(false)
    }
  }

  const handleDownloadSamplePdf = async () => {
    setDownloadingPdf(true)
    setToast(null)
    try {
      const normalizedSections = getFlushedSections()
      await downloadSampleTemplatePdf({
        documentType: template.document_type,
        sections: normalizedSections,
        branding: previewBranding,
        companySettings,
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate sample PDF.'
      setToast({ type: 'error', text: msg || 'Failed to generate sample PDF.' })
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                {badgeLabel}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {sections.length} {cardPrefix}
                {sections.length === 1 ? '' : 's'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-1">{builderHeading}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{builderSubtitle}</p>
          </div>

          {/* Action Buttons: Preview Document, Download Sample PDF, Save Template */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleOpenPreview}
              className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-750"
            >
              <Eye size={14} className="text-amber-500" />
              <span>Preview Document</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSamplePdf}
              disabled={downloadingPdf}
              className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-750 disabled:opacity-50"
            >
              {downloadingPdf ? (
                <Loader2 size={14} className="animate-spin text-amber-500" />
              ) : (
                <Download size={14} className="text-amber-500" />
              )}
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download Sample PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-black bg-amber-400 text-slate-950 hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {saving ? 'Saving...' : 'Save Template'}
            </button>
          </div>
        </div>

        {/* Template Display Name Input */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">Template Name:</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Master Agreement Template Name"
            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs animate-in fade-in duration-200 ${
            toast.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs hover:opacity-75 cursor-pointer font-bold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION CARDS BUILDER (GOOGLE-FORMS STYLE) */}
      <div className="space-y-6">
          {/* Global Quick Merge Tag Palette Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <Tag size={14} className="text-amber-500" />
                <span>Click-to-Insert Merge Tags</span>
                <span className="text-[10px] text-slate-400 font-normal">
                  (Inserts tag at cursor in active card)
                </span>
              </div>

              {/* Tag Search Input */}
              <div className="relative w-full sm:w-60">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter merge tags..."
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedTagCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    selectedTagCategory === cat.id
                      ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40 font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700/60 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Tag Pills */}
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
              {filteredTags.map((t) => {
                const isJustCopied = copiedTag === t.tag
                return (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => handleInsertTag(t.tag)}
                    title={t.description || t.label}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all flex items-center gap-1 cursor-pointer border ${
                      isJustCopied
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40 scale-105'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-amber-50/50 dark:hover:bg-slate-750'
                    }`}
                  >
                    {isJustCopied ? <Check size={11} className="text-emerald-500" /> : <Tag size={10} className="text-slate-400" />}
                    <span>{t.tag}</span>
                    <span className="text-[10px] text-slate-400 font-sans">({t.label})</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Cards List */}
          <div className="space-y-4">
            {sections.map((section, index) => {
              const isActive = activeCardId === section.id
              return (
                <div
                  key={section.id}
                  onClick={() => setActiveCardId(section.id)}
                  className={`relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 md:p-6 transition-all ${
                    isActive
                      ? 'border-l-4 border-l-amber-500 shadow-md ring-1 ring-amber-500/10'
                      : 'hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Card Header: Reordering, Section Title & Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-1">
                      <div className="cursor-grab text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1">
                        <GripVertical size={16} />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-mono">
                        {cardPrefix} {index + 1}
                      </span>
                      <input
                        type="text"
                        value={section.title}
                        onChange={(e) => updateSection(section.id, { title: e.target.value })}
                        placeholder={
                          isExtension
                            ? 'Section Label (e.g. Extension Period & Charges)'
                            : 'Section Title (e.g. 1. TERM & COMMENCEMENT)'
                        }
                        className="flex-1 bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60 focus:bg-slate-50 dark:focus:bg-slate-800 text-slate-900 dark:text-white font-bold text-base border-b border-transparent focus:border-amber-500 px-2 py-1 rounded-md transition-colors focus:outline-none placeholder-slate-400"
                      />
                    </div>

                    {/* Action Buttons: Move Up, Move Down, Duplicate, Delete */}
                    <div className="flex items-center gap-1 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleMoveUp(index)
                        }}
                        disabled={index === 0}
                        title="Move Up"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-30 disabled:hover:bg-slate-100 dark:disabled:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <ChevronUp size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleMoveDown(index)
                        }}
                        disabled={index === sections.length - 1}
                        title="Move Down"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-30 disabled:hover:bg-slate-100 dark:disabled:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <ChevronDown size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDuplicate(index)
                        }}
                        title="Duplicate Section"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      >
                        <Copy size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(section.id)
                        }}
                        disabled={sections.length <= 1}
                        title="Delete Section"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30 transition-colors cursor-pointer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Card Body: Textarea */}
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {isExtension ? 'Letter Paragraph / Section Wording:' : 'Clause Wording & Legal Covenants:'}
                      </span>
                      {!isExtension ? (
                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">
                            <input
                              type="checkbox"
                              checked={Boolean(section.is_schedule)}
                              onChange={(e) => updateSection(section.id, { is_schedule: e.target.checked })}
                              className="rounded border-slate-300 dark:border-slate-700 text-amber-500 focus:ring-amber-400/20"
                            />
                            <span>Schedule / Table block</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200">
                            <input
                              type="checkbox"
                              checked={Boolean(section.is_signatories)}
                              onChange={(e) => updateSection(section.id, { is_signatories: e.target.checked })}
                              className="rounded border-slate-300 dark:border-slate-700 text-amber-500 focus:ring-amber-400/20"
                            />
                            <span>Signatures block</span>
                          </label>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">
                          Signature &amp; Company Seal appear automatically at bottom of letterhead
                        </span>
                      )}
                    </div>

                    <RichClauseEditor
                      ref={(el) => {
                        editorRefs.current[section.id] = el
                      }}
                      value={section.body}
                      defaultOrderedStart={getNextOrderedListStart(
                        sections.slice(0, index).map((s) => s.body),
                        1,
                        '1'
                      )}
                      defaultOrderedStartByType={{
                        '1': getNextOrderedListStart(
                          sections.slice(0, index).map((s) => s.body),
                          1,
                          '1'
                        ),
                        A: getNextOrderedListStart(
                          sections.slice(0, index).map((s) => s.body),
                          1,
                          'A'
                        ),
                        a: getNextOrderedListStart(
                          sections.slice(0, index).map((s) => s.body),
                          1,
                          'a'
                        ),
                        i: getNextOrderedListStart(
                          sections.slice(0, index).map((s) => s.body),
                          1,
                          'i'
                        ),
                      }}
                      onFocus={() => setActiveCardId(section.id)}
                      onChange={(nextHtml) => updateSection(section.id, { body: nextHtml })}
                      placeholder={
                        isExtension
                          ? 'Write letter paragraph wording and insert {{merge_tags}} here...'
                          : 'Write standard legal wording and insert {{merge_tags}} here...'
                      }
                    />
                  </div>

                  {/* Active Card Merge Tag Shortcut Row */}
                  {isActive && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Tag size={12} className="text-amber-500" />
                        Click-to-insert into this {cardPrefix.toLowerCase()}:
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {(() => {
                          const baseTags = availableTags.slice(0, isExtension ? 15 : 10)
                          const mileageTags = availableTags.filter((t) =>
                            ['{{monthly_km_quota}}', '{{allowed_km_per_day}}', '{{extra_km_charge}}'].includes(t.tag)
                          )
                          const seen = new Set(baseTags.map((t) => t.tag))
                          const combined = [...baseTags]
                          for (const mt of mileageTags) {
                            if (!seen.has(mt.tag)) {
                              seen.add(mt.tag)
                              combined.push(mt)
                            }
                          }
                          return combined
                        })().map((t) => (
                          <button
                            key={t.tag}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleInsertTag(t.tag, section.id)
                            }}
                            title={t.description || t.label}
                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 text-[10px] text-slate-700 dark:text-slate-300 font-medium hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-400 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            + {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Bottom Floating Action Bar */}
          <div className="sticky bottom-6 z-20 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/90 rounded-2xl p-4 shadow-2xl backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddSection}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus size={15} className="text-amber-500" />
                Add New Section Card
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={resetting}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {resetting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
                Reset to Default
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono hidden lg:inline mr-1">
                {sections.length} total {isExtension ? 'sections' : 'clauses'}
              </span>
              <button
                type="button"
                onClick={handleOpenPreview}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Eye size={15} className="text-amber-500" />
                <span>Preview Document</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSamplePdf}
                disabled={downloadingPdf}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {downloadingPdf ? (
                  <Loader2 size={15} className="animate-spin text-amber-500" />
                ) : (
                  <Download size={15} className="text-amber-500" />
                )}
                <span>{downloadingPdf ? 'Generating PDF...' : 'Download Sample PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-black bg-amber-400 text-slate-950 hover:bg-amber-300 transition-all flex items-center justify-center gap-2 shadow-xl shadow-amber-400/20 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {saving ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </div>
        </div>

        <TemplatePreviewModal
          isOpen={previewModalOpen}
          onClose={() => setPreviewModalOpen(false)}
          documentType={template.document_type}
          templateName={displayName || badgeLabel}
          sections={sections.map((s, idx) => ({ ...s, order: idx + 1 }))}
          branding={previewBranding}
          companySettings={companySettings}
        />
    </div>
  )
}
