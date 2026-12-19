'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus,
  ClipboardCheck,
  ShieldCheck,
  Eye,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  Camera,
  RotateCcw,
} from 'lucide-react'
import { NewInspectionModal } from '@/components/maintenance/new-inspection-modal'
import { OnboardingManagementModal } from '@/components/maintenance/onboarding-management-modal'
import { InspectionDetailModal } from '@/components/maintenance/inspection-detail-modal'
import {
  createVehicleInspectionAction,
  updateVehicleInspectionAction,
  deleteVehicleInspectionAction,
  recordVehicleOnboardingInspectionAction,
  resolveOnboardingManagementDecisionAction,
  type OnboardingInspectionInput,
  type VehicleInspectionPayload,
} from '../maintenance-actions'
import type { InspectionPhotoItem } from '@/components/maintenance/inspection-checklist'

interface InspectionVehicleItem {
  id: string
  vehicle_name: string
  registration_number: string
  vehicle_code?: string
  status?: string
  holding_type?: string | null
  owner_contact_name?: string | null
  owner_contact_phone?: string | null
  agreed_payout_rate?: number | null
}

interface VehicleCategoryItem {
  id: string
  name: string
}

interface BookingOptionItem {
  id: string
  booking_number: string
  customer?: { full_name?: string } | { full_name?: string }[] | null
}

interface AgreementOptionItem {
  id: string
  agreement_number: string
  booking_id?: string | null
  customer?: { full_name?: string } | { full_name?: string }[] | null
}

interface InspectionRecordItem {
  id: string
  inspection_number: string
  vehicle_id: string
  booking_id?: string | null
  agreement_id?: string | null
  inspection_type?: string
  inspection_date: string
  odometer_reading?: number | null
  fuel_level_percent?: number | null
  overall_condition?: string
  status?: string
  checklist_data?: Record<string, string> | null
  damage_notes?: string | null
  photo_urls?: InspectionPhotoItem[] | null
  general_notes?: string | null
  vehicle?: InspectionVehicleItem | null
  booking?: { id?: string; booking_number?: string } | null
  agreement?: { id?: string; agreement_number?: string } | null
}

interface InspectionsClientWrapperProps {
  vehicles: InspectionVehicleItem[]
  categories?: VehicleCategoryItem[]
  bookings?: BookingOptionItem[]
  agreements?: AgreementOptionItem[]
  inspections: InspectionRecordItem[]
  initialType?: string
  initialCondition?: string
}

export function InspectionsClientWrapper({
  vehicles,
  categories = [],
  bookings = [],
  agreements = [],
  inspections,
  initialType = 'all',
  initialCondition = 'all',
}: InspectionsClientWrapperProps) {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState(initialType || 'all')
  const [conditionFilter, setConditionFilter] = useState(initialCondition || 'all')

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedVehicleIdForModal, setSelectedVehicleIdForModal] = useState<string | undefined>(undefined)
  const [editingInspection, setEditingInspection] = useState<InspectionRecordItem | null>(null)

  const [isMgmtModalOpen, setIsMgmtModalOpen] = useState(false)
  const [selectedVehicleForMgmt, setSelectedVehicleForMgmt] = useState<InspectionVehicleItem | null>(null)

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selectedInspectionForDetail, setSelectedInspectionForDetail] = useState<InspectionRecordItem | null>(null)

  const filteredInspections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return (inspections || []).filter((item) => {
      if (typeFilter !== 'all' && item.inspection_type !== typeFilter) return false
      if (conditionFilter !== 'all' && item.overall_condition !== conditionFilter) return false
      if (!q) return true
      const haystack = [
        item.inspection_number,
        item.vehicle?.vehicle_name,
        item.vehicle?.registration_number,
        item.booking?.booking_number,
        item.agreement?.agreement_number,
        item.general_notes,
        item.damage_notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [inspections, searchQuery, typeFilter, conditionFilter])

  const handleDelete = async (id: string, inspNumber: string) => {
    if (!confirm(`Delete inspection record ${inspNumber}? This action cannot be undone.`)) return
    try {
      const res = await deleteVehicleInspectionAction(id)
      if (res && res.success === false) {
        alert(res.error || 'Failed to delete inspection')
        return
      }
      router.refresh()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete inspection')
    }
  }

  return (
    <>
      {/* Interactive Filter & Action Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search plate, model, INS #, agreement..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-amber-500"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="py-2 px-3 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
            >
              <option value="all">All Inspection Types</option>
              <option value="pre_onboarding">Pre-Onboarding Audit</option>
              <option value="pre_handover">Pre-Handover Check</option>
              <option value="return">Return Inspection</option>
              <option value="general">General Inspection</option>
              <option value="maintenance">Maintenance Inspection</option>
              <option value="damage">Damage Assessment</option>
            </select>

            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="py-2 px-3 bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-none font-semibold"
            >
              <option value="all">All Results / Conditions</option>
              <option value="pass">PASS — Vehicle Ready</option>
              <option value="attention_required">Attention Required</option>
              <option value="damage_found">Damage Found</option>
              <option value="maintenance_required">Maintenance Required</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(searchQuery || typeFilter !== 'all' || conditionFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setTypeFilter('all')
                  setConditionFilter('all')
                }}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingInspection(null)
                setSelectedVehicleIdForModal(undefined)
                setIsModalOpen(true)
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus size={16} />
              <span>New Inspection</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inspections Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
        {filteredInspections.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                  <th className="py-3 px-4">Inspection No</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Type &amp; Ref</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Odometer</th>
                  <th className="py-3 px-4">Fuel %</th>
                  <th className="py-3 px-4">Overall Result</th>
                  <th className="py-3 px-4">Fleet Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850 text-slate-700 dark:text-slate-300">
                {filteredInspections.map((i) => {
                  const vehicleStatus = i.vehicle?.status
                  const isPendingMgmt = vehicleStatus === 'pending_management_approval'
                  const isPendingInspection = vehicleStatus === 'pending_inspection'
                  const photoCount = Array.isArray(i.photo_urls) ? i.photo_urls.length : 0

                  return (
                    <tr key={i.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-amber-500">
                        <div className="flex items-center gap-1.5">
                          <span>{i.inspection_number}</span>
                          {photoCount > 0 && (
                            <span
                              title={`${photoCount} photo(s) attached`}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              <Camera size={10} />
                              {photoCount}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {i.vehicle?.vehicle_name || 'Unassigned'} ({i.vehicle?.registration_number || 'N/A'})
                      </td>
                      <td className="py-3 px-4">
                        <div className="capitalize font-semibold">{i.inspection_type?.replace(/_/g, ' ')}</div>
                        {(i.agreement?.agreement_number || i.booking?.booking_number) && (
                          <div className="text-[10px] font-mono text-blue-500">
                            {i.agreement?.agreement_number || i.booking?.booking_number}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono">{new Date(i.inspection_date).toLocaleDateString()}</td>
                      <td className="py-3 px-4 font-mono">
                        {i.odometer_reading ? `${Number(i.odometer_reading).toLocaleString()} KM` : 'N/A'}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {i.fuel_level_percent !== null && i.fuel_level_percent !== undefined
                          ? `${i.fuel_level_percent}%`
                          : 'N/A'}
                      </td>
                      <td className="py-3 px-4 font-bold uppercase text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded ${
                            i.overall_condition === 'pass'
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : i.overall_condition === 'attention_required'
                              ? 'bg-amber-500/10 text-amber-500'
                              : 'bg-rose-500/10 text-rose-500'
                          }`}
                        >
                          {i.overall_condition?.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isPendingMgmt ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 uppercase animate-pulse">
                            Awaiting Mgmt Review
                          </span>
                        ) : isPendingInspection ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20 uppercase">
                            Pending Inspection
                          </span>
                        ) : vehicleStatus === 'available_on_call' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 uppercase">
                            Available On-Call
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 uppercase">
                            {(vehicleStatus || i.status || '').replace(/_/g, ' ')}
                          </span>
                        )}
                      </td>

                      {/* Actions Column */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPendingMgmt && i.vehicle && (
                            <button
                              onClick={() => {
                                setSelectedVehicleForMgmt(i.vehicle || null)
                                setIsMgmtModalOpen(true)
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-xs"
                            >
                              <ShieldCheck size={13} />
                              <span>Review</span>
                            </button>
                          )}
                          {isPendingInspection && i.vehicle && (
                            <button
                              onClick={() => {
                                setEditingInspection(null)
                                setSelectedVehicleIdForModal(i.vehicle?.id)
                                setIsModalOpen(true)
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-xs"
                            >
                              <RefreshCw size={13} />
                              <span>Inspect</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedInspectionForDetail(i)
                              setIsDetailModalOpen(true)
                            }}
                            title="View Audit Details"
                            className="px-2 py-1 text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                          >
                            <Eye size={13} />
                            <span>View</span>
                          </button>
                          <button
                            onClick={() => {
                              setEditingInspection(i)
                              setIsModalOpen(true)
                            }}
                            title="Edit Inspection"
                            className="p-1.5 text-slate-500 hover:text-amber-500 hover:bg-amber-500/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => handleDelete(i.id, i.inspection_number)}
                            title="Delete Inspection"
                            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-14 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
              <ClipboardCheck size={24} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {inspections.length === 0 ? 'No Vehicle Inspections Recorded Yet' : 'No Matching Inspections'}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                {inspections.length === 0
                  ? 'Start by recording a Pre-Handover, Return, General, or Pre-Fleet Onboarding inspection with checklists and photos.'
                  : 'Adjust your search query or condition filters to see matching inspection logs.'}
              </p>
            </div>
            {inspections.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setEditingInspection(null)
                  setIsModalOpen(true)
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                <span>Record First Inspection</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Inspection Modal */}
      <NewInspectionModal
        isOpen={isModalOpen}
        vehicles={vehicles}
        categories={categories}
        bookings={bookings}
        agreements={agreements}
        initialVehicleId={selectedVehicleIdForModal}
        initialInspection={editingInspection}
        onClose={() => {
          setIsModalOpen(false)
          setSelectedVehicleIdForModal(undefined)
          setEditingInspection(null)
        }}
        onSubmit={async (inspectionData) => {
          const res =
            inspectionData.mode === 'edit' && inspectionData.id
              ? await updateVehicleInspectionAction(inspectionData.id, inspectionData as VehicleInspectionPayload)
              : inspectionData.mode === 'onboarding'
              ? await recordVehicleOnboardingInspectionAction(inspectionData as OnboardingInspectionInput)
              : await createVehicleInspectionAction(inspectionData as VehicleInspectionPayload)
          if (res && 'success' in res && !res.success) {
            throw new Error(('error' in res && res.error) || 'Failed to save inspection.')
          }
          router.refresh()
        }}
      />

      {/* Onboarding Management Review Modal */}
      <OnboardingManagementModal
        isOpen={isMgmtModalOpen}
        vehicle={selectedVehicleForMgmt}
        onClose={() => {
          setIsMgmtModalOpen(false)
          setSelectedVehicleForMgmt(null)
        }}
        onSave={async (decisionInput) => {
          const res = await resolveOnboardingManagementDecisionAction(decisionInput)
          if (res && 'success' in res && !res.success) {
            throw new Error(('error' in res && res.error) || 'Failed to save management decision.')
          }
          router.refresh()
        }}
      />

      {/* Audit Detail Modal */}
      <InspectionDetailModal
        isOpen={isDetailModalOpen}
        inspection={selectedInspectionForDetail}
        onClose={() => {
          setIsDetailModalOpen(false)
          setSelectedInspectionForDetail(null)
        }}
        onEdit={
          selectedInspectionForDetail
            ? () => {
                const target = selectedInspectionForDetail
                setIsDetailModalOpen(false)
                setSelectedInspectionForDetail(null)
                setEditingInspection(target)
                setIsModalOpen(true)
              }
            : undefined
        }
      />
    </>
  )
}
