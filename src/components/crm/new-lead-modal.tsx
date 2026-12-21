'use client'

import { useRef, useState } from 'react'
import { Plus, X, AlertTriangle } from 'lucide-react'
import { toast } from '@/components/ui/app-toast'
import { DIVISION_META, type BusinessDivision, type DivisionAccess } from '@/lib/divisions/division-config'

interface NewLeadModalProps {
  isOpen: boolean
  onClose: () => void
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
  onSubmit: (leadData: Record<string, unknown>) => Promise<{ success?: boolean; error?: string } | void>
}

export function NewLeadModal({
  isOpen,
  onClose,
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
  onSubmit,
}: NewLeadModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [businessDivision, setBusinessDivision] = useState<BusinessDivision>(
    divisionAccess === 'rent_a_car' || divisionAccess === 'hiring' ? divisionAccess : activeDivision
  )
  const [prospectName, setProspectName] = useState('')
  const [mobile, setMobile] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [email, setEmail] = useState('')
  const [source, setSource] = useState('whatsapp')
  const [sourceDetail, setSourceDetail] = useState('')
  const [interestedVehicle, setInterestedVehicle] = useState('')
  const [pickupDate, setPickupDate] = useState('')
  const [returnDate, setReturnDate] = useState('')
  const [estimatedBudget, setEstimatedBudget] = useState('')
  const [notes, setNotes] = useState('')
  const [priority, setPriority] = useState('medium')

  const prospectRef = useRef<HTMLInputElement>(null)
  const sourceDetailRef = useRef<HTMLInputElement>(null)
  const mobileRef = useRef<HTMLInputElement>(null)
  const returnDateRef = useRef<HTMLInputElement>(null)

  if (!isOpen) return null

  const resetForm = () => {
    setProspectName('')
    setMobile('')
    setWhatsapp('')
    setEmail('')
    setSource('whatsapp')
    setSourceDetail('')
    setInterestedVehicle('')
    setPickupDate('')
    setReturnDate('')
    setEstimatedBudget('')
    setNotes('')
    setPriority('medium')
    setErrorMsg(null)
    setFieldErrors({})
  }

  const handleClose = () => {
    if (loading) return
    setErrorMsg(null)
    setFieldErrors({})
    onClose()
  }

  const focusField = (el: HTMLElement | null) => {
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.focus()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    const errors: Record<string, string> = {}

    const trimmedName = prospectName.trim()
    const trimmedMobile = mobile.trim()
    const trimmedSourceDetail = sourceDetail.trim()

    if (!trimmedName) errors.prospect_name = 'This field is required'
    if (source === 'other' && !trimmedSourceDetail) errors.source_detail = 'Please specify custom lead source'
    if (!trimmedMobile) errors.mobile = 'This field is required'
    if (pickupDate && returnDate && returnDate < pickupDate) {
      errors.return_date = 'Return date cannot be earlier than pickup date'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      const firstMsg = Object.values(errors)[0]
      setErrorMsg(`Please complete all required fields (${firstMsg}).`)
      toast.error('Please fill in all required fields highlighted in red.')
      if (errors.prospect_name) focusField(prospectRef.current)
      else if (errors.source_detail) focusField(sourceDetailRef.current)
      else if (errors.mobile) focusField(mobileRef.current)
      else if (errors.return_date) focusField(returnDateRef.current)
      return
    }

    setFieldErrors({})
    setLoading(true)
    try {
      const result = await onSubmit({
        business_division: businessDivision,
        prospect_name: trimmedName,
        mobile: trimmedMobile,
        whatsapp: whatsapp.trim() || trimmedMobile,
        email: email.trim() || null,
        source,
        source_detail: source === 'other' ? trimmedSourceDetail : null,
        interested_vehicle_name: interestedVehicle.trim() || null,
        pickup_date: pickupDate || null,
        return_date: returnDate || null,
        estimated_budget: estimatedBudget ? Number(estimatedBudget) : null,
        notes: notes.trim() || null,
        priority,
        status: 'new',
      })
      if (result && result.success === false) {
        setErrorMsg(result.error || 'Failed to create lead record.')
        return
      }
      resetForm()
      onClose()
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create lead record.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl space-y-0">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <Plus size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">Capture New Enquiry / Lead</h2>
              <p className="text-[11px] text-slate-400">Record incoming prospect details into the CRM pipeline</p>
            </div>
          </div>
          <button type="button" onClick={handleClose} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Division</span>
            {divisionAccess === 'both' ? (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 gap-1">
                {(['rent_a_car', 'hiring'] as const).map((div) => (
                  <button
                    key={div}
                    type="button"
                    onClick={() => setBusinessDivision(div)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      businessDivision === div
                        ? div === 'hiring'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-400 text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {DIVISION_META[div].shortLabel}
                  </button>
                ))}
              </div>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {DIVISION_META[businessDivision].shortLabel}
              </span>
            )}
          </div>
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Prospect Name <span className="text-rose-500">*</span></label>
              <input
                ref={prospectRef}
                type="text"
                value={prospectName}
                onChange={(e) => {
                  setProspectName(e.target.value)
                  if (fieldErrors.prospect_name) setFieldErrors((p) => ({ ...p, prospect_name: '' }))
                }}
                placeholder="e.g. Kasun Perera"
                className={`w-full p-2.5 bg-slate-50 dark:bg-slate-850 border rounded-xl text-xs text-slate-900 dark:text-white ${
                  fieldErrors.prospect_name ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-slate-200 dark:border-slate-700'
                }`}
                required
              />
              {fieldErrors.prospect_name && (
                <p className="mt-1 text-[10px] font-semibold text-rose-600">{fieldErrors.prospect_name}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Lead Source <span className="text-rose-500">*</span></label>
              <select
                value={source}
                onChange={(e) => {
                  const val = e.target.value
                  setSource(val)
                  if (val !== 'other') {
                    setSourceDetail('')
                    if (fieldErrors.source_detail) setFieldErrors((p) => ({ ...p, source_detail: '' }))
                  }
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="whatsapp">WhatsApp Enquiry</option>
                <option value="phone_call">Phone Call</option>
                <option value="facebook">Facebook Marketing</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="website">Website Form</option>
                <option value="google">Google Search</option>
                <option value="ikman_lk">ikman.lk</option>
                <option value="walk_in">Walk-in</option>
                <option value="referral">Customer Referral</option>
                <option value="existing_customer">Existing Customer</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          {source === 'other' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Custom Lead Source <span className="text-rose-500">*</span>
              </label>
              <input
                ref={sourceDetailRef}
                type="text"
                value={sourceDetail}
                onChange={(e) => {
                  setSourceDetail(e.target.value)
                  if (fieldErrors.source_detail) setFieldErrors((p) => ({ ...p, source_detail: '' }))
                }}
                placeholder="Specify Lead Source (e.g., Partner Hotel, Brochure, LinkedIn)"
                className={`w-full p-2.5 bg-slate-50 dark:bg-slate-850 border rounded-xl text-xs text-slate-900 dark:text-white ${
                  fieldErrors.source_detail ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-slate-200 dark:border-slate-700'
                }`}
                required
              />
              {fieldErrors.source_detail && (
                <p className="mt-1 text-[10px] font-semibold text-rose-600">{fieldErrors.source_detail}</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Mobile Number <span className="text-rose-500">*</span></label>
              <input
                ref={mobileRef}
                type="text"
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value)
                  if (fieldErrors.mobile) setFieldErrors((p) => ({ ...p, mobile: '' }))
                }}
                placeholder="e.g. 0777123456"
                className={`w-full p-2.5 bg-slate-50 dark:bg-slate-850 border rounded-xl font-mono text-xs text-slate-900 dark:text-white ${
                  fieldErrors.mobile ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-slate-200 dark:border-slate-700'
                }`}
                required
              />
              {fieldErrors.mobile && (
                <p className="mt-1 text-[10px] font-semibold text-rose-600">{fieldErrors.mobile}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">WhatsApp Number</label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Same as mobile if empty"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Interested Vehicle / Category</label>
              <input
                type="text"
                value={interestedVehicle}
                onChange={(e) => setInterestedVehicle(e.target.value)}
                placeholder="e.g. Toyota KDH Van / Prius"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Priority Level</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
                <option value="urgent">Urgent / Hot Lead</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Estimated Pickup Date</label>
              <input
                type="date"
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Estimated Return Date</label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Enquiry Notes & Special Requests</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record trip details, pickup location, or budget expectations..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Creating...' : 'Create Lead Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
