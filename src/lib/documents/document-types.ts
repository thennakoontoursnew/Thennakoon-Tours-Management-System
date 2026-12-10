/**
 * Shared Document Type definitions, labels, validation, and upload helpers
 * across Customer, Vehicle Owner, Vehicle, and Driver modules.
 */

export type DocumentEntityType = 'customer' | 'owner' | 'vehicle' | 'driver'

export interface DocumentTypeOption {
  value: string
  label: string
  entities: DocumentEntityType[]
}

export const DOCUMENT_TYPE_OPTIONS: DocumentTypeOption[] = [
  { value: 'driving_license', label: 'Driving License', entities: ['customer', 'driver', 'owner'] },
  { value: 'driving_license_front', label: 'Driving License — Front', entities: ['driver', 'customer'] },
  { value: 'driving_license_back', label: 'Driving License — Back', entities: ['driver', 'customer'] },
  { value: 'nic_front', label: 'National Identity Card (NIC) — Front', entities: ['customer', 'owner', 'driver'] },
  { value: 'nic_back', label: 'National Identity Card (NIC) — Back', entities: ['customer', 'owner', 'driver'] },
  { value: 'passport', label: 'Passport', entities: ['customer', 'owner', 'driver'] },
  { value: 'water_bill', label: 'Water Bill (Utility / Billing Proof)', entities: ['customer', 'owner', 'driver', 'vehicle'] },
  { value: 'electricity_bill', label: 'Electricity Bill (Utility / Billing Proof)', entities: ['customer', 'owner', 'driver', 'vehicle'] },
  { value: 'company_registration', label: 'Company Registration (BR)', entities: ['customer', 'owner'] },
  { value: 'authorization_letter', label: 'Authorization Letter', entities: ['customer', 'owner', 'vehicle'] },
  { value: 'insurance', label: 'Insurance Certificate / Policy', entities: ['vehicle', 'owner'] },
  { value: 'revenue_license', label: 'Revenue License', entities: ['vehicle', 'owner'] },
  { value: 'registration', label: 'Vehicle Registration Certificate (CR)', entities: ['vehicle', 'owner'] },
  { value: 'emission_test', label: 'Emission Test Certificate', entities: ['vehicle'] },
  { value: 'fitness_certificate', label: 'Fitness Certificate', entities: ['vehicle'] },
  { value: 'lease_finance', label: 'Lease / Finance Agreement', entities: ['vehicle', 'owner'] },
  { value: 'police_clearance', label: 'Police Clearance Certificate', entities: ['driver'] },
  { value: 'medical_certificate', label: 'Medical Certificate', entities: ['driver'] },
  { value: 'profile_photo', label: 'Profile / ID Photo', entities: ['driver', 'customer', 'owner'] },
  { value: 'owner_agreement_copy', label: 'Signed Owner Agreement Copy', entities: ['owner', 'vehicle'] },
  { value: 'other', label: 'Other Document', entities: ['customer', 'owner', 'vehicle', 'driver'] },
]

export const ALLOWED_DOCUMENT_TYPES = new Set(DOCUMENT_TYPE_OPTIONS.map((opt) => opt.value))

export function getDocumentOptionsForEntity(entity: DocumentEntityType): DocumentTypeOption[] {
  const matched = DOCUMENT_TYPE_OPTIONS.filter((opt) => opt.entities.includes(entity))
  return matched.length > 0 ? matched : DOCUMENT_TYPE_OPTIONS
}

export function getDocumentTypeLabel(docType: string): string {
  const found = DOCUMENT_TYPE_OPTIONS.find((opt) => opt.value === docType)
  if (found) return found.label
  return docType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
])

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
  'pdf',
])

export const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024 // 10 MB

export function isSupportedDocumentFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase()
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  return ALLOWED_DOCUMENT_MIME_TYPES.has(mime) || ALLOWED_DOCUMENT_EXTENSIONS.has(ext)
}

export function isImageDocument(fileNameOrUrl?: string | null, mimeType?: string | null): boolean {
  const mime = (mimeType || '').toLowerCase()
  if (mime.startsWith('image/')) return true
  const raw = (fileNameOrUrl || '').split('?')[0].toLowerCase()
  return /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(raw)
}

const VEHICLE_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /insur|policy|ceylinco|slic|allianz|hnb|aia/i, type: 'insurance' },
  { pattern: /rev|licen|rl/i, type: 'revenue_license' },
  { pattern: /emiss|eco|smoke|vet/i, type: 'emission_test' },
  { pattern: /\bcr\b|regis|book/i, type: 'registration' },
  { pattern: /fit/i, type: 'fitness_certificate' },
  { pattern: /lease|finan|bank/i, type: 'lease_finance' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
]

const DRIVER_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /(licen|dl).*(front|f\b)|front.*(licen|dl)/i, type: 'driving_license_front' },
  { pattern: /(licen|dl).*(back|b\b|rear)|back.*(licen|dl)/i, type: 'driving_license_back' },
  { pattern: /licen|\bdl\b/i, type: 'driving_license_front' },
  { pattern: /nic.*(back|b\b|rear)|back.*nic/i, type: 'nic_back' },
  { pattern: /nic/i, type: 'nic_front' },
  { pattern: /police|clear|grama/i, type: 'police_clearance' },
  { pattern: /med|health|doctor/i, type: 'medical_certificate' },
  { pattern: /photo|selfie|portrait|face|avatar/i, type: 'profile_photo' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
  { pattern: /passport/i, type: 'passport' },
]

const OWNER_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /nic.*(back|b\b|rear)|back.*nic/i, type: 'nic_back' },
  { pattern: /nic/i, type: 'nic_front' },
  { pattern: /passport/i, type: 'passport' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
  { pattern: /\bbr\b|business|comp.*reg/i, type: 'company_registration' },
  { pattern: /auth|consent|power/i, type: 'authorization_letter' },
  { pattern: /agree|contract|signed/i, type: 'owner_agreement_copy' },
  { pattern: /\bcr\b|regis/i, type: 'registration' },
]

const CUSTOMER_FILENAME_RULES: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /(licen|dl).*(front|f\b)|front.*(licen|dl)/i, type: 'driving_license_front' },
  { pattern: /(licen|dl).*(back|b\b|rear)|back.*(licen|dl)/i, type: 'driving_license_back' },
  { pattern: /licen|\bdl\b/i, type: 'driving_license' },
  { pattern: /nic.*(back|b\b|rear)|back.*nic/i, type: 'nic_back' },
  { pattern: /nic/i, type: 'nic_front' },
  { pattern: /passport/i, type: 'passport' },
  { pattern: /water|nwsdb/i, type: 'water_bill' },
  { pattern: /elec|ceb|leco|light/i, type: 'electricity_bill' },
  { pattern: /\bbr\b|business|comp.*reg/i, type: 'company_registration' },
  { pattern: /auth|consent|power/i, type: 'authorization_letter' },
]

export function guessDocumentTypeFromFilename(
  entityType: DocumentEntityType,
  filename: string,
  fallbackType = 'other'
): string {
  const lower = (filename || '').toLowerCase()
  for (const docType of ALLOWED_DOCUMENT_TYPES) {
    if (lower.startsWith(`${docType}_`)) {
      return docType
    }
  }

  const rules =
    entityType === 'vehicle'
      ? VEHICLE_FILENAME_RULES
      : entityType === 'driver'
      ? DRIVER_FILENAME_RULES
      : entityType === 'customer'
      ? CUSTOMER_FILENAME_RULES
      : OWNER_FILENAME_RULES

  for (const rule of rules) {
    if (rule.pattern.test(filename)) {
      return rule.type
    }
  }
  return fallbackType
}
