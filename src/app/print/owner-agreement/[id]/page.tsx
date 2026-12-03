import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { getOwnerAgreementById } from '@/lib/agreements/agreement-service'
import { OwnerAgreementPrintClient } from './owner-agreement-print-client'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const agreementData = await getOwnerAgreementById(supabase, id)
  if (!agreementData?.agreement) return { title: 'Owner Agreement Not Found' }

  return {
    title: `${agreementData.agreement.agreement_number}-Owner-Agreement.pdf`,
  }
}

export default async function OwnerAgreementPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const data = await getOwnerAgreementById(supabase, id)

  if (!data || !data.agreement) {
    notFound()
  }

  const serialized = JSON.parse(JSON.stringify(data))

  return (
    <OwnerAgreementPrintClient
      agreement={serialized.agreement}
      owner={serialized.agreement?.owner || null}
      vehicles={Array.isArray(serialized.agreement?.vehicles) ? serialized.agreement.vehicles : []}
      companySettings={serialized.companySettings || null}
    />
  )
}
