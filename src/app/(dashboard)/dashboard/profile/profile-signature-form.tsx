'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle, AlertCircle, Loader2, Save } from 'lucide-react'
import { SignatureUploadField } from '@/components/ui/signature-upload-field'
import { updateStaffProfileDetailsAction } from '../users/user-actions'

interface ProfileSignatureFormProps {
  profile: {
    id: string
    full_name: string
    email: string
    role: string
    phone: string | null
    designation: string | null
    nic?: string | null
    address?: string | null
    signature_url: string | null
  }
}

const DESIGNATION_SUGGESTIONS = [
  'Executive Operation',
  'Operations Manager',
  'Technical Officer',
  'Director',
  'Booking Coordinator',
  'Finance Officer',
]

export function ProfileSignatureForm({ profile }: ProfileSignatureFormProps) {
  const router = useRouter()
  const [fullName, setFullName] = useState(profile.full_name || '')
  const [phone, setPhone] = useState(profile.phone || '')
  const [designation, setDesignation] = useState(profile.designation || '')
  const [nic, setNic] = useState(profile.nic || '')
  const [address, setAddress] = useState(profile.address || '')
  const [currentSigUrl, setCurrentSigUrl] = useState<string | null>(profile.signature_url || null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSaved(false)

    try {
      const res = await updateStaffProfileDetailsAction({
        targetUserId: profile.id,
        fullName,
        phone,
        designation,
        nic,
        address,
        signatureUrl: currentSigUrl,
        removeSignature: !currentSigUrl,
      })
      if (!res.success || res.error) {
        setError(res.error || 'Failed to update profile.')
      } else {
        if (res.signatureUrl !== undefined) {
          setCurrentSigUrl(res.signatureUrl)
        }
        setSaved(true)
        router.refresh()
        setTimeout(() => setSaved(false), 4000)
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6 shadow-xs">
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2 font-semibold">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}
      {saved && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2 font-semibold">
          <CheckCircle size={15} />
          <span>Staff profile, designation, and digital signature saved successfully!</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            Full Name
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            Phone Number
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+94 77 xxx xxxx"
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            NIC Number (Printed under Lessor Execution)
          </label>
          <input
            type="text"
            value={nic}
            onChange={(e) => setNic(e.target.value)}
            placeholder="e.g. 881843935V"
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-400"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            Address (Optional — defaults to Branch Address)
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="146/5A, Dutugamunu Street, Kohuwala"
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Official Designation */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
          Official Designation (Printed on Extension Letters & Agreements)
        </label>
        <input
          type="text"
          value={designation}
          onChange={(e) => setDesignation(e.target.value)}
          placeholder="e.g. Executive Operation"
          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-400"
        />
        <div className="flex flex-wrap gap-1.5 pt-1">
          {DESIGNATION_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setDesignation(s)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/30 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Staff Digital Signature */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
        <SignatureUploadField
          label="Personal Digital Signature Image"
          helperText="Transparent PNG / White background recommended (Max 5MB). Embedded automatically on Extension Letters & Agreements issued under your name."
          value={currentSigUrl}
          onChange={setCurrentSigUrl}
          entityFolder="staff"
          entityId={profile.id}
          allowDraw
        />
      </div>

      <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{saving ? 'Saving...' : 'Save Profile & Signature'}</span>
        </button>
      </div>
    </form>
  )
}
