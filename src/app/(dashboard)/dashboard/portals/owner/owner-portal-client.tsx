'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Car,
  ScrollText,
  Banknote,
  ShieldCheck,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
} from 'lucide-react'

type JoinedOwner = { full_name?: string | null } | Array<{ full_name?: string | null }> | null | undefined

function getJoinedOwnerName(owner: JoinedOwner): string {
  if (!owner) return ''
  if (Array.isArray(owner)) return owner[0]?.full_name || ''
  return owner.full_name || ''
}

interface OwnerPortalOwner {
  id: string
  full_name: string
  owner_number?: string | null
}

interface OwnerPortalVehicle {
  id: string
  vehicle_name: string
  registration_number: string
  status?: string | null
  current_mileage?: number | null
  service_due_mileage?: number | null
  next_service_date?: string | null
  insurance_expiry?: string | null
  revenue_license_expiry?: string | null
  emission_test_expiry?: string | null
  owner?: JoinedOwner
}

interface OwnerPortalAgreement {
  id: string
  agreement_number: string
  agreement_start_date: string
  agreement_end_date?: string | null
  settlement_rule?: string | null
  revenue_share_pct?: number | null
  fixed_monthly_amount?: number | null
  status: string
  is_extended?: boolean | null
  owner?: JoinedOwner
}

interface OwnerPortalPayout {
  id: string
  payout_number: string
  period_start: string
  period_end: string
  net_payout: number
  status: string
  owner?: JoinedOwner
}

interface OwnerPortalStatement {
  id: string
  statement_number: string
  period_start: string
  period_end: string
  earnings?: number | null
  closing_balance?: number | null
  owner?: JoinedOwner
}

interface OwnerPortalClientProps {
  portalData: {
    owners: OwnerPortalOwner[]
    vehicles: OwnerPortalVehicle[]
    agreements: OwnerPortalAgreement[]
    payouts: OwnerPortalPayout[]
    statements: OwnerPortalStatement[]
    totalPaid: number
    totalPending: number
  }
  selectedOwnerId: string
}

function getComplianceBadge(dateStr?: string | null) {
  if (!dateStr) {
    return { label: 'Not Set', cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' }
  }
  const todayStr = new Date().toISOString().slice(0, 10)
  const d30Str = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  if (dateStr < todayStr) {
    return { label: `Expired (${dateStr})`, cls: 'bg-rose-500/10 text-rose-500 border border-rose-500/20' }
  }
  if (dateStr <= d30Str) {
    return { label: `Due Soon (${dateStr})`, cls: 'bg-amber-500/10 text-amber-600 border border-amber-500/20' }
  }
  return { label: `Valid (${dateStr})`, cls: 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20' }
}

export function OwnerPortalClient({ portalData, selectedOwnerId }: OwnerPortalClientProps) {
  const router = useRouter()

  const owners = portalData.owners || []
  const vehicles = portalData.vehicles || []
  const agreements = portalData.agreements || []
  const payouts = portalData.payouts || []
  const statements = portalData.statements || []

  const handleOwnerChange = (nextId: string) => {
    if (!nextId) router.push('/dashboard/portals/owner')
    else router.push(`/dashboard/portals/owner?ownerId=${nextId}`)
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header & Owner Preview Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck size={24} className="text-amber-500" /> Vehicle Owner Partner Portal
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Registered fleet vehicles &amp; live status, active owner agreements, monthly payouts &amp; statements, and service/document expiry monitoring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-bold text-slate-400">Preview as Owner:</span>
            <select
              value={selectedOwnerId}
              onChange={(e) => handleOwnerChange(e.target.value)}
              className="bg-transparent text-slate-900 dark:text-white text-xs font-bold focus:outline-none"
            >
              <option value="">All Vehicle Owners ({owners.length})</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name} ({o.owner_number})
                </option>
              ))}
            </select>
          </div>

          <Link
            href="/dashboard/fleet/owners"
            className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 transition-all shadow-xs"
          >
            Manage Owners
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Registered Fleet</span>
          <span className="font-mono font-black text-blue-500 text-xl">{vehicles.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-violet-500 block">Owner Agreements</span>
          <span className="font-mono font-black text-violet-500 text-xl">{agreements.length}</span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Total Paid Out</span>
          <span className="font-mono font-black text-emerald-500 text-base">
            LKR {Number(portalData.totalPaid || 0).toLocaleString()}
          </span>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Pending Payouts</span>
          <span className="font-mono font-black text-amber-500 text-base">
            LKR {Number(portalData.totalPending || 0).toLocaleString()}
          </span>
        </div>
      </div>

      {/* Registered Fleet Vehicles + Document & Service Expiry Status */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
            <Car size={16} className="text-amber-500" />
            <span>Registered Vehicles, Current Status &amp; Service / Document Compliance</span>
          </h2>
          <span className="text-xs text-slate-400">{vehicles.length} vehicles</span>
        </div>

        {vehicles.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 italic">
            No partner vehicles linked yet. Assign an owner in Vehicle Registration or Fleet Owners.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[880px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Insurance Expiry</th>
                  <th className="py-3 px-4">Revenue License</th>
                  <th className="py-3 px-4">Emission Test</th>
                  <th className="py-3 px-4">Service Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                {vehicles.map((v) => {
                  const ins = getComplianceBadge(v.insurance_expiry)
                  const rev = getComplianceBadge(v.revenue_license_expiry)
                  const emi = getComplianceBadge(v.emission_test_expiry)
                  const currKm = Number(v.current_mileage || 0)
                  const dueKm = Number(v.service_due_mileage || 0)
                  const serviceDueSoon = dueKm > 0 && currKm >= dueKm - 500

                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-850/40">
                      <td className="py-3 px-4">
                        <Link
                          href={`/dashboard/vehicles/${v.id}`}
                          className="font-bold text-slate-900 dark:text-white hover:text-amber-500"
                        >
                          {v.vehicle_name} ({v.registration_number})
                        </Link>
                        {getJoinedOwnerName(v.owner) && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">
                            {getJoinedOwnerName(v.owner)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            v.status === 'available'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : v.status === 'maintenance'
                              ? 'bg-rose-500/10 text-rose-500'
                              : 'bg-amber-500/10 text-amber-600'
                          }`}
                        >
                          {v.status || 'available'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${ins.cls}`}>
                          {ins.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${rev.cls}`}>
                          {rev.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${emi.cls}`}>
                          {emi.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1 text-[11px]">
                          {serviceDueSoon ? (
                            <AlertTriangle size={13} className="text-amber-500 shrink-0" />
                          ) : (
                            <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                          )}
                          <span className="font-mono">
                            {currKm.toLocaleString()} {dueKm > 0 ? `/ ${dueKm.toLocaleString()} Km` : 'Km'}
                          </span>
                        </div>
                        {v.next_service_date && (
                          <div className="text-[10px] text-slate-400">Next Date: {v.next_service_date}</div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Agreements + Monthly Payouts & Statements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Owner Agreements */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <ScrollText size={16} className="text-violet-500" />
              <span>Owner Agreements</span>
            </h2>
            <span className="text-xs text-slate-400">{agreements.length} agreements</span>
          </div>

          {agreements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">No owner agreements found.</div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {agreements.map((agr) => (
                <Link
                  key={agr.id}
                  href={`/dashboard/agreements/owner/${agr.id}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-amber-400/50 transition-all"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                        {agr.agreement_number}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 text-[9px] font-bold uppercase">
                        {agr.status}
                      </span>
                      {agr.is_extended && (
                        <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-500 text-[9px] font-bold uppercase">
                          Extended
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {getJoinedOwnerName(agr.owner) || 'Partner'} • {agr.agreement_start_date} →{' '}
                      {agr.agreement_end_date || 'Until Further Notice'}
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-2">
                    <span className="font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                      {agr.fixed_monthly_amount
                        ? `LKR ${Number(agr.fixed_monthly_amount).toLocaleString()}/mo`
                        : agr.revenue_share_pct
                        ? `${agr.revenue_share_pct}% Share`
                        : agr.settlement_rule}
                    </span>
                    <ChevronRight size={14} className="text-slate-400" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Monthly Payouts & Owner Statements */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Banknote size={16} className="text-emerald-500" />
              <span>Monthly Rental Payouts &amp; Statements</span>
            </h2>
            <span className="text-xs text-slate-400">
              {payouts.length} payouts • {statements.length} statements
            </span>
          </div>

          {payouts.length === 0 && statements.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 italic">
              No payouts or monthly statements recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {payouts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {getJoinedOwnerName(p.owner) || 'Partner'} • {p.payout_number}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {p.period_start} → {p.period_end}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                      LKR {Number(p.net_payout || 0).toLocaleString()}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 text-[9px] font-bold uppercase">
                      {p.status}
                    </span>
                  </div>
                </div>
              ))}

              {statements.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/30"
                >
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet size={14} className="text-blue-500 shrink-0" />
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white">
                        {st.statement_number} ({getJoinedOwnerName(st.owner) || 'Owner'})
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {st.period_start} → {st.period_end}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-xs">
                      Earnings: LKR {Number(st.earnings || 0).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Closing: LKR {Number(st.closing_balance || 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
