'use client'

import { Landmark } from 'lucide-react'

export interface BankDetailsValues {
  bank_name: string
  bank_branch: string
  account_holder_name: string
  account_number: string
  bank_swift_or_notes: string
}

interface BankDetailsFieldsProps {
  values: BankDetailsValues
  onChange: (field: keyof BankDetailsValues, value: string) => void
  title?: string
  subtitle?: string
}

export function BankDetailsFields({
  values,
  onChange,
  title = 'Bank Account Details',
  subtitle = 'Used for refunds, disbursements, and official payment vouchers.',
}: BankDetailsFieldsProps) {
  return (
    <div className="space-y-4">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
          <Landmark size={14} />
          <span>{title}</span>
        </h3>
        <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Account Holder Name
          </label>
          <input
            type="text"
            value={values.account_holder_name}
            onChange={(e) => onChange('account_holder_name', e.target.value)}
            placeholder="Full name as printed on bank account"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Bank Name
          </label>
          <input
            type="text"
            value={values.bank_name}
            onChange={(e) => onChange('bank_name', e.target.value)}
            placeholder="e.g. Commercial Bank / Sampath Bank"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Branch
          </label>
          <input
            type="text"
            value={values.bank_branch}
            onChange={(e) => onChange('bank_branch', e.target.value)}
            placeholder="e.g. Nugegoda / Maharagama"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Account Number
          </label>
          <input
            type="text"
            value={values.account_number}
            onChange={(e) => onChange('account_number', e.target.value)}
            placeholder="Bank account number"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg font-mono text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            SWIFT Code / Refund Instructions (Optional)
          </label>
          <input
            type="text"
            value={values.bank_swift_or_notes}
            onChange={(e) => onChange('bank_swift_or_notes', e.target.value)}
            placeholder="Optional SWIFT code or preferred transfer instructions"
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
        </div>
      </div>
    </div>
  )
}
