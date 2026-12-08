import type { SupabaseClient } from '@supabase/supabase-js'

export interface CustomerSearchRecord {
  id: string
  customer_code: string | null
  full_name: string | null
  company_name: string | null
  nic: string | null
  passport_number: string | null
  mobile: string | null
  whatsapp: string | null
  email: string | null
  address_line_1: string | null
  address: string | null
  driving_license_number: string | null
  signature_url: string | null
}

const CUSTOMER_SEARCH_SELECT =
  'id, customer_code, full_name, company_name, nic, passport_number, mobile, whatsapp, email, address_line_1, address, driving_license_number, signature_url'

/**
 * Searches active customers across name, mobile, WhatsApp, NIC/passport, company, customer code, and email.
 */
export async function searchCustomersInDb(
  supabase: SupabaseClient,
  rawQuery: string,
  limit = 25
): Promise<CustomerSearchRecord[]> {
  const sanitized = rawQuery.replace(/[,()%*\\]/g, ' ').trim()
  const safeLimit = Math.min(Math.max(1, limit), 50)

  let query = supabase
    .from('customers')
    .select(CUSTOMER_SEARCH_SELECT)
    .or('is_archived.is.null,is_archived.eq.false')
    .order('full_name', { ascending: true })
    .limit(safeLimit)

  if (sanitized.length > 0) {
    const pattern = `%${sanitized}%`
    query = query.or(
      [
        `full_name.ilike.${pattern}`,
        `mobile.ilike.${pattern}`,
        `whatsapp.ilike.${pattern}`,
        `nic.ilike.${pattern}`,
        `passport_number.ilike.${pattern}`,
        `company_name.ilike.${pattern}`,
        `customer_code.ilike.${pattern}`,
        `email.ilike.${pattern}`,
      ].join(',')
    )
  }

  const { data, error } = await query
  if (error) {
    throw new Error(`Customer search failed: ${error.message}`)
  }

  return (data || []) as CustomerSearchRecord[]
}
