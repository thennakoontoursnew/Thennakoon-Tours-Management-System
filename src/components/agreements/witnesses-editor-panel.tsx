'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, Users } from 'lucide-react'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'

export interface WitnessFormValue {
  name: string
  id_no?: string
  address?: string
  mobile?: string
  signature_url?: string | null
}

export interface WitnessesFormGroup {
  witness_1: WitnessFormValue
  witness_2: WitnessFormValue
}

interface WitnessesEditorPanelProps {
  witnesses: WitnessesFormGroup
  onChange: (next: WitnessesFormGroup) => void
  customerId?: string | null
  variant?: 'light' | 'dark'
  collapsible?: boolean
  defaultOpen?: boolean
}

/**
 * Reusable optional editor for Witness 1 & Witness 2 ("In the Presence of:")
 * shared across User Agreement Wizard and Amend Agreement Modal.
 */
export function WitnessesEditorPanel({
  witnesses,
  onChange,
  customerId,
  variant = 'light',
  collapsible = true,
  defaultOpen = false,
}: WitnessesEditorPanelProps) {
  const [open, setOpen] = useState(!collapsible || defaultOpen)
  const isDark = variant === 'dark'

  const labelClass = isDark
    ? 'font-bold text-slate-400 block mb-1 text-[10px]'
    : 'font-bold text-slate-700 dark:text-slate-300 block mb-1 text-[11px]'
  const inputClass = isDark
    ? 'w-full px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs'
    : 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs'
  const cardClass = isDark
    ? 'p-3.5 rounded-xl bg-slate-800/50 border border-slate-700 space-y-2.5'
    : 'p-4 rounded-xl bg-slate-50/70 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 space-y-3'

  const renderWitnessCard = (key: 'witness_1' | 'witness_2', title: string) => {
    const val = witnesses[key] || { name: '', id_no: '', address: '', mobile: '', signature_url: null }
    const updateField = (patch: Partial<WitnessFormValue>) => {
      onChange({
        ...witnesses,
        [key]: { ...val, ...patch },
      })
    }

    return (
      <div className={cardClass}>
        <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/70 pb-1.5">
          <span
            className={`text-xs font-extrabold uppercase tracking-wide ${
              isDark ? 'text-amber-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            {title}
          </span>
          <span className="text-[10px] text-slate-400">Blank = dotted line (………………………………)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className={labelClass}>Name</label>
            <input
              value={val.name || ''}
              onChange={(e) => updateField({ name: e.target.value })}
              placeholder="Optional full name"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>ID No.</label>
            <input
              value={val.id_no || ''}
              onChange={(e) => updateField({ id_no: e.target.value })}
              placeholder="Optional NIC / ID number"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Address</label>
            <input
              value={val.address || ''}
              onChange={(e) => updateField({ address: e.target.value })}
              placeholder="Optional residential or work address"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Mobile No</label>
            <input
              value={val.mobile || ''}
              onChange={(e) => updateField({ mobile: e.target.value })}
              placeholder="Optional mobile number (e.g. +94 77 xxx xxxx)"
              className={inputClass}
            />
          </div>
        </div>

        <SignatureUploadField
          compact
          label={`${title} Signature (Optional)`}
          helperText="Leave empty for handwritten wet-ink signature on printed agreement."
          value={val.signature_url || null}
          onChange={(url) => updateField({ signature_url: url })}
          entityFolder="customers"
          entityId={`${key}-${customerId || 'agreement'}`}
        />
      </div>
    )
  }

  return (
    <div className={isDark ? 'space-y-2.5' : 'space-y-3'}>
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
            isDark
              ? 'bg-slate-800/70 hover:bg-slate-800 border-slate-700 text-slate-200'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-850 dark:border-slate-700 border-slate-200 text-slate-900 dark:text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            <Users size={14} className="text-amber-500 shrink-0" />
            <div>
              <span className="text-xs font-bold block">
                Witnesses (In the Presence of: Witness 1 &amp; Witness 2)
              </span>
              <span className="text-[10px] text-slate-400 block">
                Optional — blank fields print clean dotted lines for manual handwritten completion.
              </span>
            </div>
          </div>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>
      ) : null}

      {open && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {renderWitnessCard('witness_1', 'Witness 1')}
          {renderWitnessCard('witness_2', 'Witness 2')}
        </div>
      )}
    </div>
  )
}
