'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CustomerProfileTabs } from '@/components/crm/customer-profile-tabs'
import { EntityNoteModal } from '@/components/ui/entity-note-modal'
import { EntityDocumentModal } from '@/components/documents/entity-document-modal'

interface CustomerProfileClientWrapperProps {
  customer: any
  profileData: any
  userRole: string
}

export function CustomerProfileClientWrapper({
  customer,
  profileData,
  userRole,
}: CustomerProfileClientWrapperProps) {
  const router = useRouter()
  const [modalType, setModalType] = useState<'note' | 'document' | null>(null)

  return (
    <>
      <CustomerProfileTabs
        customer={customer}
        quotations={profileData.quotations}
        bookings={profileData.bookings}
        agreements={profileData.agreements}
        invoices={profileData.invoices}
        payments={profileData.payments}
        documents={profileData.documents}
        notes={profileData.notes}
        leads={profileData.leads}
        financials={profileData.financials}
        stats={profileData.stats}
        userRole={userRole}
        onOpenNoteModal={() => setModalType('note')}
        onOpenDocumentModal={() => setModalType('document')}
      />

      <EntityNoteModal
        isOpen={modalType === 'note'}
        entityType="customer"
        entityId={customer.id}
        entityLabel={customer.customer_code || customer.full_name}
        onClose={() => setModalType(null)}
        onSuccess={() => router.refresh()}
      />

      <EntityDocumentModal
        isOpen={modalType === 'document'}
        entityType="customer"
        entityId={customer.id}
        entityLabel={customer.customer_code || customer.full_name}
        onClose={() => setModalType(null)}
        onSuccess={() => router.refresh()}
      />
    </>
  )
}
