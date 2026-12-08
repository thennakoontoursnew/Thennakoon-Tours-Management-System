'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DriverProfileTabs } from '@/components/drivers/driver-profile-tabs'
import { DriverLeaveModal } from '@/components/drivers/driver-leave-modal'
import { EntityNoteModal } from '@/components/ui/entity-note-modal'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { toast } from '@/components/ui/app-toast'

interface DriverProfileClientWrapperProps {
  driver: any
  profileData: any
  userRole: string
}

export function DriverProfileClientWrapper({
  driver,
  profileData,
  userRole,
}: DriverProfileClientWrapperProps) {
  const router = useRouter()
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false)
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false)

  return (
    <>
      <DriverProfileTabs
        driver={driver}
        assignments={profileData.assignments}
        currentBooking={profileData.currentBooking}
        nextBooking={profileData.nextBooking}
        documents={profileData.documents}
        leaves={profileData.leaves}
        incidents={profileData.incidents}
        notes={profileData.notes}
        stats={profileData.stats}
        userRole={userRole}
        onOpenLeaveModal={() => setIsLeaveModalOpen(true)}
        onOpenNoteModal={() => setIsNoteModalOpen(true)}
      />

      <DriverLeaveModal
        isOpen={isLeaveModalOpen}
        driverId={driver.id}
        onClose={() => setIsLeaveModalOpen(false)}
        onSubmit={async (leaveData) => {
          const res = await apiRequestJson('/api/drivers', 'PATCH', {
            action: 'leave',
            id: driver.id,
            ...leaveData,
          })
          if (!res?.success) {
            toast.error(res?.error || 'Failed to set driver unavailability.')
            return res
          }
          toast.success('Driver unavailability recorded.')
          router.refresh()
          return res
        }}
      />

      <EntityNoteModal
        isOpen={isNoteModalOpen}
        entityType="driver"
        entityId={driver.id}
        entityLabel={driver.driver_code || driver.full_name}
        onClose={() => setIsNoteModalOpen(false)}
        onSuccess={() => router.refresh()}
      />
    </>
  )
}
