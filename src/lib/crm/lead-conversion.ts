import type { SupabaseClient } from '@supabase/supabase-js'

const VALID_CUSTOMER_SOURCES = new Set([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'whatsapp',
  'website',
  'google',
  'referral',
  'walk_in',
  'travel_agent',
  'hotel',
  'corporate',
  'other',
])

const cleanText = (val: unknown): string | null => {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Pure server-side helper to convert a CRM lead into a customer record without
 * calling `revalidatePath`, making it safe to run inside Server Component renders
 * (`quotations/new`, `bookings/new`) as well as API routes / Server Actions.
 */
export async function convertLeadToCustomerDirect(
  supabase: SupabaseClient,
  leadId: string,
  userId?: string | null
): Promise<{ success: boolean; customer_id?: string; lead_number?: string; customer_code?: string; error?: string }> {
  const { data: lead, error: fetchErr } = await supabase
    .from('crm_leads')
    .select('*')
    .eq('id', leadId)
    .maybeSingle()

  if (fetchErr || !lead) {
    return { success: false, error: 'Lead record not found.' }
  }

  if (lead.customer_id) {
    return { success: true, customer_id: lead.customer_id, lead_number: lead.lead_number }
  }

  // Reuse an existing active customer with the exact mobile number if present
  const cleanMobile = String(lead.mobile || '').trim()
  if (cleanMobile) {
    const { data: existingCust } = await supabase
      .from('customers')
      .select('id, customer_code')
      .eq('mobile', cleanMobile)
      .eq('is_archived', false)
      .limit(1)
      .maybeSingle()

    if (existingCust?.id) {
      await supabase
        .from('crm_leads')
        .update({
          customer_id: existingCust.id,
          status: 'qualified',
          updated_at: new Date().toISOString(),
        })
        .eq('id', leadId)

      return {
        success: true,
        customer_id: existingCust.id,
        lead_number: lead.lead_number,
        customer_code: existingCust.customer_code,
      }
    }
  }

  const safeCustomerSource = VALID_CUSTOMER_SOURCES.has(String(lead.source || ''))
    ? String(lead.source)
    : 'other'

  const { data: newCustomer, error: custErr } = await supabase
    .from('customers')
    .insert({
      full_name: String(lead.prospect_name || 'Customer').trim(),
      mobile: cleanMobile || '0000000000',
      whatsapp: cleanText(lead.whatsapp) || cleanMobile || null,
      email: cleanText(lead.email),
      source: safeCustomerSource,
      notes: cleanText(lead.notes),
      status: 'active',
      created_by: userId || null,
      updated_by: userId || null,
    })
    .select()
    .single()

  if (custErr || !newCustomer) {
    return {
      success: false,
      error: custErr?.message
        ? `Failed to create customer from lead: ${custErr.message}`
        : 'Failed to create customer from lead.',
    }
  }

  const { error: linkErr } = await supabase
    .from('crm_leads')
    .update({
      customer_id: newCustomer.id,
      status: 'qualified',
      updated_at: new Date().toISOString(),
    })
    .eq('id', leadId)

  if (linkErr) {
    return {
      success: false,
      error: `Customer ${newCustomer.customer_code} created, but failed to link lead: ${linkErr.message}`,
    }
  }

  try {
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'LEAD_CONVERTED_TO_CUSTOMER',
      p_entity_type: 'crm_lead',
      p_entity_id: leadId,
      p_description: `Converted lead ${lead.lead_number} into customer ${newCustomer.customer_code}`,
      p_metadata: { customer_id: newCustomer.id, customer_code: newCustomer.customer_code },
    })
  } catch {}

  return {
    success: true,
    customer_id: newCustomer.id,
    lead_number: lead.lead_number,
    customer_code: newCustomer.customer_code,
  }
}
