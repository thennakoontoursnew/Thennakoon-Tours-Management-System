'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { VehicleProfileTabs } from '@/components/fleet/vehicle-profile-tabs'
import { VehicleOdometerModal } from '@/components/fleet/vehicle-odometer-modal'
import { VehicleDocumentModal } from '@/components/fleet/vehicle-document-modal'
import { NewOwnerAgreementModal } from '@/components/agreements/new-owner-agreement-modal'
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
          await logOdometerAction(vehicle.id, newOdometer, sourceType, notes, isOwnerOverride)
          router.refresh()
        }}
      />

      <VehicleDocumentModal
        isOpen={modalType === 'document'}
        vehicleId={vehicle.id}
        onClose={() => setModalType(null)}
        onSubmit={async (docData) => {
          await addVehicleDocumentAction(docData)
          router.refresh()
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
