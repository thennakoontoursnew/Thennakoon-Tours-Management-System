'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Plus, Phone, MessageSquare, UserPlus, FileText, CheckCircle2 } from 'lucide-react'
import { NewLeadModal } from '@/components/crm/new-lead-modal'
import { normalizePhone } from '@/lib/crm/crm-service'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'
import {
  DIVISION_META,
  normalizeBusinessDivision,
  type BusinessDivision,
  type DivisionAccess,
} from '@/lib/divisions/division-config'

interface LeadItem {
  id: string
  lead_number?: string | null
  business_division?: string | null
  prospect_name?: string | null
  customer_id?: string | null
  mobile?: string | null
  whatsapp?: string | null
  source?: string | null
  source_detail?: string | null
  interested_vehicle_name?: string | null
  priority?: string | null
  status: string
}

interface LeadsClientWrapperProps {
  leads: LeadItem[]
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}

export function LeadsClientWrapper({
  leads,
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
}: LeadsClientWrapperProps) {
  const router = useRouter()
  const [isModalOpen, setIsModalOpen] = useState(false)

  const handleStatusChange = async (leadId: string, newStatus: string) => {
    try {
      let reason: string | undefined
      if (newStatus === 'lost') {
        const promptReason = prompt('Please enter the reason for marking this lead as LOST (e.g. Price, Vehicle Unavailable, Competitor):', 'Price')
        if (!promptReason) return
        reason = promptReason
      }

      const res = await apiRequestJson('/api/leads', 'PATCH', {
        action: 'status',
        leadId,
        status: newStatus,
        lostReason: reason,
      })

      if (!res?.success) {
        toast.error(res?.error || 'Failed to update lead status.')
        return
      }

      toast.success(`Lead status updated to ${newStatus.replace('_', ' ').toUpperCase()}.`)
      router.refresh()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update lead status.')
    }
  }

  const handleConvert = async (leadId: string) => {
    try {
      const res = await apiRequestJson<{ customer_id?: string }>('/api/leads', 'PATCH', {
        action: 'convert',
        leadId,
      })
      if (!res?.success) {
        toast.error(res?.error || 'Failed to convert lead to customer.')
        return
      }
      if (res.customer_id) {
        toast.success('Lead converted into a customer profile.')
        router.push(`/dashboard/customers/${res.customer_id}`)
        router.refresh()
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to convert lead to customer.')
    }
  }

  return (
    <>
      <div className="flex justify-end">
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          <Plus size={16} />
          <span>New Lead Enquiry</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {leads && leads.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[1000px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                  <th className="py-3.5 px-4 w-[130px]">Lead Number</th>
                  <th className="py-3.5 px-4 w-[160px]">Prospect Name</th>
                  <th className="py-3.5 px-4 w-[160px]">Contact Info</th>
                  <th className="py-3.5 px-4 w-[110px]">Source</th>
                  <th className="py-3.5 px-4 w-[150px]">Interested Vehicle</th>
                  <th className="py-3.5 px-4 w-[100px]">Priority</th>
                  <th className="py-3.5 px-4 w-[140px]">Pipeline Status</th>
                  <th className="py-3.5 px-4 text-right min-w-[240px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                {leads.map((l) => {
                  const phoneNorm = normalizePhone(l.whatsapp || l.mobile)
                  const waUrl = phoneNorm.e164 ? `https://wa.me/${phoneNorm.e164.replace('+', '')}` : null
                  const leadDiv = normalizeBusinessDivision(l.business_division)
                  const divMeta = DIVISION_META[leadDiv]

                  return (
                    <tr key={l.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span>{l.lead_number}</span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${divMeta.badgeClasses}`}
                          >
                            {divMeta.shortLabel}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{l.prospect_name}</span>
                          {l.customer_id && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                              Linked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <Phone size={12} className="text-slate-400 shrink-0" />
                          <span>{l.mobile}</span>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-500 hover:text-emerald-600 p-0.5 shrink-0"
                              title="Open WhatsApp Chat"
                            >
                              <MessageSquare size={13} />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-medium">
                        {l.source === 'ikman_lk' ? (
                          'ikman.lk'
                        ) : l.source === 'other' && l.source_detail ? (
                          <div className="space-y-0.5">
                            <span className="block text-slate-900 dark:text-white font-semibold">{l.source_detail}</span>
                            <span className="block text-[10px] text-slate-400">Other</span>
                          </div>
                        ) : l.source ? (
                          <span className="capitalize whitespace-nowrap">{String(l.source).replace(/_/g, ' ')}</span>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                        {l.interested_vehicle_name || 'General Inquiry'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            l.priority === 'urgent'
                              ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                              : l.priority === 'high'
                              ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {l.priority || 'medium'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <select
                          value={l.status}
                          onChange={(e) => handleStatusChange(l.id, e.target.value)}
                          className={`py-1 px-2.5 rounded-lg text-xs font-bold border uppercase cursor-pointer focus:outline-none focus:ring-1 focus:ring-amber-400 transition-colors ${
                            l.status === 'won'
                              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                              : l.status === 'lost'
                              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                              : l.status === 'quotation_sent'
                              ? 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                              : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                          }`}
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="qualified">Qualified</option>
                          <option value="quotation_sent">Quotation Sent</option>
                          <option value="negotiating">Negotiating</option>
                          <option value="won">Won</option>
                          <option value="lost">Lost</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          {!l.customer_id && (
                            <button
                              type="button"
                              onClick={() => handleConvert(l.id)}
                              className="h-8 px-2.5 text-xs font-bold text-purple-700 dark:text-purple-300 bg-purple-500/10 border border-purple-500/20 hover:bg-purple-500/20 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              title="Convert Prospect into Customer record"
                            >
                              <UserPlus size={13} />
                              <span>Convert to Customer</span>
                            </button>
                          )}
                          <Link
                            href={`/dashboard/quotations/new?lead_id=${l.id}&customer_id=${l.customer_id || ''}&division=${l.business_division || activeDivision}`}
                            className="h-8 px-2.5 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-400/30 hover:bg-amber-500/20 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <FileText size={13} />
                            <span>Create Quotation</span>
                          </Link>
                          <Link
                            href={`/dashboard/bookings/new?lead_id=${l.id}&customer_id=${l.customer_id || ''}&division=${l.business_division || activeDivision}`}
                            className="h-8 px-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            title="Directly convert Lead into a Booking"
                          >
                            <CheckCircle2 size={13} />
                            <span>Convert to Booking</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center space-y-2">
            <MessageSquare size={32} className="mx-auto text-slate-400" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No Leads Recorded</p>
            <p className="text-xs text-slate-400">Capture new enquiries to populate your sales CRM pipeline.</p>
          </div>
        )}
      </div>

      <NewLeadModal
        key={`${isModalOpen ? 'open' : 'closed'}-${activeDivision}`}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        activeDivision={activeDivision}
        divisionAccess={divisionAccess}
        onSubmit={async (leadData) => {
          const res = await apiRequestJson<{ lead?: { lead_number?: string } }>('/api/leads', 'POST', leadData)
          if (!res?.success) {
            toast.error(res?.error || 'Failed to create lead record.')
            return res
          }
          toast.success(
            res.lead?.lead_number
              ? `Lead ${res.lead.lead_number} created.`
              : 'Lead enquiry created.'
          )
          router.refresh()
          return res
        }}
      />
    </>
  )
}
