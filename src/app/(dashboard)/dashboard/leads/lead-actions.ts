'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { formatZodIssueError, preprocessEnumValue } from '@/lib/validations/zod-helpers'
import {
  getServerDivisionContext,
  isRecordDivisionAllowed,
  resolveDivisionForMutation,
} from '@/lib/divisions/division-server'

const VALID_LEAD_SOURCES = [
  'facebook',
  'instagram',
  'tiktok',
  'whatsapp',
  'phone_call',
  'website',
  'google',
  'ikman_lk',
  'walk_in',
  'referral',
  'existing_customer',
  'other',
] as const

const LEAD_SOURCE_ALIASES: Record<string, string> = {
  'ikman.lk': 'ikman_lk',
  ikman: 'ikman_lk',
}

const VALID_LEAD_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const

const VALID_LEAD_STATUSES = [
  'new',
  'contacted',
  'qualified',
  'quotation_sent',
  'negotiating',
  'won',
  'lost',
] as const

const VALID_CUSTOMER_SOURCES = new Set([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'whatsapp',
  'website',
  'google',
  'ikman_lk',
  'referral',
  'walk_in',
  'travel_agent',
  'hotel',
  'corporate',
  'other',
])

const cleanOptionalText = (val: unknown): string | null => {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

const cleanOptionalDate = (val: unknown): string | null => {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  if (!trimmed) return null
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

const createLeadSchema = z.object({
  business_division: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum(['rent_a_car', 'hiring']).optional()
  ),
  prospect_name: z.string().trim().min(1, 'Prospect name is required.'),
  mobile: z.string().trim().min(5, 'Valid mobile number is required.'),
  whatsapp: z.unknown().optional(),
  email: z.unknown().optional(),
  source: z.preprocess(
    (val) => preprocessEnumValue(val, LEAD_SOURCE_ALIASES) ?? 'whatsapp',
    z.enum(VALID_LEAD_SOURCES).default('whatsapp')
  ),
  source_detail: z.unknown().optional(),
  enquiry_type: z.unknown().optional(),
  interested_vehicle_name: z.unknown().optional(),
  pickup_date: z.unknown().optional(),
  return_date: z.unknown().optional(),
  pickup_location: z.unknown().optional(),
  destination: z.unknown().optional(),
  estimated_budget: z.union([z.number(), z.string(), z.null()]).optional(),
  notes: z.unknown().optional(),
  priority: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'medium',
    z.enum(VALID_LEAD_PRIORITIES).default('medium')
  ),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'new',
    z.enum(VALID_LEAD_STATUSES).default('new')
  ),
})

export interface LeadActionResult {
  success: boolean
  error?: string
  lead?: Record<string, unknown>
  customer_id?: string
}

export async function createLeadAction(leadData: Record<string, unknown>): Promise<LeadActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please refresh and sign in again.' }
    }

    const parsed = createLeadSchema.safeParse(leadData)
    if (!parsed.success) {
      return {
        success: false,
        error: formatZodIssueError(parsed.error),
      }
    }

    const data = parsed.data
    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: data.business_division,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }

    const pickupDate = cleanOptionalDate(data.pickup_date)
    const returnDate = cleanOptionalDate(data.return_date)

    if (pickupDate && returnDate && returnDate < pickupDate) {
      return {
        success: false,
        error: 'Estimated return date cannot be earlier than estimated pickup date.',
      }
    }

    const email = cleanOptionalText(data.email)
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: 'Please enter a valid email address.' }
    }

    let estimatedBudget: number | null = null
    if (data.estimated_budget !== undefined && data.estimated_budget !== null && data.estimated_budget !== '') {
      const numeric = Number(data.estimated_budget)
      if (!Number.isFinite(numeric) || numeric < 0) {
        return { success: false, error: 'Estimated budget must be a valid non-negative number.' }
      }
      estimatedBudget = numeric
    }

    const sourceDetail = data.source === 'other' ? cleanOptionalText(data.source_detail) : null
    const whatsapp = cleanOptionalText(data.whatsapp) || data.mobile
    const insertPayload = {
      business_division: divRes.division,
      prospect_name: data.prospect_name,
      mobile: data.mobile,
      whatsapp,
      email,
      source: data.source,
      source_detail: sourceDetail,
      enquiry_type: cleanOptionalText(data.enquiry_type) || 'rental',
      interested_vehicle_name: cleanOptionalText(data.interested_vehicle_name),
      pickup_date: pickupDate,
      return_date: returnDate,
      pickup_location: cleanOptionalText(data.pickup_location),
      destination: cleanOptionalText(data.destination),
      estimated_budget: estimatedBudget,
      notes: cleanOptionalText(data.notes),
      priority: data.priority,
      status: data.status,
      created_by: user.id,
    }

    const { data: newLead, error } = await supabase
      .from('crm_leads')
      .insert(insertPayload)
      .select()
      .single()

    if (error || !newLead) {
      return {
        success: false,
        error: error?.message ? `Failed to create lead record: ${error.message}` : 'Failed to create lead record.',
      }
    }

    // Write structured audit trail into public.audit_logs (non-blocking if logging fails)
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'LEAD_CREATED',
      p_entity_type: 'crm_lead',
      p_entity_id: newLead.id,
      p_description: `Created lead ${newLead.lead_number} for prospect ${newLead.prospect_name} (${newLead.source})`,
      p_metadata: {
        lead_number: newLead.lead_number,
        source: newLead.source,
        priority: newLead.priority,
      },
    })

    revalidatePath('/dashboard/leads')
    revalidatePath('/dashboard')
    return { success: true, lead: newLead }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected server error creating lead record.',
    }
  }
}

export async function updateLeadStatusAction(
  leadId: string,
  status: string,
  lostReason?: string,
  lostNotes?: string
): Promise<LeadActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    if (!VALID_LEAD_STATUSES.includes(status as (typeof VALID_LEAD_STATUSES)[number])) {
      return { success: false, error: `Invalid lead status "${status}".` }
    }

    const { data: leadMeta } = await supabase
      .from('crm_leads')
      .select('business_division')
      .eq('id', leadId)
      .maybeSingle()
    if (leadMeta) {
      const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
      if (!isRecordDivisionAllowed(divCtx.divisionAccess, (leadMeta as { business_division?: string }).business_division)) {
        return { success: false, error: 'Access denied: cannot modify leads from another division.' }
      }
    }

    const updatePayload: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    }

    if (status === 'lost') {
      updatePayload.lost_reason = cleanOptionalText(lostReason) || 'No response'
      updatePayload.lost_notes = cleanOptionalText(lostNotes)
      updatePayload.lost_at = new Date().toISOString()
      updatePayload.lost_by = user.id
    }

    const { error } = await supabase.from('crm_leads').update(updatePayload).eq('id', leadId)
    if (error) {
      return { success: false, error: `Failed to update lead status: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'LEAD_STATUS_CHANGED',
      p_entity_type: 'crm_lead',
      p_entity_id: leadId,
      p_description: `Updated lead status to ${status.toUpperCase()}${status === 'lost' ? ` (Reason: ${updatePayload.lost_reason})` : ''}`,
      p_metadata: { status, lost_reason: updatePayload.lost_reason || null },
    })

    revalidatePath('/dashboard/leads')
    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update lead status.',
    }
  }
}

export async function convertLeadToCustomerAction(leadId: string): Promise<LeadActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { data: lead, error: fetchErr } = await supabase
      .from('crm_leads')
      .select('*')
      .eq('id', leadId)
      .single()

    if (fetchErr || !lead) {
      return { success: false, error: 'Lead record not found.' }
    }

    if (lead.customer_id) {
      return { success: true, customer_id: lead.customer_id }
    }

    const safeCustomerSource = VALID_CUSTOMER_SOURCES.has(lead.source) ? lead.source : 'other'

    const { data: newCustomer, error: custErr } = await supabase
      .from('customers')
      .insert({
        customer_type: 'individual',
        full_name: lead.prospect_name,
        mobile: lead.mobile,
        whatsapp: lead.whatsapp || lead.mobile,
        email: cleanOptionalText(lead.email),
        source: safeCustomerSource,
        source_detail: cleanOptionalText(lead.source_detail),
        notes: cleanOptionalText(lead.notes),
        status: 'active',
        created_by: user.id,
      })
      .select()
      .single()

    if (custErr || !newCustomer) {
      return {
        success: false,
        error: custErr?.message ? `Failed to create customer from lead: ${custErr.message}` : 'Failed to create customer from lead.',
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

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'LEAD_CONVERTED_TO_CUSTOMER',
      p_entity_type: 'crm_lead',
      p_entity_id: leadId,
      p_description: `Converted lead ${lead.lead_number} into customer ${newCustomer.customer_code}`,
      p_metadata: { customer_id: newCustomer.id, customer_code: newCustomer.customer_code },
    })

    revalidatePath('/dashboard/leads')
    revalidatePath('/dashboard/customers')
    revalidatePath('/dashboard')
    return { success: true, customer_id: newCustomer.id }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to convert lead to customer.',
    }
  }
}
