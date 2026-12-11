import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import EditDriverForm from './edit-driver-form'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function EditDriverPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const [driverRes, docsRes, profileRes] = await Promise.all([
    supabase.from('drivers').select('*').eq('id', id).single(),
    supabase
      .from('driver_documents')
      .select('id, document_type, expiry_date, file_name, file_url, public_url, pcloud_path, created_at')
      .eq('driver_id', id)
      .order('created_at', { ascending: false }),
    user
      ? supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (driverRes.error || !driverRes.data) {
    notFound()
  }

  return (
    <EditDriverForm
      driver={driverRes.data}
      existingDocuments={docsRes.data || []}
      userRole={profileRes.data?.role || 'viewer'}
    />
  )
}
