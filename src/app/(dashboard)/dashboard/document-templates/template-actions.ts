'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { documentTemplateSchema } from '@/lib/validations/templates'
import { normalizeNewlines } from '@/lib/utils/formatters'
import { isPrimarySystemOwner } from '@/lib/auth/owner-guard'
import {
  DEFAULT_HIRING_BANK_DETAILS,
  DEFAULT_HIRING_QUOTATION_TERMS,
} from '@/lib/divisions/hiring-quotation-defaults'
import {
  DEFAULT_OWNER_AGREEMENT_TEMPLATE_BODY,
  DEFAULT_USER_AGREEMENT_TEMPLATE_BODY,
} from '@/lib/agreements/template-renderer'
import {
  AgreementSection,
  DEFAULT_OWNER_AGREEMENT_SECTIONS,
  DEFAULT_USER_AGREEMENT_SECTIONS,
  sectionsToMarkdown,
} from '@/lib/agreements/section-template-renderer'
import {
  DEFAULT_USER_EXTENSION_LETTER_SECTIONS,
  DEFAULT_OWNER_EXTENSION_LETTER_SECTIONS,
  DEFAULT_USER_EXTENSION_LETTER_BODY,
  DEFAULT_OWNER_EXTENSION_LETTER_BODY,
} from '@/lib/agreements/extension-template-renderer'
import { z } from 'zod'

type TemplateInput = z.infer<typeof documentTemplateSchema>

const DEFAULT_QUOTATION_TEMPLATE = {
  document_type: 'quotation',
  display_name: 'Standard Quotation Template',
  special_notes: `• 700km allowed.
• This quotation is valid for 24 hours only.
• Vehicles are subject to availability.
• If a booking is cancelled after making the advance payment, the advance payment is non-refundable.
• Above rates exclude tax charges.
• To reserve a vehicle, a minimum advance payment is required.`,
  important_message: `Please find the account details below. Kindly ensure the payment is made on or before the due date to the mentioned account. Once the payment is completed, please WhatsApp the payment slip to the company contact number and mention the vehicle registration number as the reference.`,
  bank_account_name: 'Thennakoon Tours (Pvt) Ltd',
  bank_name: 'Nations Trust Bank',
  bank_branch: 'Nugegoda',
  bank_account_number: '100530013140',
  bank_swift_code: 'NTBCLKLX',
  payment_instructions: 'Kindly ensure payment is completed on or before the due date. Please mention vehicle registration number as reference.',
  prepared_by_designation: 'Admin & Marketing Assistant',
  company_name: 'Thennakoon Tours (Pvt) Ltd',
  default_terms_and_conditions: 'Standard Thennakoon Tours quotation terms and conditions apply.',
  is_active: true,
}

const DEFAULT_INVOICE_TEMPLATE = {
  document_type: 'invoice',
  display_name: 'Standard Invoice Template',
  special_notes: `• Payment due within 7 days of invoice date.
• Late payments subject to a 2% monthly surcharge.`,
  important_message: `Please send payment receipt confirmation to info@thennakoontours.com once transferred.`,
  bank_account_name: 'Thennakoon Tours (Pvt) Ltd',
  bank_name: 'Nations Trust Bank',
  bank_branch: 'Nugegoda',
  bank_account_number: '100530013140',
  bank_swift_code: 'NTBCLKLX',
  payment_instructions: 'Please send bank transfer receipt with invoice number as reference.',
  prepared_by_designation: 'Accounts Manager',
  company_name: 'Thennakoon Tours (Pvt) Ltd',
  default_terms_and_conditions: 'Standard Thennakoon Tours billing terms apply.',
  is_active: true,
}

const DEFAULT_RECEIPT_TEMPLATE = {
  document_type: 'receipt',
  display_name: 'Standard Receipt Template',
  special_notes: 'Official Proof of Payment. Retain this receipt for your records.',
  important_message: 'Payment received with thanks. We appreciate your business!',
  bank_account_name: 'Thennakoon Tours (Pvt) Ltd',
  bank_name: 'Nations Trust Bank',
  bank_branch: 'Nugegoda',
  bank_account_number: '100530013140',
  bank_swift_code: 'NTBCLKLX',
  payment_instructions: 'Payment completed successfully.',
  prepared_by_designation: 'Finance Cashier',
  company_name: 'Thennakoon Tours (Pvt) Ltd',
  default_terms_and_conditions: 'This is a computer-generated receipt.',
  is_active: true,
}

const DEFAULT_AGREEMENT_TEMPLATE = {
  document_type: 'rental_agreement',
  display_name: 'Standard Rental Agreement Template',
  special_notes: `• Hirer is fully responsible for vehicle condition during the rental period.
• Any traffic fines or toll charges incurred will be charged to the hirer.`,
  important_message: 'Please inspect vehicle condition with our representative before departure.',
  bank_account_name: 'Thennakoon Tours (Pvt) Ltd',
  bank_name: 'Nations Trust Bank',
  bank_branch: 'Nugegoda',
  bank_account_number: '100530013140',
  bank_swift_code: 'NTBCLKLX',
  payment_instructions: 'Security deposit required prior to vehicle handover.',
  prepared_by_designation: 'Fleet Manager',
  company_name: 'Thennakoon Tours (Pvt) Ltd',
  default_terms_and_conditions: 'Standard Thennakoon Tours vehicle rental agreement terms apply.',
  is_active: true,
}

const DEFAULT_OWNER_AGREEMENT_TEMPLATE = {
  document_type: 'owner_agreement',
  template_type: 'owner_agreement',
  display_name: 'Master Vehicle Owner Agreement Template',
  title: 'Master Vehicle Owner Rental Agreement',
  body_content: DEFAULT_OWNER_AGREEMENT_TEMPLATE_BODY,
  sections_json: DEFAULT_OWNER_AGREEMENT_SECTIONS,
  special_notes: 'Vehicle owner rental agreement master template with dynamic merge tags.',
  is_active: true,
}

const DEFAULT_USER_AGREEMENT_TEMPLATE = {
  document_type: 'user_agreement',
  template_type: 'user_agreement',
  display_name: 'Master User Rental Agreement Template',
  title: 'Master User Rental Agreement',
  body_content: DEFAULT_USER_AGREEMENT_TEMPLATE_BODY,
  sections_json: DEFAULT_USER_AGREEMENT_SECTIONS,
  special_notes: 'Customer vehicle rental agreement master template with dynamic merge tags.',
  is_active: true,
}

const DEFAULT_USER_EXTENSION_LETTER_TEMPLATE = {
  document_type: 'user_extension_letter',
  template_type: 'user_extension_letter',
  display_name: 'User Extension Letter Template',
  title: 'Master Customer Rental Extension Letter',
  body_content: DEFAULT_USER_EXTENSION_LETTER_BODY,
  sections_json: DEFAULT_USER_EXTENSION_LETTER_SECTIONS,
  special_notes: 'Official customer rental agreement extension letter template with dynamic merge tags.',
  is_active: true,
}

const DEFAULT_OWNER_EXTENSION_LETTER_TEMPLATE = {
  document_type: 'owner_extension_letter',
  template_type: 'owner_extension_letter',
  display_name: 'Owner Extension Letter Template',
  title: 'Master Vehicle Owner Extension Letter',
  body_content: DEFAULT_OWNER_EXTENSION_LETTER_BODY,
  sections_json: DEFAULT_OWNER_EXTENSION_LETTER_SECTIONS,
  special_notes: 'Official vehicle owner agreement extension letter template with dynamic merge tags.',
  is_active: true,
}

const DEFAULT_HIRING_QUOTATION_TEMPLATE = {
  document_type: 'hiring_quotation' as const,
  display_name: 'Hiring (With Driver) Quotation Template',
  quotation_prefix: 'W/D',
  default_payment_terms: 'ON DELIVERY',
  hiring_whatsapp_number: DEFAULT_HIRING_BANK_DETAILS.whatsappNumber,
  special_notes: DEFAULT_HIRING_QUOTATION_TERMS.join('\n'),
  important_message:
    'Please find the Nations Trust Bank (Nugegoda) account details below. Kindly WhatsApp your payment slip with the quotation number as reference.',
  bank_account_name: DEFAULT_HIRING_BANK_DETAILS.accountName,
  bank_name: DEFAULT_HIRING_BANK_DETAILS.bankName,
  bank_branch: DEFAULT_HIRING_BANK_DETAILS.branch,
  bank_account_number: DEFAULT_HIRING_BANK_DETAILS.accountNumber,
  bank_swift_code: DEFAULT_HIRING_BANK_DETAILS.swiftCode,
  payment_instructions: `WhatsApp the payment slip to ${DEFAULT_HIRING_BANK_DETAILS.whatsappNumber} as the reference.`,
  prepared_by_designation: 'Admin & Marketing Assistant',
  company_name: 'Thennakoon Tours (Pvt) Ltd',
  default_terms_and_conditions: DEFAULT_HIRING_QUOTATION_TERMS.join('\n'),
  is_active: true,
}

type TemplateRecordMap = Record<string, unknown>

const DEFAULT_TEMPLATE_MAP: Record<string, TemplateRecordMap> = {
  quotation: DEFAULT_QUOTATION_TEMPLATE,
  hiring_quotation: DEFAULT_HIRING_QUOTATION_TEMPLATE,
  invoice: DEFAULT_INVOICE_TEMPLATE,
  receipt: DEFAULT_RECEIPT_TEMPLATE,
  rental_agreement: DEFAULT_AGREEMENT_TEMPLATE,
  owner_agreement: DEFAULT_OWNER_AGREEMENT_TEMPLATE,
  user_agreement: DEFAULT_USER_AGREEMENT_TEMPLATE,
  user_extension_letter: DEFAULT_USER_EXTENSION_LETTER_TEMPLATE,
  owner_extension_letter: DEFAULT_OWNER_EXTENSION_LETTER_TEMPLATE,
}

async function verifyTemplateWritePermission(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: { id: string; email?: string | null }
) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role, is_active')
    .eq('id', user.id)
    .single()

  return isPrimarySystemOwner(profile, user)
}

function cleanTemplateRecord(raw: TemplateRecordMap | null | undefined) {
  if (!raw) return null
  return {
    ...raw,
    document_type: typeof raw.document_type === 'string' ? raw.document_type : '',
    body_content: typeof raw.body_content === 'string' ? raw.body_content : '',
    sections_json: Array.isArray(raw.sections_json) ? (raw.sections_json as AgreementSection[]) : [],
    template_type:
      typeof raw.template_type === 'string'
        ? raw.template_type
        : typeof raw.document_type === 'string'
        ? raw.document_type
        : '',
    special_notes: normalizeNewlines(typeof raw.special_notes === 'string' ? raw.special_notes : ''),
    important_message: normalizeNewlines(typeof raw.important_message === 'string' ? raw.important_message : ''),
    payment_instructions: normalizeNewlines(typeof raw.payment_instructions === 'string' ? raw.payment_instructions : ''),
    default_terms_and_conditions: normalizeNewlines(
      typeof raw.default_terms_and_conditions === 'string' ? raw.default_terms_and_conditions : ''
    ),
  }
}

export async function getDocumentTemplates() {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('document_templates')
      .select('*')
      .order('document_type')

    if (error) return { success: false, error: error.message, templates: [] }
    return { success: true, templates: (data || []).map((row) => cleanTemplateRecord(row as TemplateRecordMap)) }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to load templates.', templates: [] }
  }
}

function normalizeTemplateType(type: string): string {
  return type === 'rental_agreement' ? 'user_agreement' : type
}

export async function getDocumentTemplateByType(type: string) {
  try {
    const normalizedType = normalizeTemplateType(type)
    const supabase = await createClient()

    if (normalizedType === 'hiring_quotation') {
      const [{ data: cs }, { data: qtRow }] = await Promise.all([
        supabase
          .from('company_settings')
          .select(
            'company_name, hiring_quotation_prefix, hiring_default_quotation_terms, hiring_bank_account_name, hiring_bank_name, hiring_bank_branch, hiring_bank_account_number, hiring_bank_swift_code, hiring_whatsapp_number'
          )
          .limit(1)
          .maybeSingle(),
        supabase
          .from('document_templates')
          .select('metadata, prepared_by_designation, company_name')
          .eq('document_type', 'quotation')
          .maybeSingle(),
      ])

      const metaObj =
        qtRow?.metadata && typeof qtRow.metadata === 'object' && !Array.isArray(qtRow.metadata)
          ? (qtRow.metadata as Record<string, unknown>)
          : null
      const metaHiring =
        metaObj?.hiring_quotation &&
        typeof metaObj.hiring_quotation === 'object' &&
        !Array.isArray(metaObj.hiring_quotation)
          ? (metaObj.hiring_quotation as Record<string, unknown>)
          : null

      const strOr = (val: unknown, fallback: string) =>
        typeof val === 'string' && val.trim().length > 0 ? val : fallback

      const whatsapp = strOr(
        cs?.hiring_whatsapp_number,
        strOr(metaHiring?.hiring_whatsapp_number, DEFAULT_HIRING_QUOTATION_TEMPLATE.hiring_whatsapp_number)
      )

      const merged = {
        ...DEFAULT_HIRING_QUOTATION_TEMPLATE,
        display_name: strOr(metaHiring?.display_name, DEFAULT_HIRING_QUOTATION_TEMPLATE.display_name),
        quotation_prefix: strOr(
          cs?.hiring_quotation_prefix,
          strOr(metaHiring?.quotation_prefix, DEFAULT_HIRING_QUOTATION_TEMPLATE.quotation_prefix)
        ),
        default_payment_terms: strOr(
          metaHiring?.default_payment_terms,
          DEFAULT_HIRING_QUOTATION_TEMPLATE.default_payment_terms
        ),
        hiring_whatsapp_number: whatsapp,
        special_notes: normalizeNewlines(
          strOr(
            cs?.hiring_default_quotation_terms,
            strOr(metaHiring?.special_notes, DEFAULT_HIRING_QUOTATION_TEMPLATE.special_notes)
          )
        ),
        important_message: normalizeNewlines(
          strOr(metaHiring?.important_message, DEFAULT_HIRING_QUOTATION_TEMPLATE.important_message)
        ),
        bank_account_name: strOr(
          cs?.hiring_bank_account_name,
          strOr(metaHiring?.bank_account_name, DEFAULT_HIRING_QUOTATION_TEMPLATE.bank_account_name)
        ),
        bank_name: strOr(
          cs?.hiring_bank_name,
          strOr(metaHiring?.bank_name, DEFAULT_HIRING_QUOTATION_TEMPLATE.bank_name)
        ),
        bank_branch: strOr(
          cs?.hiring_bank_branch,
          strOr(metaHiring?.bank_branch, DEFAULT_HIRING_QUOTATION_TEMPLATE.bank_branch)
        ),
        bank_account_number: strOr(
          cs?.hiring_bank_account_number,
          strOr(metaHiring?.bank_account_number, DEFAULT_HIRING_QUOTATION_TEMPLATE.bank_account_number)
        ),
        bank_swift_code: strOr(
          cs?.hiring_bank_swift_code,
          strOr(metaHiring?.bank_swift_code, DEFAULT_HIRING_QUOTATION_TEMPLATE.bank_swift_code)
        ),
        payment_instructions: normalizeNewlines(
          strOr(
            metaHiring?.payment_instructions,
            `WhatsApp the payment slip to ${whatsapp} as the reference.`
          )
        ),
        prepared_by_designation: strOr(
          metaHiring?.prepared_by_designation,
          strOr(qtRow?.prepared_by_designation, DEFAULT_HIRING_QUOTATION_TEMPLATE.prepared_by_designation)
        ),
        company_name: strOr(
          metaHiring?.company_name,
          strOr(cs?.company_name, strOr(qtRow?.company_name, DEFAULT_HIRING_QUOTATION_TEMPLATE.company_name))
        ),
        default_terms_and_conditions: normalizeNewlines(
          strOr(
            metaHiring?.default_terms_and_conditions,
            strOr(cs?.hiring_default_quotation_terms, DEFAULT_HIRING_QUOTATION_TEMPLATE.default_terms_and_conditions)
          )
        ),
      }

      return { success: true, template: cleanTemplateRecord({ id: 'hiring_quotation', ...merged }) }
    }

    const { data } = await supabase
      .from('document_templates')
      .select('*')
      .eq('document_type', normalizedType)
      .maybeSingle()

    const defaultTemplate = DEFAULT_TEMPLATE_MAP[normalizedType] || DEFAULT_QUOTATION_TEMPLATE

    if (data) {
      const cleaned = cleanTemplateRecord(data)
      if (cleaned && (!cleaned.sections_json || cleaned.sections_json.length === 0) && Array.isArray(defaultTemplate.sections_json)) {
        cleaned.sections_json = defaultTemplate.sections_json
      }
      return { success: true, template: cleaned }
    }

    // Fallback: Return safe system default template without crashing
    return { success: true, template: cleanTemplateRecord({ id: 'default', ...defaultTemplate }) }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to load template.' }
  }
}

export async function getAgreementTemplatesOverview() {
  const targetTypes = [
    'user_agreement',
    'owner_agreement',
    'user_extension_letter',
    'owner_extension_letter',
  ]
  const results = await Promise.all(targetTypes.map((type) => getDocumentTemplateByType(type)))
  return results
    .map((res) => res.template)
    .filter((tmpl): tmpl is NonNullable<typeof tmpl> => Boolean(tmpl))
}

export async function updateDocumentTemplate(type: string, values: Partial<TemplateInput> & { sections_json?: AgreementSection[] }) {
  try {
    const normalizedType = normalizeTemplateType(type)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const hasPermission = await verifyTemplateWritePermission(supabase, user)
    if (!hasPermission) {
      return {
        success: false,
        error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to edit Document Settings & Templates.',
      }
    }

    if (normalizedType === 'hiring_quotation') {
      const quotationPrefix = values.quotation_prefix?.trim() || 'W/D'
      const defaultPaymentTerms = values.default_payment_terms?.trim() || 'ON DELIVERY'
      const hiringWhatsapp =
        values.hiring_whatsapp_number?.trim() || DEFAULT_HIRING_BANK_DETAILS.whatsappNumber
      const specialNotes = normalizeNewlines(values.special_notes)
      const hiringSnapshot = {
        display_name: values.display_name?.trim() || DEFAULT_HIRING_QUOTATION_TEMPLATE.display_name,
        quotation_prefix: quotationPrefix,
        default_payment_terms: defaultPaymentTerms,
        hiring_whatsapp_number: hiringWhatsapp,
        special_notes: specialNotes,
        important_message: normalizeNewlines(values.important_message),
        bank_account_name: values.bank_account_name?.trim() || DEFAULT_HIRING_BANK_DETAILS.accountName,
        bank_name: values.bank_name?.trim() || DEFAULT_HIRING_BANK_DETAILS.bankName,
        bank_branch: values.bank_branch?.trim() || DEFAULT_HIRING_BANK_DETAILS.branch,
        bank_account_number: values.bank_account_number?.trim() || DEFAULT_HIRING_BANK_DETAILS.accountNumber,
        bank_swift_code: values.bank_swift_code?.trim() || DEFAULT_HIRING_BANK_DETAILS.swiftCode,
        payment_instructions: normalizeNewlines(values.payment_instructions),
        prepared_by_designation: values.prepared_by_designation?.trim() || 'Admin & Marketing Assistant',
        company_name: values.company_name?.trim() || 'Thennakoon Tours (Pvt) Ltd',
        default_terms_and_conditions:
          normalizeNewlines(values.default_terms_and_conditions) || specialNotes,
        updated_at: new Date().toISOString(),
      }

      const [{ data: csRow }, { data: qtRow }] = await Promise.all([
        supabase.from('company_settings').select('id').limit(1).maybeSingle(),
        supabase.from('document_templates').select('id, metadata').eq('document_type', 'quotation').maybeSingle(),
      ])

      if (csRow?.id) {
        const { error: csErr } = await supabase
          .from('company_settings')
          .update({
            hiring_quotation_prefix: hiringSnapshot.quotation_prefix,
            hiring_default_quotation_terms: hiringSnapshot.special_notes,
            hiring_bank_account_name: hiringSnapshot.bank_account_name,
            hiring_bank_name: hiringSnapshot.bank_name,
            hiring_bank_branch: hiringSnapshot.bank_branch,
            hiring_bank_account_number: hiringSnapshot.bank_account_number,
            hiring_bank_swift_code: hiringSnapshot.bank_swift_code,
            hiring_whatsapp_number: hiringSnapshot.hiring_whatsapp_number,
            updated_at: new Date().toISOString(),
          })
          .eq('id', csRow.id)
        if (csErr) return { success: false, error: csErr.message }
      }

      const prevMeta =
        qtRow?.metadata && typeof qtRow.metadata === 'object' && !Array.isArray(qtRow.metadata)
          ? (qtRow.metadata as Record<string, unknown>)
          : {}
      const mergedMeta = { ...prevMeta, hiring_quotation: hiringSnapshot }

      if (qtRow?.id) {
        const { error: dtErr } = await supabase
          .from('document_templates')
          .update({
            metadata: mergedMeta,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
          })
          .eq('id', qtRow.id)
        if (dtErr) return { success: false, error: dtErr.message }
      } else {
        const { error: upErr } = await supabase
          .from('document_templates')
          .upsert(
            {
              ...DEFAULT_QUOTATION_TEMPLATE,
              metadata: mergedMeta,
              updated_by: user.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'document_type' }
          )
        if (upErr) return { success: false, error: upErr.message }
      }

      try {
        await supabase.rpc('log_audit_action_internal', {
          p_action: 'UPDATE_DOCUMENT_TEMPLATE',
          p_entity_type: 'document_template',
          p_entity_id: null,
          p_description: 'Updated document template for hiring_quotation',
        })
      } catch {
        // Non-fatal audit logging failure
      }

      revalidatePath('/dashboard/document-templates')
      revalidatePath('/dashboard/quotations/new')
      revalidatePath('/dashboard/settings')
      return {
        success: true,
        template: cleanTemplateRecord({ id: 'hiring_quotation', document_type: 'hiring_quotation', ...hiringSnapshot }),
      }
    }

    const defaultTitle =
      typeof DEFAULT_TEMPLATE_MAP[normalizedType]?.title === 'string'
        ? DEFAULT_TEMPLATE_MAP[normalizedType].title
        : undefined

    const payload: Record<string, unknown> = {
      document_type: normalizedType,
      template_type: normalizedType,
      display_name: values.display_name?.trim() || `${normalizedType.toUpperCase()} Template`,
      ...(defaultTitle ? { title: defaultTitle } : {}),
      special_notes: normalizeNewlines(values.special_notes),
      important_message: normalizeNewlines(values.important_message),
      bank_account_name: values.bank_account_name?.trim() || null,
      bank_name: values.bank_name?.trim() || null,
      bank_branch: values.bank_branch?.trim() || null,
      bank_account_number: values.bank_account_number?.trim() || null,
      bank_swift_code: values.bank_swift_code?.trim() || null,
      payment_instructions: normalizeNewlines(values.payment_instructions),
      prepared_by_designation: values.prepared_by_designation?.trim() || null,
      company_name: values.company_name?.trim() || null,
      default_terms_and_conditions: normalizeNewlines(values.default_terms_and_conditions),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }

    if (values.body_content !== undefined) {
      payload.body_content = values.body_content
    }

    if (values.sections_json !== undefined) {
      payload.sections_json = values.sections_json
      if (!values.body_content && values.sections_json.length > 0) {
        payload.body_content = sectionsToMarkdown(values.sections_json)
      }
    }

    const { data: savedRow, error } = await supabase
      .from('document_templates')
      .upsert(payload, { onConflict: 'document_type' })
      .select()
      .maybeSingle()

    if (error) return { success: false, error: error.message }

    try {
      await supabase.rpc('log_audit_action_internal', {
        p_action: 'UPDATE_DOCUMENT_TEMPLATE',
        p_entity_type: 'document_template',
        p_entity_id: null,
        p_description: `Updated document template for ${normalizedType}`,
      })
    } catch {
      // Non-fatal audit logging failure
    }

    revalidatePath('/dashboard/document-templates')
    return { success: true, template: cleanTemplateRecord((savedRow as TemplateRecordMap | null) || payload) }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update template.' }
  }
}

export async function resetDocumentTemplateToDefault(type: string) {
  try {
    const normalizedType = normalizeTemplateType(type)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Not authenticated.' }

    const hasPermission = await verifyTemplateWritePermission(supabase, user)
    if (!hasPermission) {
      return {
        success: false,
        error: 'Forbidden: only Senitha Anujaya (Owner) is authorized to edit Document Settings & Templates.',
      }
    }

    if (normalizedType === 'hiring_quotation') {
      const resetRes = await updateDocumentTemplate('hiring_quotation', DEFAULT_HIRING_QUOTATION_TEMPLATE)
      return resetRes
    }

    const defaultObj: TemplateRecordMap = DEFAULT_TEMPLATE_MAP[normalizedType] || DEFAULT_QUOTATION_TEMPLATE

    const { error } = await supabase
      .from('document_templates')
      .upsert({ ...defaultObj, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'document_type' })

    if (error) return { success: false, error: error.message }

    revalidatePath('/dashboard/document-templates')
    return { success: true, template: cleanTemplateRecord(defaultObj) }
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to reset template.' }
  }
}
