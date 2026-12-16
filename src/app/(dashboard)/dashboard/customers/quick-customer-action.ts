'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

interface QuickCustomerInput {
  customer_type?: string | null
  full_name: string
  mobile: string
  nic?: string | null
  email?: string | null
  company_name?: string | null
  address?: string | null
}

async function generateNextCustomerCode(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string> {
  const { data: rows } = await supabase
    .from('customers')
    .select('customer_code')
    .ilike('customer_code', 'CUS-%')
    .order('customer_code', { ascending: false })
    .limit(10)

  let maxNum = 1000
  for (const row of rows || []) {
    const match = String(row.customer_code || '').match(/^CUS-(\d+)$/i)
    if (match) {
      const parsed = parseInt(match[1], 10)
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed
      }
    }
  }
  return `CUS-${String(maxNum + 1).padStart(6, '0')}`
}

export async function createQuickCustomer(input: QuickCustomerInput) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    if (!input.full_name?.trim()) return { success: false, error: 'Customer name is required.' }
    if (!input.mobile?.trim()) return { success: false, error: 'Mobile phone number is required.' }

    const customerCode = await generateNextCustomerCode(supabase)
    const addressVal = input.address?.trim() || null
    const companyVal = input.company_name?.trim() || null
    const rawType = (input.customer_type || '').trim().toLowerCase()
    const resolvedType =
      rawType === 'company' || rawType === 'corporate'
        ? 'company'
        : rawType === 'individual'
          ? 'individual'
          : companyVal
            ? 'company'
            : 'individual'

    const basePayload = {
      customer_type: resolvedType,
      full_name: input.full_name.trim(),
      mobile: input.mobile.trim(),
      nic: input.nic?.trim() || null,
      email: input.email?.trim() ? input.email.trim().toLowerCase() : null,
      company_name: companyVal,
      address: addressVal,
      address_line_1: addressVal,
      created_by: user.id,
      updated_by: user.id,
      is_archived: false,
    }

    let { data: newCust, error } = await supabase
      .from('customers')
      .insert({ ...basePayload, customer_code: customerCode })
      .select()
      .single()

    if (error && error.code === '23505') {
      const retry = await supabase
        .from('customers')
        .insert({
          ...basePayload,
          customer_code: `CUS-${String(Date.now()).slice(-6)}`,
        })
        .select()
        .single()
      newCust = retry.data
      error = retry.error
    }

    if (error || !newCust) {
      return { success: false, error: error?.message || 'Failed to create customer record.' }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'CUSTOMER_CREATED',
      p_entity_type: 'customer',
      p_entity_id: newCust.id,
      p_description: `Quick-created customer ${newCust.customer_code} (${newCust.full_name})`,
      p_metadata: { customer_code: newCust.customer_code },
    })

    revalidatePath('/dashboard/customers')
    revalidatePath('/dashboard/quotations/new')

    return { success: true, customer: newCust }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error creating customer.',
    }
  }
}
