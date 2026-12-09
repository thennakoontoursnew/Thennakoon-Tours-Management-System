'use client'

import { useState } from 'react'
import { Bell, X, AlertTriangle } from 'lucide-react'
import {
  SearchableVehicleCombobox,
  type SearchableVehicleOption,
} from '@/components/shared/searchable-vehicle-combobox'

interface NewReminderModalProps {
  isOpen: boolean
  vehicles?: SearchableVehicleOption[]
  onClose: () => void
  onSubmit: (reminderData: {
    title: string
    message: string
    reminder_type: string
    entity_type?: string
    entity_id?: string | null
    priority: string
    due_at: string
    metadata?: Record<string, unknown>
  }) => Promise<{ success?: boolean; error?: string } | void>
}

export function NewReminderModal({ isOpen, vehicles = [], onClose, onSubmit }: NewReminderModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [reminderType, setReminderType] = useState('general')
  const [vehicleId, setVehicleId] = useState('')
  const [priority, setPriority] = useState('normal')
  const [dueAt, setDueAt] = useState(new Date().toISOString().slice(0, 10))
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')

  if (!isOpen) return null

  const handleClose = () => {
    if (loading) return
    setErrorMsg(null)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!title.trim()) {
      setErrorMsg('Reminder title is required.')
      return
    }

    setLoading(true)
    try {
      const selectedVehicle = vehicleId ? vehicles.find((v) => v.id === vehicleId) || null : null
      const res = await onSubmit({
        title: title.trim(),
        message: message.trim() || title.trim(),
        reminder_type: reminderType,
        ...(selectedVehicle ? { entity_type: 'vehicle', entity_id: selectedVehicle.id } : {}),
        priority,
        due_at: `${dueAt}T09:00:00.000Z`,
        metadata: {
          ...(contactName.trim() ? { contact_name: contactName.trim() } : {}),
          ...(contactPhone.trim() ? { contact_phone: contactPhone.trim() } : {}),
          ...(selectedVehicle
            ? {
                vehicle_id: selectedVehicle.id,
                vehicle_reg_no: selectedVehicle.registration_number || '',
                vehicle_name: selectedVehicle.vehicle_name || '',
              }
            : {}),
        },
      })
      if (res && res.success === false) {
        setErrorMsg(res.error || 'Failed to create reminder.')
        return
      }
      setTitle('')
      setMessage('')
      setVehicleId('')
      setContactName('')
      setContactPhone('')
      onClose()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create reminder')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl space-y-0">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <Bell size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Create Manual Staff Reminder</h2>
              <p className="text-[11px] text-slate-400">Set staff task alerts, payment follow-ups, or customer calls</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Reminder Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Call Mr. Perera regarding KDH deposit receipt"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              required
            />
          </div>

          {vehicles.length > 0 && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Link Fleet Vehicle (Optional)
              </label>
              <SearchableVehicleCombobox
                vehicles={vehicles}
                value={vehicleId}
                onChange={setVehicleId}
                availableOnly={false}
                placeholder="Search vehicle by Reg No, Model, or Code..."
                triggerPlaceholder="-- Optional: Link a Fleet Vehicle --"
                emptyOptionLabel="-- No Specific Vehicle --"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Reminder Category</label>
              <select
                value={reminderType}
                onChange={(e) => setReminderType(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="general">General Operational Task</option>
                <option value="payment_followup">Payment Follow-up</option>
                <option value="lead_followup">Lead Enquiry Follow-up</option>
                <option value="booking_pickup">Booking Airport Pickup</option>
                <option value="vehicle_compliance">Vehicle Document Renewal</option>
                <option value="maintenance_due">Maintenance / Service Task</option>
                <option value="user_agreement_expiry">User Agreement Follow-up</option>
                <option value="owner_agreement_expiry">Owner Agreement Follow-up</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-bold"
              >
                <option value="low">Low Priority</option>
                <option value="normal">Normal</option>
                <option value="high">High Priority</option>
                <option value="critical">Critical Urgent</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Recipient Name (Optional)
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Customer / Owner name"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                WhatsApp / SMS Number
              </label>
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="077XXXXXXX"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Due Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Description / Action Notes</label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Record details of what needs to be verified..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer"
            >
              {loading ? 'Saving...' : 'Set Reminder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
