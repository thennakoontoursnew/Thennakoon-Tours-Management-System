'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { VehicleProfileTabs } from '@/components/fleet/vehicle-profile-tabs'
import { VehicleOdometerModal } from '@/components/fleet/vehicle-odometer-modal'
import { EntityDocumentModal } from '@/components/documents/entity-document-modal'
import { EntityNoteModal } from '@/components/ui/entity-note-modal'
import { NewOwnerAgreementModal } from '@/components/agreements/new-owner-agreement-modal'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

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
  const [modalType, setModalType] = useState<'odometer' | 'document' | 'note' | 'owner_agreement' | null>(null)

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
        media={pData.media || []}
        maintenance={pData.maintenance || []}
        returnChecks={pData.returnChecks || []}
        notes={pData.notes || []}
        financials={pData.financials || { collectedRevenue: 0, invoicedRevenue: 0, totalMaintenanceCost: 0, netContribution: 0 }}
        userRole={userRole || 'viewer'}
        onOpenOdometerModal={() => setModalType('odometer')}
        onOpenDocumentModal={() => setModalType('document')}
        onOpenNoteModal={() => setModalType('note')}
        onOpenOwnerAgreementModal={() => setModalType('owner_agreement')}
      />

      <VehicleOdometerModal
        isOpen={modalType === 'odometer'}
        vehicleId={vehicle.id}
        currentOdometer={Number(vehicle.current_mileage || 0)}
        isOwner={isOwner}
        onClose={() => setModalType(null)}
        onSubmit={async (newOdometer, sourceType, notes, isOwnerOverride) => {
          const res = await apiRequestJson('/api/vehicles', 'PATCH', {
            action: 'odometer',
            id: vehicle.id,
            newOdometer,
            sourceType,
            notes,
            isOwnerOverride,
          })
          if (!res?.success) {
            toast.error(res?.error || 'Failed to log odometer reading.')
            return res
          }
          toast.success('Odometer reading logged.')
          router.refresh()
          return res
        }}
      />

      <EntityDocumentModal
        isOpen={modalType === 'document'}
        entityType="vehicle"
        entityId={vehicle.id}
        entityLabel={vehicle.registration_number || vehicle.vehicle_name}
        defaultDocumentType="insurance"
        showProviderField={true}
        onClose={() => setModalType(null)}
        onSuccess={() => router.refresh()}
      />

      <EntityNoteModal
        isOpen={modalType === 'note'}
        entityType="vehicle"
        entityId={vehicle.id}
        entityLabel={vehicle.registration_number || vehicle.vehicle_name}
        onClose={() => setModalType(null)}
        onSuccess={() => router.refresh()}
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
