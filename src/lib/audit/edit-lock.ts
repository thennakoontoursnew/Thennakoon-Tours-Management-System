export type LockableEntityType = 'vehicle' | 'customer' | 'vehicle_owner' | 'driver'

export interface EditLockClassification {
  hasChanges: boolean
  emptyAdditions: Record<string, unknown>
  addedEmptyFields: string[]
  previousValues: Record<string, unknown>
  proposedChanges: Record<string, unknown>
  modifiedExistingFields: string[]
}

export interface EditApprovalRequestRow {
  id: string
  entity_type: LockableEntityType
  entity_id: string
  entity_label: string | null
  requested_by: string
  requested_by_name: string | null
  requested_by_role: string | null
  change_reason: string
  proposed_changes: Record<string, unknown>
  previous_values: Record<string, unknown>
  empty_additions: Record<string, unknown> | null
  status: 'pending' | 'approved' | 'rejected'
  reviewed_by: string | null
  reviewed_by_name: string | null
  reviewed_at: string | null
  review_note: string | null
  created_at: string
}

export const LOCKABLE_FIELD_LABELS: Record<string, string> = {
  vehicle_name: 'Vehicle Display Name',
  brand: 'Brand',
  model: 'Model',
  manufacture_year: 'Manufacture Year',
  category_id: 'Vehicle Category',
  registration_number: 'Registration Number',
  chassis_number: 'Chassis Number',
  engine_number: 'Engine Number',
  transmission: 'Transmission',
  fuel_type: 'Fuel Type',
  seat_count: 'Passenger Seats',
  colour: 'Colour',
  current_mileage: 'Current Odometer Mileage',
  daily_rate: 'Selling Daily Rate (Self-Drive)',
  weekly_rate: 'Selling Weekly Rate',
  monthly_rate: 'Selling Monthly Rate (Self-Drive)',
  refundable_deposit: 'Refundable Security Deposit',
  allowed_km_per_day: 'Allowed KM / Day',
  extra_km_charge: 'Extra KM Charge',
  owner_daily_rate_self: 'Owner Daily Payout (Self-Drive)',
  owner_monthly_rate_self: 'Owner Monthly Payout (Self-Drive)',
  owner_daily_rate_with_driver: 'Owner Daily Payout (With Driver)',
  owner_monthly_rate_with_driver: 'Owner Monthly Payout (With Driver)',
  selling_daily_rate_with_driver: 'Selling Daily Rate (With Driver)',
  selling_monthly_rate_with_driver: 'Selling Monthly Rate (With Driver)',
  driver_bata_per_day: 'Driver Bata / Day',
  monthly_km_quota: 'Owner Monthly KM Quota',
  owner_excess_km_rate: 'Owner Excess KM Rate',
  service_interval_km: 'Service Interval KM',
  next_service_date: 'Next Service Date',
  insurance_expiry: 'Insurance Expiry Date',
  revenue_license_expiry: 'Revenue License Expiry Date',
  emission_test_expiry: 'Emission Test Expiry Date',
  gps_installed: 'GPS Installed',
  tracker_id: 'GPS Tracker ID',
  status: 'Status',
  description: 'Description',
  notes: 'Notes',
  ownership_type: 'Ownership Type',
  vehicle_owner_id: 'Linked Vehicle Owner',

  customer_type: 'Customer Type',
  full_name: 'Full Name',
  company_name: 'Company Name',
  nic: 'NIC Number',
  passport_number: 'Passport Number',
  nationality: 'Nationality',
  date_of_birth: 'Date of Birth',
  gender: 'Gender',
  mobile: 'Mobile Phone',
  whatsapp: 'WhatsApp Number',
  email: 'Email Address',
  address_line_1: 'Address Line 1',
  address_line_2: 'Address Line 2',
  city: 'City',
  country: 'Country',
  driving_license_number: 'Driving License Number',
  driving_license_expiry: 'Driving License Expiry',
  source: 'Lead / Customer Source',
  preferred_vehicle_id: 'Preferred Vehicle',
  signature_url: 'Saved E-Signature',
  bank_name: 'Bank Name',
  bank_branch: 'Bank Branch',
  account_holder_name: 'Account Holder Name',
  account_number: 'Account Number',
  bank_swift_or_notes: 'SWIFT Code / Bank Notes',

  owner_type: 'Owner Type',
  national_id: 'National ID / NIC',
  address: 'Address',
  bank_account_name: 'Bank Account Name',
  bank_account_number: 'Bank Account Number',
  settlement_rule: 'Settlement Rule',
  revenue_share_pct: 'Revenue Share (%)',
  flat_rate_per_day: 'Flat Rate / Day',
  payment_terms: 'Payment Terms',

  license_number: 'License Number',
  license_expiry: 'License Expiry Date',
  date_joined: 'Date Joined',
  police_clearance_expiry: 'Police Clearance Expiry',
  medical_expiry: 'Medical Expiry Date',
  emergency_contact_name: 'Emergency Contact Name',
  emergency_contact_phone: 'Emergency Contact Phone',
}

export const VEHICLE_LOCK_FIELDS = [
  'vehicle_name',
  'brand',
  'model',
  'manufacture_year',
  'category_id',
  'registration_number',
  'chassis_number',
  'engine_number',
  'transmission',
  'fuel_type',
  'seat_count',
  'colour',
  'current_mileage',
  'daily_rate',
  'weekly_rate',
  'monthly_rate',
  'refundable_deposit',
  'allowed_km_per_day',
  'extra_km_charge',
  'owner_daily_rate_self',
  'owner_monthly_rate_self',
  'owner_daily_rate_with_driver',
  'owner_monthly_rate_with_driver',
  'selling_daily_rate_with_driver',
  'selling_monthly_rate_with_driver',
  'driver_bata_per_day',
  'monthly_km_quota',
  'owner_excess_km_rate',
  'service_interval_km',
  'next_service_date',
  'insurance_expiry',
  'revenue_license_expiry',
  'emission_test_expiry',
  'gps_installed',
  'tracker_id',
  'status',
  'description',
  'notes',
  'ownership_type',
  'vehicle_owner_id',
]

export const CUSTOMER_LOCK_FIELDS = [
  'customer_type',
  'full_name',
  'company_name',
  'nic',
  'passport_number',
  'nationality',
  'date_of_birth',
  'gender',
  'mobile',
  'whatsapp',
  'email',
  'address_line_1',
  'address_line_2',
  'city',
  'country',
  'driving_license_number',
  'driving_license_expiry',
  'source',
  'preferred_vehicle_id',
  'signature_url',
  'bank_name',
  'bank_branch',
  'account_holder_name',
  'account_number',
  'bank_swift_or_notes',
  'notes',
  'status',
]

export const OWNER_LOCK_FIELDS = [
  'full_name',
  'company_name',
  'owner_type',
  'national_id',
  'mobile',
  'whatsapp',
  'email',
  'address',
  'bank_account_name',
  'account_holder_name',
  'bank_name',
  'bank_account_number',
  'account_number',
  'bank_branch',
  'bank_swift_or_notes',
  'settlement_rule',
  'revenue_share_pct',
  'flat_rate_per_day',
  'monthly_km_quota',
  'owner_excess_km_rate',
  'payment_terms',
  'signature_url',
  'notes',
]

export const DRIVER_LOCK_FIELDS = [
  'full_name',
  'nic',
  'date_of_birth',
  'mobile',
  'whatsapp',
  'email',
  'address',
  'emergency_contact_name',
  'emergency_contact_phone',
  'license_number',
  'license_expiry',
  'date_joined',
  'police_clearance_expiry',
  'medical_expiry',
  'status',
  'notes',
]

export function getLockFieldsForEntity(entityType: LockableEntityType): string[] {
  if (entityType === 'vehicle') return VEHICLE_LOCK_FIELDS
  if (entityType === 'customer') return CUSTOMER_LOCK_FIELDS
  if (entityType === 'vehicle_owner') return OWNER_LOCK_FIELDS
  return DRIVER_LOCK_FIELDS
}

export function isLockableFieldEmpty(val: unknown): boolean {
  if (val === undefined || val === null) return true
  if (typeof val === 'string') return val.trim().length === 0
  return false
}

export function normalizeLockableValue(val: unknown): unknown {
  if (val === undefined || val === null) return null
  if (typeof val === 'string') {
    const trimmed = val.trim()
    return trimmed.length === 0 ? null : trimmed
  }
  if (typeof val === 'boolean') return val
  if (typeof val === 'number') return Number.isFinite(val) ? val : null
  return val
}

export function areLockableValuesEqual(prevVal: unknown, nextVal: unknown): boolean {
  const np = normalizeLockableValue(prevVal)
  const nn = normalizeLockableValue(nextVal)
  if (np === nn) return true
  if (np === null || nn === null) return false

  if (typeof np === 'number' || typeof nn === 'number') {
    const numP = Number(np)
    const numN = Number(nn)
    if (Number.isFinite(numP) && Number.isFinite(numN)) {
      return numP === numN
    }
  }

  return JSON.stringify(np) === JSON.stringify(nn)
}

/**
 * Classifies pending form/API updates against an existing row:
 * - Previously empty (`null` or `""`) -> `emptyAdditions` (allowed without approval)
 * - Previously filled -> `proposedChanges` / `previousValues` (requires Reason + Owner Approval when locked)
 */
export function classifyEntityEditChanges(params: {
  existingRow: Record<string, unknown>
  nextValues: Record<string, unknown>
  trackKeys?: string[]
}): EditLockClassification {
  const { existingRow, nextValues, trackKeys } = params
  const keys = trackKeys || Object.keys(nextValues)

  const emptyAdditions: Record<string, unknown> = {}
  const addedEmptyFields: string[] = []
  const previousValues: Record<string, unknown> = {}
  const proposedChanges: Record<string, unknown> = {}
  const modifiedExistingFields: string[] = []

  for (const key of keys) {
    if (!(key in nextValues) || nextValues[key] === undefined) continue
    const prevRaw = existingRow[key]
    const nextRaw = nextValues[key]

    if (areLockableValuesEqual(prevRaw, nextRaw)) continue

    if (isLockableFieldEmpty(prevRaw)) {
      if (!isLockableFieldEmpty(nextRaw)) {
        emptyAdditions[key] = normalizeLockableValue(nextRaw)
        addedEmptyFields.push(key)
      }
      continue
    }

    previousValues[key] = normalizeLockableValue(prevRaw)
    proposedChanges[key] = normalizeLockableValue(nextRaw)
    modifiedExistingFields.push(key)
  }

  return {
    hasChanges: addedEmptyFields.length > 0 || modifiedExistingFields.length > 0,
    emptyAdditions,
    addedEmptyFields,
    previousValues,
    proposedChanges,
    modifiedExistingFields,
  }
}

export function formatLockableFieldLabel(fieldName: string): string {
  return (
    LOCKABLE_FIELD_LABELS[fieldName] ||
    fieldName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  )
}

export function formatLockableFieldValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '— (Empty)'
  if (typeof val === 'boolean') return val ? 'Yes' : 'No'
  if (typeof val === 'object') return JSON.stringify(val)
  return String(val)
}
