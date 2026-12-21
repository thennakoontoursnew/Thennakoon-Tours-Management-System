'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ReceiptText } from 'lucide-react'
import { NewExpenseModal } from './new-expense-modal'
import { toast } from '@/components/ui/app-toast'
import { apiRequestJson } from '@/lib/api/client-fetch'
import type { BusinessDivision, DivisionAccess } from '@/lib/divisions/division-config'

export function NewExpenseButton({
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
}: {
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}) {
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)

  const handleSubmit = async (expenseData: Record<string, unknown>) => {
    const res = await apiRequestJson('/api/expenses', 'POST', expenseData)
    if (!res?.success) {
      return res
    }
    toast.success('Expense recorded successfully.')
    router.refresh()
    return res
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-400 font-bold text-xs hover:bg-rose-500/10 transition-all flex items-center gap-1.5 cursor-pointer"
      >
        <ReceiptText size={14} />
        <span>+ New Expense</span>
      </button>

      <NewExpenseModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onSubmit={handleSubmit}
        activeDivision={activeDivision}
        divisionAccess={divisionAccess}
      />
    </>
  )
}
