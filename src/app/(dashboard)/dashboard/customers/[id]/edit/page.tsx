import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import EditCustomerForm from './edit-customer-form'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function EditCustomerPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const [{ data: customer, error }, profileRes] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).single(),
    user
      ? supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (error || !customer) {
    notFound()
  }

  return <EditCustomerForm customer={customer} userRole={profileRes.data?.role || 'viewer'} />
}
