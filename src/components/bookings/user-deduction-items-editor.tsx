'use client'

import { Plus, Trash2, ShieldAlert } from 'lucide-react'
import {
  calculateSecurityDepositSettlement,
  RETURN_CHARGE_TYPE_LABELS,
  type ReturnChargeType,
  type UserDamageDeductionItem,
} from '@/lib/bookings/return-settlement-utils'

interface UserDeductionItemsEditorProps {
  items: UserDamageDeductionItem[]
  onChange: (items: UserDamageDeductionItem[]) => void
  securityDeposit?: number
  extraKmSuggestion?: number
  title?: string
}

export function UserDeductionItemsEditor({
  items,
  onChange,
  securityDeposit = 0,
  extraKmSuggestion = 0,
  title = 'User Damage / Fine / Extra Return Deductions',
}: UserDeductionItemsEditorProps) {
  const effectiveCharges = [
    ...(extraKmSuggestion > 0 && !items.some((i) => i.charge_type === 'extra_mileage')
      ? [{ estimated_cost: extraKmSuggestion }]
      : []),
    ...items,
  ]
  const summary = calculateSecurityDepositSettlement(securityDeposit, effectiveCharges)

  const addItem = (preset?: Partial<UserDamageDeductionItem>) => {
    onChange([
      ...items,
      {
        charge_type: preset?.charge_type || 'damage',
        damage_description: preset?.damage_description || '',
        estimated_cost: preset?.estimated_cost ?? 0,
      },
    ])
  }

  const updateItem = (
    idx: number,
    field: keyof UserDamageDeductionItem,
    value: string | number
  ) => {
    const next = [...items]
    next[idx] = {
      ...next[idx],
      [field]: field === 'estimated_cost' ? Number(value) || 0 : value,
    }
    onChange(next)
  }

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx))
  }

  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <ShieldAlert size={15} className="text-rose-500" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={() => addItem()}
          className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus size={13} />
          <span>Add Charge / Damage</span>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="text-[11px] text-slate-400 italic">
          No itemized damage, fine, or fuel deductions added. Click &ldquo;Add Charge / Damage&rdquo; if the hirer incurred return deductions.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <div className="sm:col-span-3">
                <select
                  value={item.charge_type}
                  onChange={(e) => updateItem(idx, 'charge_type', e.target.value as ReturnChargeType)}
                  className="w-full p-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-900 dark:text-white"
                >
                  {(Object.keys(RETURN_CHARGE_TYPE_LABELS) as ReturnChargeType[]).map((key) => (
                    <option key={key} value={key}>
                      {RETURN_CHARGE_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={item.damage_description}
                  onChange={(e) => updateItem(idx, 'damage_description', e.target.value)}
                  placeholder="Describe damage, traffic fine, fuel shortage, or extra KM..."
                  className="w-full p-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.estimated_cost || ''}
                  onChange={(e) => updateItem(idx, 'estimated_cost', e.target.value)}
                  placeholder="Cost LKR"
                  className="w-full p-2 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-right text-rose-600 dark:text-rose-400"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  title="Remove deduction"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(summary.securityDeposit > 0 || summary.totalCharges > 0) && (
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1.5 text-[11px]">
          <div className="flex justify-between text-slate-500 dark:text-slate-400">
            <span>Security Deposit Held:</span>
            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
              LKR {summary.securityDeposit.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between text-slate-500 dark:text-slate-400">
            <span>Total Return Deductions / Charges:</span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
              LKR {summary.totalCharges.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between text-slate-500 dark:text-slate-400">
            <span>Applied Against Security Deposit:</span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              - LKR {summary.deductedFromDeposit.toLocaleString()}
            </span>
          </div>
          <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center font-bold">
            {summary.additionalBalanceDue > 0 ? (
              <>
                <span className="text-rose-600 dark:text-rose-400">Additional Balance Due from Customer:</span>
                <span className="font-mono text-sm text-rose-600 dark:text-rose-400">
                  LKR {summary.additionalBalanceDue.toLocaleString()}
                </span>
              </>
            ) : (
              <>
                <span className="text-emerald-600 dark:text-emerald-400">Refundable Deposit Balance:</span>
                <span className="font-mono text-sm text-emerald-600 dark:text-emerald-400">
                  LKR {summary.refundableDepositBalance.toLocaleString()}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
