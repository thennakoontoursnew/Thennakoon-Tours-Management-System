'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, CheckCircle, X } from 'lucide-react'
import { NewTaskModal } from '@/components/maintenance/new-task-modal'
import { toast } from '@/components/ui/app-toast'
import { createMaintenanceTaskAction, completeMaintenanceTaskAction } from './maintenance-actions'

interface MaintenanceClientWrapperProps {
  vehicles: any[]
  tasks: any[]
}

export function MaintenanceClientWrapper({ vehicles, tasks }: MaintenanceClientWrapperProps) {
  const router = useRouter()
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false)
  const [completingTask, setCompletingTask] = useState<any | null>(null)
  const [costInput, setCostInput] = useState('0')
  const [createExpenseInput, setCreateExpenseInput] = useState(true)
  const [responsiblePartyInput, setResponsiblePartyInput] = useState<'company' | 'owner' | 'customer'>('company')
  const [completingBusy, setCompletingBusy] = useState(false)

  const handleOpenCompleteModal = (task: any) => {
    setCompletingTask(task)
    setCostInput('0')
    setCreateExpenseInput(true)
    setResponsiblePartyInput('company')
  }

  const handleConfirmCompleteTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!completingTask || completingBusy) return
    setCompletingBusy(true)
    try {
      const res = await completeMaintenanceTaskAction(completingTask.id, {
        labour_cost: Number(costInput) || 0,
        create_expense: createExpenseInput,
        responsible_party: responsiblePartyInput,
      })
      if (!res?.success) {
        toast.error(res?.error || 'Failed to complete maintenance task.')
        return
      }
      toast.success('Maintenance task completed.')
      setCompletingTask(null)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete maintenance task.')
    } finally {
      setCompletingBusy(false)
    }
  }

  return (
    <>
      <div className="flex justify-end">
        <button
          onClick={() => setIsTaskModalOpen(true)}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
        >
          <Plus size={16} />
          <span>Schedule Maintenance</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {tasks && tasks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                  <th className="py-3 px-4">Task No</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Title & Type</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Scheduled Date</th>
                  <th className="py-3 px-4">Garage / Provider</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-amber-500">{t.task_number}</td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      {t.vehicle?.vehicle_name} ({t.vehicle?.registration_number})
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{t.title}</div>
                      <div className="text-[10px] text-slate-400 capitalize">{t.task_type.replace('_', ' ')}</div>
                    </td>
                    <td className="py-3 px-4 uppercase font-bold text-[10px]">
                      <span className={`px-2 py-0.5 rounded ${t.priority === 'critical' ? 'bg-rose-500/10 text-rose-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono">{t.scheduled_date}</td>
                    <td className="py-3 px-4">{t.provider_name || 'In-House Service'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        t.status === 'completed' ? 'bg-emerald-500/10 text-emerald-500' :
                        t.status === 'in_progress' ? 'bg-blue-500/10 text-blue-500' :
                        'bg-amber-500/10 text-amber-500'
                      }`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {t.status !== 'completed' && (
                        <button
                          onClick={() => handleOpenCompleteModal(t)}
                          className="px-3 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle size={13} />
                          <span>Complete Task</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-slate-400 italic">No maintenance tasks scheduled.</div>
        )}
      </div>

      <NewTaskModal
        isOpen={isTaskModalOpen}
        vehicles={vehicles}
        onClose={() => setIsTaskModalOpen(false)}
        onSubmit={async (taskData) => {
          const res = await createMaintenanceTaskAction(taskData as any)
          if (!res?.success) {
            toast.error(res?.error || 'Failed to schedule maintenance task.')
            return res
          }
          toast.success('Maintenance task scheduled.')
          router.refresh()
          return res
        }}
      />

      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Complete Maintenance Task</h3>
                <p className="text-[11px] text-slate-500">
                  {completingTask.task_number} · {completingTask.vehicle?.registration_number || completingTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleConfirmCompleteTask} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Total Repair / Service Cost (LKR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={costInput}
                  onChange={(e) => setCostInput(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold text-slate-900 dark:text-white"
                  required
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={createExpenseInput}
                  onChange={(e) => setCreateExpenseInput(e.target.checked)}
                />
                <span>Record cost as Operating Expense in Finance</span>
              </label>

              {createExpenseInput && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Responsible Party (Cost Allocation)
                  </label>
                  <select
                    value={responsiblePartyInput}
                    onChange={(e) => setResponsiblePartyInput(e.target.value as 'company' | 'owner' | 'customer')}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="company">Company Expense</option>
                    <option value="owner">Vehicle Owner (Auto-Deduct in Monthly Payout)</option>
                    <option value="customer">Customer Recoverable</option>
                  </select>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingTask(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={completingBusy}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {completingBusy ? 'Completing...' : 'Complete & Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
