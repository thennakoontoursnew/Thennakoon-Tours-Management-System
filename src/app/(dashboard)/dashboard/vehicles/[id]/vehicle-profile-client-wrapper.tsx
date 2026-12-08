'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { VehicleProfileTabs } from '@/components/fleet/vehicle-profile-tabs'
import { VehicleOdometerModal } from '@/components/fleet/vehicle-odometer-modal'
import { VehicleDocumentModal } from '@/components/fleet/vehicle-document-modal'
import { NewOwnerAgreementModal } from '@/components/agreements/new-owner-agreement-modal'
import { toast } from '@/components/ui/app-toast'
import { logOdometerAction, addVehicleDocumentAction } from './fleet-actions'

interface VehicleProfileClientWrapperProps {
  vehicle: any
  profileData: any
  userRole: string
  userId?: string
  staffProfiles?: any[]
  companyAddress?: string | null
}

export function VehicleProfileClientWrapper({
  vehicle = {},
  profileData = {},
  userRole = 'viewer',
  userId,
  staffProfiles = [],
  companyAddress = null,
}: VehicleProfileClientWrapperProps) {
  const router = useRouter()
  const [modalType, setModalType] = useState<'odometer' | 'document' | 'owner_agreement' | null>(null)

  const isOwner = userRole === 'owner'
  const pData = profileData || {}

  return (
    <>
      <VehicleProfileTabs
        vehicle={vehicle || {}}
        allocations={pData.allocations || []}
        currentBooking={pData.currentBooking || null}
        nextBooking={pData.nextBooking || null}
        odometerLogs={pData.odometerLogs || []}
        documents={pData.documents || []}
        photos={pData.photos || []}
        maintenance={pData.maintenance || []}
        returnChecks={pData.returnChecks || []}
        financials={pData.financials || { collectedRevenue: 0, invoicedRevenue: 0, totalMaintenanceCost: 0, netContribution: 0 }}
        userRole={userRole || 'viewer'}
        onOpenOdometerModal={() => setModalType('odometer')}
        onOpenDocumentModal={() => setModalType('document')}
        onOpenOwnerAgreementModal={() => setModalType('owner_agreement')}
      />

      <VehicleOdometerModal
        isOpen={modalType === 'odometer'}
        vehicleId={vehicle.id}
        currentOdometer={Number(vehicle.current_mileage || 0)}
        isOwner={isOwner}
        onClose={() => setModalType(null)}
        onSubmit={async (newOdometer, sourceType, notes, isOwnerOverride) => {
          const res = await logOdometerAction(vehicle.id, newOdometer, sourceType, notes, isOwnerOverride)
          if (!res?.success) {
            toast.error(res?.error || 'Failed to log odometer reading.')
            return res
          }
          toast.success('Odometer reading logged.')
          router.refresh()
          return res
        }}
      />

      <VehicleDocumentModal
        isOpen={modalType === 'document'}
        vehicleId={vehicle.id}
        onClose={() => setModalType(null)}
        onSubmit={async (docData) => {
          const res = await addVehicleDocumentAction({
            vehicle_id: docData.vehicle_id || vehicle.id,
            document_type: docData.document_type,
            document_number: docData.document_number,
            issue_date: docData.issue_date,
            expiry_date: docData.expiry_date,
            provider: docData.provider,
            notes: docData.notes,
          })
          if (!res?.success) {
            toast.error(res?.error || 'Failed to save vehicle document.')
            return res
          }
          toast.success('Vehicle document saved.')
          router.refresh()
          return res
        }}
      />

      {vehicle.owner && (
        <NewOwnerAgreementModal
          owners={[vehicle.owner]}
          vehicles={[vehicle]}
          isOpen={modalType === 'owner_agreement'}
          onClose={() => setModalType(null)}
          initialOwnerId={vehicle.owner.id}
          initialVehicleId={vehicle.id}
          staffProfiles={staffProfiles}
          currentUserId={userId || null}
          companyAddress={companyAddress}
        />
      )}
    </>
  )
}
