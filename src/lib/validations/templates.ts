import { z } from 'zod'
import { emptyToNull, emptyToUndefined, preprocessEnumValue } from './zod-helpers'

export const documentTemplateSchema = z.object({
  id: z.preprocess(emptyToUndefined, z.string().uuid().optional()),
  document_type: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum([
      'quotation',
      'hiring_quotation',
      'invoice',
      'receipt',
      'rental_agreement',
      'owner_agreement',
      'user_agreement',
      'user_extension_letter',
      'owner_extension_letter',
    ])
  ),
  template_type: z.preprocess(emptyToNull, z.string().optional().nullable()),
  display_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  quotation_prefix: z.preprocess(emptyToNull, z.string().optional().nullable()),
  default_payment_terms: z.preprocess(emptyToNull, z.string().optional().nullable()),
  hiring_whatsapp_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  body_content: z.preprocess(emptyToNull, z.string().optional().nullable()),
  sections_json: z.array(z.any()).optional().nullable(),
  special_notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  important_message: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_account_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_branch: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_account_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_swift_code: z.preprocess(emptyToNull, z.string().optional().nullable()),
  payment_instructions: z.preprocess(emptyToNull, z.string().optional().nullable()),
  prepared_by_designation: z.preprocess(emptyToNull, z.string().optional().nullable()),
  company_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  default_terms_and_conditions: z.preprocess(emptyToNull, z.string().optional().nullable()),
  is_active: z.boolean().default(true),
})
