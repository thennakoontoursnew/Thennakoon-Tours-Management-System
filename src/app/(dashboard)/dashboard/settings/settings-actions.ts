'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { normalizeNumberPrefix } from '@/lib/utils/document-numbering'
import { isPrimarySystemOwner } from '@/lib/auth/owner-guard'
import {
  getPcloudConfigStatus,
  savePcloudSessionToken,
  schedulePcloudMirror,
  testPcloudConnection,
  type PcloudConnectionTestResult,
} from '@/lib/storage/pcloud-sync'

async function verifyPrimaryOwnerSettingsAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: { id: string; email?: string | null }
): Promise<boolean> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role, is_active')
    .eq('id', user.id)
    .maybeSingle()

  return isPrimarySystemOwner(profile, user)
}

const optionalTrimmedText = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return null
    const trimmed = val.trim()
    return trimmed.length > 0 ? trimmed : null
  })

const companySettingsFormSchema = z.object({
  company_name: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : 'Thennakoon Tours')),
  address: optionalTrimmedText,
  phone_primary: optionalTrimmedText,
  phone_secondary: optionalTrimmedText,
  whatsapp_number: optionalTrimmedText,
  fleet_manager_whatsapp: optionalTrimmedText,
  email: optionalTrimmedText,
  website: optionalTrimmedText,
  currency: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : 'LKR')),
  timezone: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : 'Asia/Colombo')),
  quotation_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'QT')),
  booking_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'BK')),
  invoice_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'INV')),
  receipt_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'RCPT')),
  agreement_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'AGR')),
  hiring_quotation_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'W/D')),
  hiring_quotation_start_number: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((val) => {
      const n = Number(val)
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 8120
    }),
  hiring_booking_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'HBK')),
  hiring_invoice_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'HINV')),
  hiring_receipt_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'HRCPT')),
  hiring_agreement_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'HAGR')),
  hiring_expense_prefix: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => normalizeNumberPrefix(val, 'HEXP')),
  hiring_bank_account_name: optionalTrimmedText,
  hiring_bank_name: optionalTrimmedText,
  hiring_bank_branch: optionalTrimmedText,
  hiring_bank_account_number: optionalTrimmedText,
  hiring_bank_swift_code: optionalTrimmedText,
  hiring_whatsapp_number: optionalTrimmedText,
  hiring_default_quotation_terms: optionalTrimmedText,
  default_invoice_terms: optionalTrimmedText,
  default_special_notes: optionalTrimmedText,
  signature_url: optionalTrimmedText,
  company_seal_url: optionalTrimmedText,
  sms_gateway_enabled: z.boolean().default(false),
  sms_gateway_provider: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : 'custom_http')),
  sms_sender_id: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : 'Thennakoon')),
  sms_api_url: optionalTrimmedText,
  sms_api_key: optionalTrimmedText,
})

export type CompanySettingsInput = FormData | Record<string, unknown>

function isFormDataInput(input: CompanySettingsInput): input is FormData {
  return typeof FormData !== 'undefined' && input instanceof FormData
}

function readRawField(input: CompanySettingsInput, key: string): unknown {
  if (isFormDataInput(input)) {
    return input.get(key)
  }
  return input && typeof input === 'object' ? input[key] : null
}

function readInputField(input: CompanySettingsInput, key: string): string | null {
  const value = readRawField(input, key)
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

function readBooleanField(input: CompanySettingsInput, key: string): boolean {
  const value = readRawField(input, key)
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    return normalized === 'on' || normalized === 'true' || normalized === '1'
  }
  return false
}

function normalizeExchangeRates(
  rawRates: Record<string, unknown>
): Record<string, number> {
  return {
    LKR: Number(rawRates.LKR) || 1,
    USD: Number(rawRates.USD) || 300,
    EUR: Number(rawRates.EUR) || 325,
    GBP: Number(rawRates.GBP) || 380,
    AUD: Number(rawRates.AUD) || 195,
  }
}

// =============================================
// SAVE COMPANY SETTINGS (FORM DATA OR JSON HANDLER)
// =============================================
export async function saveCompanySettings(
  input: CompanySettingsInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return { success: false, error: 'Unauthorized: please sign in again.' }
    }

    const isOwnerAuthorized = await verifyPrimaryOwnerSettingsAccess(supabase, user)
    if (!isOwnerAuthorized) {
      return {
        success: false,
        error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Settings.',
      }
    }

    const parsed = companySettingsFormSchema.safeParse({
      company_name: readInputField(input, 'company_name'),
      address: readInputField(input, 'address'),
      phone_primary: readInputField(input, 'phone_primary'),
      phone_secondary: readInputField(input, 'phone_secondary'),
      whatsapp_number: readInputField(input, 'whatsapp_number'),
      fleet_manager_whatsapp: readInputField(input, 'fleet_manager_whatsapp'),
      email: readInputField(input, 'email'),
      website: readInputField(input, 'website'),
      currency: readInputField(input, 'currency'),
      timezone: readInputField(input, 'timezone'),
      quotation_prefix: readInputField(input, 'quotation_prefix'),
      booking_prefix: readInputField(input, 'booking_prefix'),
      invoice_prefix: readInputField(input, 'invoice_prefix'),
      receipt_prefix: readInputField(input, 'receipt_prefix'),
      agreement_prefix: readInputField(input, 'agreement_prefix'),
      hiring_quotation_prefix: readInputField(input, 'hiring_quotation_prefix'),
      hiring_quotation_start_number: readInputField(input, 'hiring_quotation_start_number'),
      hiring_booking_prefix: readInputField(input, 'hiring_booking_prefix'),
      hiring_invoice_prefix: readInputField(input, 'hiring_invoice_prefix'),
      hiring_receipt_prefix: readInputField(input, 'hiring_receipt_prefix'),
      hiring_agreement_prefix: readInputField(input, 'hiring_agreement_prefix'),
      hiring_expense_prefix: readInputField(input, 'hiring_expense_prefix'),
      hiring_bank_account_name: readInputField(input, 'hiring_bank_account_name'),
      hiring_bank_name: readInputField(input, 'hiring_bank_name'),
      hiring_bank_branch: readInputField(input, 'hiring_bank_branch'),
      hiring_bank_account_number: readInputField(input, 'hiring_bank_account_number'),
      hiring_bank_swift_code: readInputField(input, 'hiring_bank_swift_code'),
      hiring_whatsapp_number: readInputField(input, 'hiring_whatsapp_number'),
      hiring_default_quotation_terms: readInputField(input, 'hiring_default_quotation_terms'),
      default_invoice_terms: readInputField(input, 'default_invoice_terms'),
      default_special_notes: readInputField(input, 'default_special_notes'),
      signature_url: readInputField(input, 'signature_url'),
      company_seal_url: readInputField(input, 'company_seal_url'),
      sms_gateway_enabled: readBooleanField(input, 'sms_gateway_enabled'),
      sms_gateway_provider: readInputField(input, 'sms_gateway_provider'),
      sms_sender_id: readInputField(input, 'sms_sender_id'),
      sms_api_url: readInputField(input, 'sms_api_url'),
      sms_api_key: readInputField(input, 'sms_api_key'),
    })

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid company settings form input.',
      }
    }

    const rawExchangeRates = readRawField(input, 'default_exchange_rates')
    let defaultExchangeRates: Record<string, number> = {
      LKR: 1,
      USD: 300,
      EUR: 325,
      GBP: 380,
      AUD: 195,
    }
    if (
      rawExchangeRates &&
      typeof rawExchangeRates === 'object' &&
      !Array.isArray(rawExchangeRates)
    ) {
      defaultExchangeRates = normalizeExchangeRates(
        rawExchangeRates as Record<string, unknown>
      )
    } else if (typeof rawExchangeRates === 'string' && rawExchangeRates.trim().length > 0) {
      try {
        const jsonRates = JSON.parse(rawExchangeRates) as Record<string, unknown>
        if (jsonRates && typeof jsonRates === 'object' && !Array.isArray(jsonRates)) {
          defaultExchangeRates = normalizeExchangeRates(jsonRates)
        }
      } catch {
        // Ignore malformed optional exchange rates JSON and use field fallbacks
      }
    } else {
      const usd = Number(readInputField(input, 'rate_usd')) || 300
      const eur = Number(readInputField(input, 'rate_eur')) || 325
      const gbp = Number(readInputField(input, 'rate_gbp')) || 380
      const aud = Number(readInputField(input, 'rate_aud')) || 195
      defaultExchangeRates = { LKR: 1, USD: usd, EUR: eur, GBP: gbp, AUD: aud }
    }

    // Query existing row to preserve single-record primary key ID
    const { data: existing, error: selectErr } = await supabase
      .from('company_settings')
      .select('id')
      .limit(1)
      .maybeSingle()

    let existingId = existing?.id || null
    if (selectErr && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const adminClient = createAdminClient()
        const { data: adminExisting } = await adminClient
          .from('company_settings')
          .select('id')
          .limit(1)
          .maybeSingle()
        existingId = adminExisting?.id || null
      } catch {
        // Non-fatal fallback
      }
    }

    const payload: Record<string, unknown> = {
      ...parsed.data,
      supported_currencies: ['LKR', 'USD', 'EUR', 'GBP', 'AUD'],
      default_exchange_rates: defaultExchangeRates,
      updated_at: new Date().toISOString(),
    }

    const writeSettings = async (
      client: typeof supabase,
      writePayload: Record<string, unknown>
    ) => {
      if (existingId) {
        return await client
          .from('company_settings')
          .update(writePayload)
          .eq('id', existingId)
      }
      return await client.from('company_settings').insert(writePayload)
    }

    // Primary attempt via user client
    let { error } = await writeSettings(supabase, payload)

    // Fallback attempt via admin client if RLS or permission issue arises
    if (error && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.warn('[saveCompanySettings] User client failed, retrying via admin client:', error.message)
      try {
        const adminClient = createAdminClient()
        const adminRes = await writeSettings(adminClient, payload)
        error = adminRes.error
      } catch (adminEx: unknown) {
        const adminMsg =
          adminEx instanceof Error ? adminEx.message : 'Admin client fallback exception'
        console.error('[saveCompanySettings] Admin client fallback exception:', adminMsg)
      }
    }

    // Defensive fallback if PostgREST schema cache temporarily misses newly added columns
    if (
      error &&
      /fleet_manager_whatsapp|hiring_|schema cache|PGRST204|42703/i.test(error.message || '')
    ) {
      const payloadWithoutOptional = { ...payload }
      delete payloadWithoutOptional.fleet_manager_whatsapp
      delete payloadWithoutOptional.hiring_quotation_prefix
      delete payloadWithoutOptional.hiring_quotation_start_number
      delete payloadWithoutOptional.hiring_booking_prefix
      delete payloadWithoutOptional.hiring_invoice_prefix
      delete payloadWithoutOptional.hiring_receipt_prefix
      delete payloadWithoutOptional.hiring_agreement_prefix
      delete payloadWithoutOptional.hiring_expense_prefix
      delete payloadWithoutOptional.hiring_bank_account_name
      delete payloadWithoutOptional.hiring_bank_name
      delete payloadWithoutOptional.hiring_bank_branch
      delete payloadWithoutOptional.hiring_bank_account_number
      delete payloadWithoutOptional.hiring_bank_swift_code
      delete payloadWithoutOptional.hiring_whatsapp_number
      delete payloadWithoutOptional.hiring_default_quotation_terms
      const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase
      const retryRes = await writeSettings(dbClient, payloadWithoutOptional)
      error = retryRes.error
    }

    if (error) {
      return { success: false, error: error.message }
    }

    // Re-sync live number_counters prefixes with updated company_settings prefixes
    try {
      const syncClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase
      await syncClient.rpc('resync_all_document_counters')
    } catch (syncErr) {
      console.warn('[saveCompanySettings] Non-fatal counter resync warning:', syncErr)
    }

    try {
      revalidatePath('/dashboard/settings')
      revalidatePath('/dashboard')
      revalidatePath('/dashboard/quotations')
      revalidatePath('/dashboard/bookings')
      revalidatePath('/dashboard/invoices')
      revalidatePath('/dashboard/receipts')
      revalidatePath('/dashboard/agreements')
    } catch (revalErr) {
      console.warn('[saveCompanySettings] Non-fatal revalidatePath error:', revalErr)
    }

    return { success: true }
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred while saving settings.'
    console.error('[saveCompanySettings] Unexpected exception:', err)
    return { success: false, error: message }
  }
}

export async function updateCompanySettingsAction(
  input: CompanySettingsInput
): Promise<{ success: boolean; error?: string }> {
  return await saveCompanySettings(input)
}

// =============================================
// UPDATE SYSTEM SETTINGS
// =============================================
export async function updateSystemSettingsAction(settingKey: string, settingValue: unknown) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to update Company Settings.' }
  }

  const { error } = await supabase
    .from('system_settings')
    .upsert({ setting_key: settingKey, setting_value: settingValue, updated_at: new Date().toISOString() }, { onConflict: 'setting_key' })

  if (error) return { error: error.message }

  revalidatePath('/dashboard/settings')
  return { success: true }
}

// =============================================
// UPDATE ROLE PERMISSIONS MATRIX
// =============================================
export async function updateRolePermissionsAction(role: string, moduleName: string, permissions: { can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify role permissions.' }
  }

  const { error } = await supabase
    .from('role_permissions')
    .upsert(
      {
        role,
        module: moduleName,
        can_view: permissions.can_view,
        can_create: permissions.can_create,
        can_edit: permissions.can_edit,
        can_delete: permissions.can_delete,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'role,module' }
    )

  if (error) return { error: error.message }

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard/users')
  return { success: true }
}

// =============================================
// UPLOAD COMPANY LETTERHEAD ASSET
// =============================================
export async function uploadCompanyLetterheadAction(formData: FormData): Promise<{ success?: boolean; error?: string; url?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Letterhead settings.' }
  }

  const file = formData.get('file') as File | null
  if (!file || typeof file === 'string') {
    return { error: 'Please select a valid image file to upload.' }
  }

  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
  if (!validTypes.includes(file.type)) {
    return { error: 'Invalid file format. Please upload a PNG or JPEG image.' }
  }

  const MAX_SIZE = 5 * 1024 * 1024 // 5MB
  if (file.size > MAX_SIZE) {
    return { error: 'File size exceeds maximum limit of 5MB.' }
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const filePath = `branding/letterhead-${Date.now()}.${ext}`

  const adminClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  // Ensure storage bucket exists
  try {
    await adminClient.storage.createBucket('company-assets', { public: true })
  } catch {}

  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  const { error: uploadError } = await adminClient.storage
    .from('company-assets')
    .upload(filePath, buffer, {
      contentType: file.type,
      upsert: true,
    })

  if (uploadError) {
    console.error('[uploadCompanyLetterheadAction] Storage upload error:', uploadError)
    return { error: `Failed to upload letterhead image: ${uploadError.message}` }
  }

  const { data: publicUrlData } = adminClient.storage
    .from('company-assets')
    .getPublicUrl(filePath)

  const publicUrl = publicUrlData.publicUrl

  // Query existing row to preserve single-record primary key ID
  const { data: existing } = await adminClient
    .from('company_settings')
    .select('id')
    .limit(1)
    .maybeSingle()

  const payload: Record<string, unknown> = {
    letterhead_url: publicUrl,
    updated_at: new Date().toISOString(),
  }
  if (existing?.id) {
    payload.id = existing.id
  }

  const { error: updateError } = await adminClient
    .from('company_settings')
    .upsert(payload, { onConflict: 'id' })

  if (updateError) {
    console.error('[uploadCompanyLetterheadAction] Settings update error:', updateError)
    return { error: `Failed to update company settings: ${updateError.message}` }
  }

  schedulePcloudMirror({
    buffer,
    filename: filePath.split('/').pop() || `letterhead-${Date.now()}.${ext}`,
    subfolder: 'Documents/Branding',
    contentType: file.type,
  })

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard/invoices')
  revalidatePath('/dashboard/agreements')
  revalidatePath('/dashboard/quotations')
  revalidatePath('/dashboard/receipts')

  return { success: true, url: publicUrl }
}

// =============================================
// REMOVE COMPANY LETTERHEAD (RESET TO DEFAULT)
// =============================================
export async function removeCompanyLetterheadAction(): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Letterhead settings.' }
  }

  const adminClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  const { data: existing } = await adminClient
    .from('company_settings')
    .select('id')
    .limit(1)
    .maybeSingle()

  const payload: Record<string, unknown> = {
    letterhead_url: null,
    updated_at: new Date().toISOString(),
  }
  if (existing?.id) {
    payload.id = existing.id
  }

  const { error: updateError } = await adminClient
    .from('company_settings')
    .upsert(payload, { onConflict: 'id' })

  if (updateError) {
    return { error: `Failed to reset letterhead: ${updateError.message}` }
  }

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard/invoices')
  revalidatePath('/dashboard/agreements')
  revalidatePath('/dashboard/quotations')
  revalidatePath('/dashboard/receipts')

  return { success: true }
}

// =============================================
// UPLOAD COMPANY SEAL / RUBBER STAMP
// =============================================
export async function uploadCompanySealAction(formData: FormData): Promise<{ success?: boolean; error?: string; url?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Seal settings.' }
  }

  const file = formData.get('file') as File | null
  if (!file || typeof file === 'string') {
    return { error: 'Please select a valid seal image file to upload.' }
  }

  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
  if (!validTypes.includes(file.type)) {
    return { error: 'Invalid file format. Please upload a PNG, JPG, or WEBP image.' }
  }

  if (file.size > 5 * 1024 * 1024) {
    return { error: 'File size exceeds maximum limit of 5MB.' }
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const filePath = `branding/company-seal-${Date.now()}.${ext}`
  const adminClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  try {
    await adminClient.storage.createBucket('company-assets', { public: true })
  } catch {}

  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  const { error: uploadError } = await adminClient.storage
    .from('company-assets')
    .upload(filePath, buffer, {
      contentType: file.type,
      upsert: true,
    })

  if (uploadError) {
    return { error: `Failed to upload company seal image: ${uploadError.message}` }
  }

  const { data: publicUrlData } = adminClient.storage
    .from('company-assets')
    .getPublicUrl(filePath)

  const publicUrl = publicUrlData.publicUrl

  const { data: existing } = await adminClient
    .from('company_settings')
    .select('id')
    .limit(1)
    .maybeSingle()

  const payload: Record<string, unknown> = {
    company_seal_url: publicUrl,
    updated_at: new Date().toISOString(),
  }
  if (existing?.id) {
    payload.id = existing.id
  }

  const { error: updateError } = await adminClient
    .from('company_settings')
    .upsert(payload, { onConflict: 'id' })

  if (updateError) {
    return { error: `Failed to save company seal URL: ${updateError.message}` }
  }

  schedulePcloudMirror({
    buffer,
    filename: filePath.split('/').pop() || `company-seal-${Date.now()}.${ext}`,
    subfolder: 'Documents/Branding',
    contentType: file.type,
  })

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard/agreements')
  return { success: true, url: publicUrl }
}

// =============================================
// REMOVE COMPANY SEAL / RUBBER STAMP
// =============================================
export async function removeCompanySealAction(): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }
  if (!(await verifyPrimaryOwnerSettingsAccess(supabase, user))) {
    return { error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Seal settings.' }
  }

  const adminClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

  const { data: existing } = await adminClient
    .from('company_settings')
    .select('id')
    .limit(1)
    .maybeSingle()

  const payload: Record<string, unknown> = {
    company_seal_url: null,
    updated_at: new Date().toISOString(),
  }
  if (existing?.id) {
    payload.id = existing.id
  }

  const { error: updateError } = await adminClient
    .from('company_settings')
    .upsert(payload, { onConflict: 'id' })

  if (updateError) {
    return { error: `Failed to remove company seal: ${updateError.message}` }
  }

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard/agreements')
  return { success: true }
}

// =============================================
// TEST PCLOUD CONNECTION / VERIFY CODE OR TOKEN
// =============================================
async function ensureOwnerForPcloudAction(): Promise<
  | { ok: true }
  | { ok: false; result: PcloudConnectionTestResult }
> {
  const status = getPcloudConfigStatus()
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      ok: false,
      result: {
        ok: false,
        authMode: status.authMode,
        region: status.region,
        baseUrl: status.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        error: 'Not authenticated.',
        testedAt: new Date().toISOString(),
      },
    }
  }

  const authorized = await verifyPrimaryOwnerSettingsAccess(supabase, user)
  if (!authorized) {
    return {
      ok: false,
      result: {
        ok: false,
        authMode: status.authMode,
        region: status.region,
        baseUrl: status.baseUrl,
        rootFolder: status.rootFolder,
        folderCreated: false,
        error: 'Forbidden: only Senitha Anujaya (Owner) can test or configure Cloud Backup connections.',
        testedAt: new Date().toISOString(),
      },
    }
  }

  return { ok: true }
}

export async function testPcloudConnectionAction(
  verificationCode?: string
): Promise<PcloudConnectionTestResult> {
  const status = getPcloudConfigStatus()
  try {
    const authCheck = await ensureOwnerForPcloudAction()
    if (!authCheck.ok) return authCheck.result

    const result = await testPcloudConnection(verificationCode)
    if (result.ok) {
      revalidatePath('/dashboard/settings')
    }
    return result
  } catch (err: unknown) {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      error: err instanceof Error ? err.message : 'Unexpected error while testing pCloud.',
      testedAt: new Date().toISOString(),
    }
  }
}

export async function savePcloudSessionTokenAction(
  sessionToken: string
): Promise<PcloudConnectionTestResult> {
  const status = getPcloudConfigStatus()
  try {
    const authCheck = await ensureOwnerForPcloudAction()
    if (!authCheck.ok) return authCheck.result

    const result = await savePcloudSessionToken(sessionToken)
    if (result.ok) {
      revalidatePath('/dashboard/settings')
    }
    return result
  } catch (err: unknown) {
    return {
      ok: false,
      authMode: status.authMode,
      region: status.region,
      baseUrl: status.baseUrl,
      rootFolder: status.rootFolder,
      folderCreated: false,
      error: err instanceof Error ? err.message : 'Unexpected error while saving pCloud token.',
      testedAt: new Date().toISOString(),
    }
  }
}
