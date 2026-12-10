'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Car,
  Calendar,
  FileText,
  Wrench,
  DollarSign,
  ClipboardCheck,
  Image as ImageIcon,
  Plus,
  Lock,
  UserCheck,
  Landmark,
  Phone,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { calculateDocumentHealth } from '@/lib/fleet/fleet-service'
import { getDocumentTypeLabel } from '@/lib/documents/document-types'
import { DocumentFileCell } from '@/components/documents/document-file-cell'
import { SyncPcloudDocumentsButton } from '@/components/documents/sync-pcloud-documents-button'
import { VehicleMediaHub } from '@/components/fleet/vehicle-media-hub'
import type { VehicleMediaRecord } from '@/lib/fleet/vehicle-media-types'

function formatDateSafe(dateVal: unknown): string {
  if (!dateVal || (typeof dateVal !== 'string' && typeof dateVal !== 'number' && !(dateVal instanceof Date))) {
    return 'N/A'
  }
  try {
    const d = new Date(dateVal)
    if (isNaN(d.getTime())) return 'N/A'
    return d.toLocaleDateString()
  } catch {
    return 'N/A'
  }
}

interface VehicleOwnerDetail {
  full_name?: string | null
  owner_number?: string | null
  company_name?: string | null
  mobile?: string | null
  email?: string | null
  payment_terms?: string | null
  revenue_share_pct?: number | string | null
  bank_name?: string | null
  bank_account_name?: string | null
  bank_account_number?: string | null
  bank_branch?: string | null
}

interface VehicleRecord {
  id: string
  registration_number?: string | null
  vehicle_code?: string | null
  vehicle_name?: string | null
  brand?: string | null
  model?: string | null
  manufacture_year?: number | null
  transmission?: string | null
  fuel_type?: string | null
  seat_count?: number | null
  colour?: string | null
  ownership_type?: string | null
  category?: { category_name?: string | null } | null
  owner?: VehicleOwnerDetail | null
  owner_daily_rate_self?: number | string | null
  daily_rate?: number | string | null
  owner_monthly_rate_self?: number | string | null
  monthly_rate?: number | string | null
  owner_daily_rate_with_driver?: number | string | null
  driver_bata_per_day?: number | string | null
  selling_daily_rate_with_driver?: number | string | null
  owner_monthly_rate_with_driver?: number | string | null
  selling_monthly_rate_with_driver?: number | string | null
  monthly_km_quota?: number | string | null
  owner_excess_km_rate?: number | string | null
  service_interval_km?: number | string | null
  current_mileage?: number | string | null
  service_due_mileage?: number | string | null
  refundable_deposit?: number | string | null
  allowed_km_per_day?: number | string | null
  extra_km_charge?: number | string | null
}

interface VehicleBookingAllocationRow {
  id: string
  booking?: {
    id?: string
    booking_number?: string | null
    status?: string | null
    rental_start_at?: string | null
    rental_end_at?: string | null
    grand_total?: number | string | null
    customer?: { full_name?: string | null } | null
  } | null
  driver?: { full_name?: string | null; mobile?: string | null } | null
}

interface OdometerLogRow {
  id: string
  source_type?: string | null
  odometer?: number | string | null
  recorded_at: string
}

interface VehicleDocumentRow {
  id: string
  document_type?: string | null
  document_number?: string | null
  provider?: string | null
  expiry_date?: string | null
  file_url?: string | null
  file_name?: string | null
  pcloud_path?: string | null
}

interface VehicleNoteRow {
  id: string
  note_type?: string | null
  is_important?: boolean | null
  note?: string | null
  created_at: string
  author?: { full_name?: string | null } | null
}

interface LegacyVehiclePhotoRow {
  id: string
  photo_url?: string | null
  url?: string | null
  caption?: string | null
}

interface VehicleProfileTabsProps {
  vehicle: VehicleRecord
  allocations: VehicleBookingAllocationRow[]
  currentBooking: VehicleBookingAllocationRow | null
  nextBooking: VehicleBookingAllocationRow | null
  odometerLogs: OdometerLogRow[]
  documents: VehicleDocumentRow[]
  photos: LegacyVehiclePhotoRow[]
  media?: VehicleMediaRecord[]
  maintenance: Array<Record<string, unknown>>
  returnChecks: Array<Record<string, unknown>>
  notes?: VehicleNoteRow[]
  financials: {
    collectedRevenue: number
    invoicedRevenue: number
    totalMaintenanceCost: number
    netContribution: number
  }
  userRole: string
  onOpenOdometerModal: () => void
  onOpenDocumentModal: () => void
  onOpenNoteModal?: () => void
  onOpenOwnerAgreementModal?: () => void
}

export function VehicleProfileTabs({
  vehicle,
  allocations,
  currentBooking,
  nextBooking,
  odometerLogs,
  documents,
  photos,
  media = [],
  maintenance,
  returnChecks,
  notes = [],
  financials,
  userRole,
  onOpenOdometerModal,
  onOpenDocumentModal,
  onOpenNoteModal,
  onOpenOwnerAgreementModal,
}: VehicleProfileTabsProps) {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'availability' | 'bookings' | 'documents' | 'maintenance' | 'financials' | 'inspections' | 'photos' | 'notes'
  >('overview')

  const tabs: { id: typeof activeTab; label: string; icon: LucideIcon }[] = [
    { id: 'overview', label: 'Overview & Specs', icon: Car },
    { id: 'availability', label: 'Availability & Calendar', icon: Calendar },
    { id: 'bookings', label: `Bookings (${allocations.length})`, icon: Calendar },
    { id: 'documents', label: `Documents (${documents.length})`, icon: FileText },
    { id: 'maintenance', label: `Maintenance (${maintenance.length})`, icon: Wrench },
    { id: 'financials', label: 'Financials', icon: DollarSign },
    { id: 'inspections', label: `Inspections (${returnChecks.length})`, icon: ClipboardCheck },
    { id: 'photos', label: `Photos & Videos (${media.length + photos.length})`, icon: ImageIcon },
    { id: 'notes', label: `Notes (${notes.length})`, icon: FileText },
  ]

  const isFinanceAuthorized = ['owner', 'admin', 'manager', 'finance_staff'].includes(userRole)

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-2 scrollbar-none">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3">
                Identity & Specifications
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Category</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{vehicle.category?.category_name || 'Unspecified'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Brand & Model</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{vehicle.brand} {vehicle.model}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Manufacture Year</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{vehicle.manufacture_year || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Registration Number</span>
                  <span className="font-mono font-bold text-amber-500">{vehicle.registration_number}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Transmission</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 capitalize">{vehicle.transmission}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Fuel Type</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 capitalize">{vehicle.fuel_type}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Passenger Seats</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{vehicle.seat_count || 'N/A'} Seats</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Vehicle Colour</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{vehicle.colour || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Ownership Type</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">
                    {(vehicle.ownership_type || 'COMPANY').replace('_', ' ')}
                  </span>
                </div>
              </div>
            </div>

            {/* Owner & Margin Summary Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp size={16} className="text-amber-500" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Owner & Margin Summary
                  </h3>
                </div>
                {vehicle.owner && onOpenOwnerAgreementModal && (
                  <button
                    type="button"
                    onClick={onOpenOwnerAgreementModal}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer self-start sm:self-auto"
                  >
                    <FileText size={14} />
                    <span>Create Owner Agreement</span>
                  </button>
                )}
              </div>

              {/* Linked Owner Details (Contact & Bank) */}
              {vehicle.owner ? (
                <div className="p-4 rounded-xl bg-amber-50/50 dark:bg-amber-950/15 border border-amber-200/70 dark:border-amber-800/40 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                      <UserCheck size={13} /> Linked Vehicle Owner
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white text-sm">
                      {vehicle.owner.full_name}
                      {vehicle.owner.owner_number && (
                        <span className="ml-2 font-mono text-[11px] text-amber-600 dark:text-amber-400">
                          [{vehicle.owner.owner_number}]
                        </span>
                      )}
                    </div>
                    {vehicle.owner.company_name && (
                      <div className="text-slate-600 dark:text-slate-300">{vehicle.owner.company_name}</div>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400 pt-0.5">
                      {vehicle.owner.mobile && (
                        <span className="flex items-center gap-1 font-mono">
                          <Phone size={12} /> {vehicle.owner.mobile}
                        </span>
                      )}
                      {vehicle.owner.email && <span>{vehicle.owner.email}</span>}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Terms: <span className="font-semibold capitalize">{(vehicle.owner.payment_terms || 'Monthly').replace('_', ' ')}</span>
                      {Number(vehicle.owner.revenue_share_pct || 0) > 0 && ` • Share: ${vehicle.owner.revenue_share_pct}%`}
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t sm:border-t-0 sm:border-l border-amber-200/70 dark:border-amber-800/40 pt-3 sm:pt-0 sm:pl-4">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-500">
                      <Landmark size={13} /> Payout Bank Account
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      {vehicle.owner.bank_name || 'Bank Not Configured'}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      Holder: <span className="font-semibold">{vehicle.owner.bank_account_name || vehicle.owner.full_name}</span>
                    </div>
                    <div className="font-mono text-slate-700 dark:text-slate-300">
                      Acc No: <span className="font-bold">{vehicle.owner.bank_account_number || 'N/A'}</span>
                      {vehicle.owner.bank_branch ? ` (${vehicle.owner.bank_branch})` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 flex items-center justify-between">
                  <span>Owned directly by Thennakoon Tours (Company Fleet Asset).</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600">100% Margin</span>
                </div>
              )}

              {/* Dual Pricing Margin Breakdown Grid */}
              {(() => {
                const selfDailyCost = Number(vehicle.owner_daily_rate_self || 0)
                const selfDailySell = Number(vehicle.daily_rate || 0)
                const selfDailyProfit = selfDailySell - selfDailyCost
                const selfDailyPct = selfDailySell > 0 ? (selfDailyProfit / selfDailySell) * 100 : 0

                const selfMonthlyCost = Number(vehicle.owner_monthly_rate_self || 0)
                const selfMonthlySell = Number(vehicle.monthly_rate || 0)
                const selfMonthlyProfit = selfMonthlySell - selfMonthlyCost
                const selfMonthlyPct = selfMonthlySell > 0 ? (selfMonthlyProfit / selfMonthlySell) * 100 : 0

                const drvDailyCost = Number(vehicle.owner_daily_rate_with_driver || 0)
                const drvBata = Number(vehicle.driver_bata_per_day || 0)
                const drvDailySell = Number(vehicle.selling_daily_rate_with_driver || 0)
                const drvDailyProfit = drvDailySell - (drvDailyCost + drvBata)
                const drvDailyPct = drvDailySell > 0 ? (drvDailyProfit / drvDailySell) * 100 : 0

                const drvMonthlyCost = Number(vehicle.owner_monthly_rate_with_driver || 0)
                const drvMonthlySell = Number(vehicle.selling_monthly_rate_with_driver || 0)
                const drvMonthlyProfit = drvMonthlySell - drvMonthlyCost
                const drvMonthlyPct = drvMonthlySell > 0 ? (drvMonthlyProfit / drvMonthlySell) * 100 : 0

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {/* Self-Drive Margins */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                      <div className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Without Driver (Self-Drive)
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Daily (Owner Cost / Selling):</span>
                          <span className="font-mono font-bold">
                            {selfDailyCost.toLocaleString()} / {selfDailySell.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Net Daily Profit:</span>
                          <span className={`font-mono font-black ${selfDailyProfit < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            LKR {selfDailyProfit.toLocaleString()} {selfDailySell > 0 ? `(${selfDailyPct.toFixed(1)}%)` : ''}
                          </span>
                        </div>
                        <div className="border-t border-slate-200/60 dark:border-slate-800 pt-1.5 flex justify-between">
                          <span className="text-slate-500">Monthly (Owner Cost / Selling):</span>
                          <span className="font-mono font-bold">
                            {selfMonthlyCost.toLocaleString()} / {selfMonthlySell.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Net Monthly Profit:</span>
                          <span className={`font-mono font-black ${selfMonthlyProfit < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            LKR {selfMonthlyProfit.toLocaleString()} {selfMonthlySell > 0 ? `(${selfMonthlyPct.toFixed(1)}%)` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* With Driver Margins */}
                    <div className="p-4 rounded-xl bg-blue-50/40 dark:bg-blue-950/15 border border-blue-200/60 dark:border-blue-800/40 space-y-2.5">
                      <div className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                        With Driver (Chauffeur-Driven)
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Daily Cost (Owner + Bata):</span>
                          <span className="font-mono font-bold">
                            {drvDailyCost.toLocaleString()} + {drvBata.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Daily Selling Rate:</span>
                          <span className="font-mono font-bold">{drvDailySell.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Net Daily Profit:</span>
                          <span className={`font-mono font-black ${drvDailyProfit < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            LKR {drvDailyProfit.toLocaleString()} {drvDailySell > 0 ? `(${drvDailyPct.toFixed(1)}%)` : ''}
                          </span>
                        </div>
                        <div className="border-t border-blue-200/60 dark:border-blue-800/40 pt-1.5 flex justify-between">
                          <span className="text-slate-500">Monthly (Owner / Selling):</span>
                          <span className="font-mono font-bold">
                            {drvMonthlyCost.toLocaleString()} / {drvMonthlySell.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Net Monthly Profit:</span>
                          <span className={`font-mono font-black ${drvMonthlyProfit < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            LKR {drvMonthlyProfit.toLocaleString()} {drvMonthlySell > 0 ? `(${drvMonthlyPct.toFixed(1)}%)` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Mileage & Service Terms Strip */}
              <div className="grid grid-cols-3 gap-3 text-xs pt-1">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Monthly KM Quota</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {Number(vehicle.monthly_km_quota ?? 3000).toLocaleString()} KM
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Owner Excess KM</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    LKR {Number(vehicle.owner_excess_km_rate || 0).toLocaleString()} / KM
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Service Interval</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {Number(vehicle.service_interval_km ?? 5000).toLocaleString()} KM
                  </span>
                </div>
              </div>
            </div>

            {/* Odometer History Summary Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
                  Odometer & Mileage Log
                </h3>
                <button
                  onClick={onOpenOdometerModal}
                  className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Log Reading</span>
                </button>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/60 dark:border-slate-700">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Current Odometer</span>
                  <div className="font-mono font-black text-slate-900 dark:text-white text-xl">
                    {Number(vehicle.current_mileage || 0).toLocaleString()} KM
                  </div>
                </div>
                {vehicle.service_due_mileage && (
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400">Next Service Due</span>
                    <div className="font-mono font-bold text-amber-500 text-sm">
                      {Number(vehicle.service_due_mileage).toLocaleString()} KM
                    </div>
                  </div>
                )}
              </div>

              {odometerLogs.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {odometerLogs.slice(0, 4).map((log) => (
                    <div key={log.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-500 uppercase">
                          {log.source_type}
                        </span>
                        <span className="font-mono font-bold">{Number(log.odometer).toLocaleString()} KM</span>
                      </div>
                      <span className="text-[10px] text-slate-400">{new Date(log.recorded_at).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic">No manual odometer entries recorded yet.</div>
              )}
            </div>
          </div>

          {/* Right Column: Pricing & Rates */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-3">
                Rental Rates & Terms
              </h3>
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Self-Drive Daily Rate</span>
                  <div className="font-mono font-black text-amber-500 text-base">LKR {Number(vehicle.daily_rate || 0).toLocaleString()}</div>
                </div>

                {Number(vehicle.selling_daily_rate_with_driver || 0) > 0 && (
                  <div className="p-3 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-800/40 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-bold text-blue-500">With-Driver Daily Rate</span>
                    <div className="font-mono font-black text-blue-600 dark:text-blue-400 text-base">
                      LKR {Number(vehicle.selling_daily_rate_with_driver || 0).toLocaleString()}
                    </div>
                  </div>
                )}

                <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Refundable Deposit</span>
                  <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-sm">LKR {Number(vehicle.refundable_deposit || 0).toLocaleString()}</div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Allowed KM / Day</span>
                  <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-sm">{vehicle.allowed_km_per_day || 100} KM</div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Extra KM Charge</span>
                  <div className="font-mono font-bold text-slate-800 dark:text-slate-200 text-sm">LKR {vehicle.extra_km_charge || 100} / KM</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AVAILABILITY & CALENDAR */}
      {activeTab === 'availability' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Current Booking Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
              <span className="text-[10px] uppercase font-bold text-amber-500 tracking-wider block">Current Booking</span>
              {currentBooking ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/dashboard/bookings/${currentBooking.booking?.id || ''}`}
                      className="font-mono font-black text-amber-500 hover:underline text-sm"
                    >
                      {currentBooking.booking?.booking_number}
                    </Link>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-500 uppercase">
                      {currentBooking.booking?.status}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 font-bold">
                    Hirer: {currentBooking.booking?.customer?.full_name || 'Customer'}
                  </div>
                  <div className="text-slate-500">
                    Period: {formatDateSafe(currentBooking?.booking?.rental_start_at)} → {formatDateSafe(currentBooking?.booking?.rental_end_at)}
                  </div>
                  {currentBooking.driver && (
                    <div className="text-slate-500 font-medium">
                      Driver: {currentBooking.driver.full_name} ({currentBooking.driver.mobile || 'N/A'})
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic py-4">No active booking on trip for this vehicle today.</div>
              )}
            </div>

            {/* Next Upcoming Booking Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-xs">
              <span className="text-[10px] uppercase font-bold text-blue-500 tracking-wider block">Next Reservation</span>
              {nextBooking ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/dashboard/bookings/${nextBooking.booking?.id || ''}`}
                      className="font-mono font-black text-blue-500 hover:underline text-sm"
                    >
                      {nextBooking.booking?.booking_number}
                    </Link>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-500 uppercase">
                      {nextBooking.booking?.status}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 font-bold">
                    Hirer: {nextBooking.booking?.customer?.full_name || 'Customer'}
                  </div>
                  <div className="text-slate-500">
                    Pickup: {formatDateSafe(nextBooking?.booking?.rental_start_at)}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic py-4">No future upcoming reservations scheduled.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BOOKINGS HISTORY */}
      {activeTab === 'bookings' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3">
            Vehicle Booking History Ledger
          </h3>
          {allocations.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3">Booking No</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Rental Dates</th>
                    <th className="py-2.5 px-3">Driver</th>
                    <th className="py-2.5 px-3">Grand Total</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {allocations.map((bv) => (
                    <tr key={bv.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                      <td className="py-2.5 px-3">
                        <Link href={`/dashboard/bookings/${bv.booking?.id}`} className="font-mono font-bold text-amber-500 hover:underline">
                          {bv.booking?.booking_number || 'Booking'}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 font-semibold">{bv.booking?.customer?.full_name || 'N/A'}</td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono">
                        {formatDateSafe(bv.booking?.rental_start_at)} → {formatDateSafe(bv.booking?.rental_end_at)}
                      </td>
                      <td className="py-2.5 px-3">{bv.driver?.full_name || 'Not assigned'}</td>
                      <td className="py-2.5 px-3 font-mono font-bold">LKR {Number(bv.booking?.grand_total || 0).toLocaleString()}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 uppercase">
                          {bv.booking?.status || 'N/A'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 italic">No bookings recorded for this vehicle.</div>
          )}
        </div>
      )}

      {/* TAB 4: DOCUMENTS */}
      {activeTab === 'documents' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-purple-500">
              Vehicle Compliance Documents
            </h3>
            <div className="flex items-center gap-2">
              {['owner', 'admin', 'manager', 'operations_staff', 'booking_staff', 'finance_staff'].includes(userRole) && (
                <SyncPcloudDocumentsButton
                  entityType="vehicle"
                  entityId={vehicle.id}
                  compact
                />
              )}
              <button
                onClick={onOpenDocumentModal}
                className="px-3 py-1 bg-purple-500 hover:bg-purple-600 text-white font-bold rounded-lg text-xs flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
              >
                <Plus size={13} />
                <span>Add Document</span>
              </button>
            </div>
          </div>

          {documents.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3">Document Type</th>
                    <th className="py-2.5 px-3">Doc Number</th>
                    <th className="py-2.5 px-3">Provider</th>
                    <th className="py-2.5 px-3">Expiry Date</th>
                    <th className="py-2.5 px-3">Health Status</th>
                    <th className="py-2.5 px-3">Attachment / pCloud</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.map((doc) => {
                    const health = calculateDocumentHealth(doc.expiry_date)
                    const docLabel = getDocumentTypeLabel(doc.document_type || 'other')
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                          {docLabel}
                        </td>
                        <td className="py-2.5 px-3 font-mono">{doc.document_number || 'N/A'}</td>
                        <td className="py-2.5 px-3">{doc.provider || 'N/A'}</td>
                        <td className="py-2.5 px-3 font-mono">{doc.expiry_date || 'N/A'}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${health.badgeColor}`}>
                            {health.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <DocumentFileCell
                            fileUrl={doc.file_url}
                            fileName={doc.file_name}
                            pcloudPath={doc.pcloud_path}
                            docLabel={docLabel}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 italic">No legal compliance documents uploaded yet.</div>
          )}
        </div>
      )}

      {/* TAB 5: FINANCIALS */}
      {activeTab === 'financials' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500 border-b border-slate-100 dark:border-slate-800 pb-3">
            Vehicle Financial Summary & Net Contribution
          </h3>

          {!isFinanceAuthorized ? (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-center gap-2">
              <Lock size={16} />
              <span>Restricted Access: Financial metrics are accessible only to Owner, Admin, Manager, and Finance Staff roles.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
              <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/60 dark:border-slate-700">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Collected Revenue</span>
                <span className="font-mono font-black text-emerald-500 text-lg">
                  LKR {Number(financials?.collectedRevenue || 0).toLocaleString()}
                </span>
                <span className="text-[10px] text-slate-400 block mt-1">Completed Payments</span>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/60 dark:border-slate-700">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Invoiced</span>
                <span className="font-mono font-black text-slate-900 dark:text-white text-lg">
                  LKR {Number(financials?.invoicedRevenue || 0).toLocaleString()}
                </span>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/60 dark:border-slate-700">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Maintenance Cost</span>
                <span className="font-mono font-black text-rose-500 text-lg">
                  LKR {Number(financials?.totalMaintenanceCost || 0).toLocaleString()}
                </span>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/60 dark:border-slate-700">
                <span className="text-[10px] uppercase font-bold text-amber-500 block">Net Contribution</span>
                <span className="font-mono font-black text-amber-500 text-lg">
                  LKR {Number(financials?.netContribution || 0).toLocaleString()}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: MAINTENANCE TASKS */}
      {activeTab === 'maintenance' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
              Vehicle Maintenance & Service History
            </h3>
            <Link
              href="/dashboard/maintenance"
              className="px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-lg text-xs transition-all"
            >
              Open Maintenance Center
            </Link>
          </div>

          {maintenance.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3">Task No</th>
                    <th className="py-2.5 px-3">Service / Issue</th>
                    <th className="py-2.5 px-3">Provider</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Total Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {maintenance.map((m: Record<string, unknown>) => {
                    const rowCost =
                      Number(m?.total_cost ?? m?.cost ?? ((Number(m?.labour_cost || 0) + Number(m?.parts_cost || 0) + Number(m?.other_cost || 0)))) || 0
                    return (
                      <tr key={String(m.id)} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-500">{String(m.task_number || 'TASK')}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">{String(m.title || m.task_type || 'Maintenance')}</td>
                        <td className="py-2.5 px-3 text-slate-500">{String(m.provider_name || 'In-house / Workshop')}</td>
                        <td className="py-2.5 px-3 font-mono">{formatDateSafe(m.completion_date || m.scheduled_date || m.created_at)}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 uppercase">
                            {String(m.status || 'scheduled').replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-500">
                          LKR {rowCost.toLocaleString()}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 italic">No maintenance tasks logged for this vehicle.</div>
          )}
        </div>
      )}

      {/* TAB 7: RETURN INSPECTIONS */}
      {activeTab === 'inspections' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
              Trip Return Inspections & Mileage Checks
            </h3>
            <Link
              href="/dashboard/maintenance/inspections"
              className="px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-lg text-xs transition-all"
            >
              Open Inspection Center
            </Link>
          </div>

          {returnChecks.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3">Return Date</th>
                    <th className="py-2.5 px-3">Odometer (Out → In)</th>
                    <th className="py-2.5 px-3">Distance</th>
                    <th className="py-2.5 px-3">Extra KM Charge</th>
                    <th className="py-2.5 px-3">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {returnChecks.map((rc: Record<string, unknown>) => (
                    <tr key={String(rc.id)} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                      <td className="py-2.5 px-3 font-mono">{formatDateSafe(rc.actual_return_at || rc.created_at)}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {Number(rc.pickup_odometer || 0).toLocaleString()} → {Number(rc.return_odometer || 0).toLocaleString()} km
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold">{Number(rc.actual_km_driven || 0).toLocaleString()} km</td>
                      <td className="py-2.5 px-3 font-mono">LKR {Number(rc.extra_km_charge || 0).toLocaleString()}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            rc.damage_found
                              ? 'bg-rose-500/10 text-rose-500'
                              : 'bg-emerald-500/10 text-emerald-500'
                          }`}
                        >
                          {String(rc.overall_status || (rc.damage_found ? 'damage_found' : 'pass')).replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 italic">No return checks recorded for this vehicle yet.</div>
          )}
        </div>
      )}

      {/* TAB 8: PHOTOS & VIDEOS MEDIA HUB (Direct to pCloud) */}
      {activeTab === 'photos' && (
        <VehicleMediaHub
          vehicleId={vehicle.id}
          vehicleRegNo={vehicle.registration_number || vehicle.vehicle_code || vehicle.vehicle_name}
          initialMedia={media}
          legacyPhotos={photos}
          canEdit={['owner', 'admin', 'manager', 'operations_staff', 'booking_staff'].includes(userRole)}
        />
      )}

      {/* TAB 9: INTERNAL VEHICLE NOTES */}
      {activeTab === 'notes' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-500">
              Internal Vehicle Notes &amp; Maintenance Observations ({notes.length})
            </h3>
            {onOpenNoteModal && (
              <button
                type="button"
                onClick={onOpenNoteModal}
                className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
              >
                <Plus size={13} />
                <span>Add Note</span>
              </button>
            )}
          </div>
          {notes.length > 0 ? (
            <div className="space-y-3 text-xs">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/60 dark:border-slate-700 space-y-2"
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-500 uppercase">
                        {String(n.note_type || 'general').replace('_', ' ')}
                      </span>
                      {n.is_important && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-500 uppercase">
                          Important
                        </span>
                      )}
                      {n.author?.full_name && (
                        <span className="text-[11px] font-semibold text-slate-500">by {n.author.full_name}</span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 font-medium leading-relaxed whitespace-pre-wrap">
                    {n.note}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-400 italic">
              No internal vehicle notes recorded yet.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
