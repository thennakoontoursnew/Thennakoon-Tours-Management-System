'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Users,
  Plus,
  ChevronRight,
  ScrollText,
  Receipt,
  CheckCircle2,
  UserRoundSearch,
  ExternalLink,
} from 'lucide-react'
import { createCustomerPortalLeadAction, approveSelfBookingRequestAction } from '../portal-actions'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'

interface CustomerPortalClientProps {
  portalData: any
  selectedCustomerId: string
  selfBookings: any[]
  categories: any[]
  vehicles: any[]
}

export function CustomerPortalClient({
  portalData,
  selectedCustomerId,
  selfBookings,
  vehicles,
}: CustomerPortalClientProps) {
  const router = useRouter()
  const [showInquiryModal, setShowInquiryModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const selectedCustomer = portalData.customer
  const customers = portalData.customers || []
  const activeBookings = portalData.activeBookings || []
  const pastBookings = portalData.pastBookings || []
  const invoices = portalData.invoices || []
  const agreements = portalData.agreements || []
  const leads = portalData.leads || []

  // Request New Booking / Extension Lead Form State
  const [enquiryType, setEnquiryType] = useState<'new_booking' | 'extension'>('new_booking')
  const [customerName, setCustomerName] = useState(selectedCustomer?.full_name || '')
  const [customerMobile, setCustomerMobile] = useState(selectedCustomer?.mobile || selectedCustomer?.whatsapp || '')
  const [customerEmail, setCustomerEmail] = useState(selectedCustomer?.email || '')
  const [pickupLoc, setPickupLoc] = useState('')
  const [dropoffLoc, setDropoffLoc] = useState('')
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10))
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10))
  const [interestedVehicle, setInterestedVehicle] = useState('')
  const [notes, setNotes] = useState('')

  const handleOpenModal = () => {
    setCustomerName(selectedCustomer?.full_name || '')
    setCustomerMobile(selectedCustomer?.mobile || selectedCustomer?.whatsapp || '')
    setCustomerEmail(selectedCustomer?.email || '')
    setShowInquiryModal(true)
  }

  const handleSwitchCustomer = (nextId: string) => {
    if (!nextId) {
      router.push('/dashboard/portals/customer')
    } else {
      router.push(`/dashboard/portals/customer?customerId=${nextId}`)
    }
  }

  const handleLeadInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res = await createCustomerPortalLeadAction({
        customer_id: selectedCustomerId || null,
        prospect_name: customerName,
        mobile: customerMobile,
        email: customerEmail || null,
        enquiry_type: enquiryType,
        interested_vehicle_name: interestedVehicle || null,
        pickup_location: pickupLoc || null,
        destination: dropoffLoc || null,
        pickup_date: startDate || null,
        return_date: endDate || null,
        notes: notes || null,
      })

      if (res.success && res.lead) {
        setShowInquiryModal(false)
        setNotes('')
        setToast(
          `Inquiry ${res.lead.lead_number} submitted cleanly into CRM Leads (/dashboard/leads)!`
        )
        router.refresh()
      } else {
        alert(res.error || 'Failed to submit inquiry')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleApproveRequest = async (id: string) => {
    setApprovingId(id)
    try {
      const res = await approveSelfBookingRequestAction(id)
      if (res.success) {
        router.refresh()
      } else {
        alert(res.error || 'Approval failed')
      }
    } finally {
      setApprovingId(null)
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Request New Booking / Extension Modal */}
      {showInquiryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-base">
                  Request New Booking / Rental Extension
                </h3>
                <p className="text-[11px] text-slate-400">
                  Creates an active Lead in CRM &amp; Enquiries for immediate staff follow-up
                </p>
              </div>
              <button
                onClick={() => setShowInquiryModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleLeadInquirySubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEnquiryType('new_booking')}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    enquiryType === 'new_booking'
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  New Vehicle Booking
                </button>
                <button
                  type="button"
                  onClick={() => setEnquiryType('extension')}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    enquiryType === 'extension'
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Rental Extension Request
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Ruwan Perera"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Mobile / WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    placeholder="077XXXXXXX"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Vehicle / Preference
                  </label>
                  <SearchableVehicleCombobox
                    vehicles={vehicles}
                    value={
                      vehicles.find((v) => `${v.vehicle_name} (${v.registration_number})` === interestedVehicle)
                        ?.id || ''
                    }
                    onChange={(vid) => {
                      if (!vid) {
                        setInterestedVehicle('')
                        return
                      }
                      const match = vehicles.find((v) => v.id === vid)
                      setInterestedVehicle(match ? `${match.vehicle_name} (${match.registration_number})` : '')
                    }}
                    availableOnly={false}
                    placeholder="Search vehicle by Reg No or Name..."
                    triggerPlaceholder="Any Available Vehicle"
                    emptyOptionLabel="Any Available Vehicle"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Pickup Location
                  </label>
                  <input
                    type="text"
                    value={pickupLoc}
                    onChange={(e) => setPickupLoc(e.target.value)}
                    placeholder="e.g. BIA Airport / Kohuwala"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Destination / Dropoff
                  </label>
                  <input
                    type="text"
                    value={dropoffLoc}
                    onChange={(e) => setDropoffLoc(e.target.value)}
                    placeholder="e.g. Kandy / Ella / Colombo"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {enquiryType === 'extension' ? 'Extension From Date' : 'Pickup Date'}
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {enquiryType === 'extension' ? 'Requested New Return Date' : 'Return Date'}
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Notes / Extension Details
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share preferred driver option, mileage estimate, or existing agreement ref..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowInquiryModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 transition-all cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Request to Leads'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header + Customer Preview Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users size={24} className="text-amber-500" /> Customer Self-Service Portal
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            View active &amp; past bookings, invoices &amp; balances, rental agreements, or submit a new booking / extension request.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-bold text-slate-400">Preview as Customer:</span>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSwitchCustomer(e.target.value)}
              className="bg-transparent text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="">All Customers (Overview)</option>
              {customers.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} {c.customer_code ? `(${c.customer_code})` : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleOpenModal}
            className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:bg-amber-300 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus size={15} /> Request Booking / Extension
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{toast}</span>
          </div>
          <Link href="/dashboard/leads" className="underline font-bold inline-flex items-center gap-1 shrink-0">
            Open Leads <ExternalLink size={12} />
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Active / Past Bookings</span>
          <span className="font-mono font-black text-slate-900 dark:text-white text-xl">
            {activeBookings.length} / {pastBookings.length}
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-500 block">Invoice Balance Due</span>
          <span className="font-mono font-black text-rose-500 text-base">
            LKR {(portalData.totalOutstanding || 0).toLocaleString()}
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Rental Agreements</span>
          <span className="font-mono font-black text-blue-500 text-xl">{agreements.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Inquiries &amp; Requests</span>
          <span className="font-mono font-black text-amber-500 text-xl">
            {leads.length + selfBookings.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active & Past Bookings */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">Active &amp; Past Bookings</h2>
            <span className="text-xs text-slate-400">
              {activeBookings.length} active • {pastBookings.length} past
            </span>
          </div>

          {activeBookings.length === 0 && pastBookings.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">No bookings found for selection.</div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {[...activeBookings, ...pastBookings].slice(0, 15).map((b: any) => (
                <Link
                  key={b.id}
                  href={`/dashboard/bookings/${b.id}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-amber-400/50 hover:bg-amber-500/5 transition-all group"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                        {b.booking_number}
                      </span>
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 uppercase">
                        {b.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {b.pickup_location || 'Pickup'} → {b.dropoff_location || 'Dropoff'}
                    </div>
                    <div className="text-[10px] text-amber-600 dark:text-amber-400">
                      {b.customer?.full_name || 'Customer'} • {b.rental_start_at?.slice(0, 10)} to{' '}
                      {b.rental_end_at?.slice(0, 10)}
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400 group-hover:text-amber-500" />
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Invoices & Payment Balance */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Receipt size={15} className="text-rose-500" />
              <span>Invoices &amp; Payment Balances</span>
            </h2>
            <span className="text-xs text-slate-400">{invoices.length} invoices</span>
          </div>

          {invoices.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">No invoices issued yet.</div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {invoices.slice(0, 15).map((inv: any) => {
                const cur = inv.currency || 'LKR'
                const bal = Number(inv.balance_due || 0)
                return (
                  <Link
                    key={inv.id}
                    href={`/dashboard/invoices/${inv.id}/preview`}
                    className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-amber-400/50 transition-all"
                  >
                    <div>
                      <div className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                        {inv.invoice_number}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {inv.customer?.full_name || 'Customer'} • Due: {inv.due_date || 'N/A'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                        {cur} {Number(inv.grand_total || 0).toLocaleString()}
                      </div>
                      <div
                        className={`text-[10px] font-mono font-bold ${
                          bal > 0 ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {bal > 0 ? `Due: ${cur} ${bal.toLocaleString()}` : 'PAID'}
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Rental Agreements */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <ScrollText size={15} className="text-blue-500" />
              <span>Rental Agreements</span>
            </h2>
            <span className="text-xs text-slate-400">{agreements.length} agreements</span>
          </div>

          {agreements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">No rental agreements recorded yet.</div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {agreements.map((agr: any) => (
                <Link
                  key={agr.id}
                  href={`/dashboard/agreements/${agr.id}/preview`}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-amber-400/50 transition-all"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                        {agr.agreement_number}
                      </span>
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 uppercase">
                        {agr.status}
                      </span>
                      {agr.is_extended && (
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-violet-500/10 text-violet-500 uppercase">
                          Extended
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {agr.vehicle_snapshot?.registration_number || 'Vehicle'} • {agr.rental_start_at?.slice(0, 10)} →{' '}
                      {agr.rental_end_at?.slice(0, 10)}
                    </div>
                  </div>
                  <ChevronRight size={15} className="text-slate-400" />
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Portal Inquiries (Leads) & Legacy Self-Bookings */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <UserRoundSearch size={15} className="text-amber-500" />
              <span>Booking &amp; Extension Inquiries (CRM Leads)</span>
            </h2>
            <Link href="/dashboard/leads" className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline">
              Open Leads
            </Link>
          </div>

          {leads.length === 0 && selfBookings.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">
              No inquiries yet. Click &ldquo;Request Booking / Extension&rdquo; above to create one.
            </div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {leads.map((l: any) => (
                <div
                  key={l.id}
                  className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{l.lead_number}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 text-[9px] font-bold uppercase">
                        {l.enquiry_type || 'rental'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[9px] font-bold uppercase">
                        {l.status}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">{l.prospect_name}</div>
                    <div className="text-[10px] text-slate-400">
                      {l.interested_vehicle_name || 'Any vehicle'} • {l.pickup_date || 'Flexible'} →{' '}
                      {l.return_date || 'TBD'}
                    </div>
                  </div>
                </div>
              ))}

              {selfBookings.map((req: any) => (
                <div
                  key={req.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30 gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {req.request_number}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 text-[9px] font-bold uppercase">
                        {req.status}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {req.customer_name} ({req.customer_mobile})
                    </div>
                  </div>
                  {req.status === 'pending' && (
                    <button
                      onClick={() => handleApproveRequest(req.id)}
                      disabled={approvingId === req.id}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-[11px] font-bold hover:bg-emerald-600 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {approvingId === req.id ? 'Approving...' : 'Approve & Convert'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
