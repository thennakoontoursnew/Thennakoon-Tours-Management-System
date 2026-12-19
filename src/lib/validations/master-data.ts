import { z } from 'zod'
import {
  emptyToNull,
  formatZodIssueError,
  optionalEmailField,
  optionalUuidField,
  preprocessEnumValue,
  preprocessOptionalNumber,
  requiredUuidField,
} from './zod-helpers'

export { formatZodIssueError }

// Sanitizer helper: Converts empty string "" or whitespace to null for clean DB insertion
export function sanitizePayload<T extends Record<string, unknown>>(data: T): T {
  const sanitized: Record<string, unknown> = { ...data }
  for (const key in sanitized) {
    if (typeof sanitized[key] === 'string') {
      const trimmed = (sanitized[key] as string).trim()
      if (trimmed === '') {
        sanitized[key] = null
      } else {
        sanitized[key] = trimmed
      }
    }
  }
  return sanitized as T
}

export const CUSTOMER_TYPE_ALIASES: Record<string, string> = {
  corporate: 'company',
  corp: 'company',
  business: 'company',
  organization: 'company',
  org: 'company',
  person: 'individual',
  personal: 'individual',
}

export const OWNER_TYPE_ALIASES: Record<string, string> = {
  corporate: 'company',
  business: 'company',
  person: 'individual',
}

// 1. Customer Validation Schema (aligned 1:1 with public.customers CHECK constraints)
export const customerSchema = z.object({
  customer_type: z.preprocess(
    (val) => preprocessEnumValue(val, CUSTOMER_TYPE_ALIASES) ?? 'individual',
    z.enum(['individual', 'company'], {
      message: "Customer Type: expected 'individual' or 'company'",
    })
  ),
  full_name: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() : v),
    z.string().min(2, 'Full name must be at least 2 characters')
  ),
  company_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  nic: z.preprocess(emptyToNull, z.string().optional().nullable()),
  passport_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  nationality: z.preprocess(emptyToNull, z.string().optional().nullable()),
  date_of_birth: z.preprocess(emptyToNull, z.string().optional().nullable()),
  gender: z.preprocess(emptyToNull, z.string().optional().nullable()),
  mobile: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() : v),
    z.string().min(8, 'Mobile phone number is required')
  ),
  whatsapp: z.preprocess(emptyToNull, z.string().optional().nullable()),
  email: optionalEmailField('Email Address'),
  address_line_1: z.preprocess(emptyToNull, z.string().optional().nullable()),
  address_line_2: z.preprocess(emptyToNull, z.string().optional().nullable()),
  city: z.preprocess(emptyToNull, z.string().optional().nullable()),
  country: z.preprocess(emptyToNull, z.string().optional().nullable()),
  driving_license_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  driving_license_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  source: z.preprocess(
    (val) => {
      const cleaned = emptyToNull(val)
      if (typeof cleaned !== 'string') return cleaned
      const lower = cleaned.toLowerCase()
      if (lower === 'phone_call') return 'other'
      if (lower === 'ikman.lk' || lower === 'ikman') return 'ikman_lk'
      return lower
    },
    z
      .enum([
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
      .optional()
      .nullable()
  ),
  source_detail: z.preprocess(emptyToNull, z.string().optional().nullable()),
  preferred_vehicle_id: optionalUuidField('Preferred Vehicle'),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  signature_url: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_branch: z.preprocess(emptyToNull, z.string().optional().nullable()),
  account_holder_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  account_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_swift_or_notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'active',
    z.enum(['active', 'inactive', 'blacklisted']).default('active')
  ),
})

// 2. Customer Note Schema
export const customerNoteSchema = z.object({
  customer_id: requiredUuidField('Customer'),
  note: z.string().trim().min(2, 'Note content cannot be empty'),
})

// 3. Vehicle Category Schema
export const vehicleCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters'),
  slug: z.string().trim().min(2, 'Category slug is required'),
  description: z.preprocess(emptyToNull, z.string().optional().nullable()),
  display_order: z.number().int().default(0),
  is_active: z.boolean().default(true),
})

// 4. Vehicle Validation Schema (aligned 1:1 with public.vehicles CHECK constraints)
export const vehicleSchema = z.object({
  vehicle_name: z.string().trim().min(2, 'Vehicle name is required'),
  brand: z.string().trim().min(1, 'Brand is required'),
  model: z.string().trim().min(1, 'Model is required'),
  manufacture_year: z.preprocess(
    preprocessOptionalNumber,
    z.number().int().min(1950, 'Invalid manufacture year').max(2100).optional().nullable()
  ),
  category_id: requiredUuidField('Vehicle Category'),
  registration_number: z.string().trim().min(2, 'Registration number is required'),
  chassis_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  engine_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  transmission: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'automatic',
    z.enum(['automatic', 'manual', 'semi_automatic']).default('automatic')
  ),
  fuel_type: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'petrol',
    z.enum(['petrol', 'diesel', 'hybrid', 'electric', 'plug_in_hybrid']).default('petrol')
  ),
  seat_count: z.preprocess(
    preprocessOptionalNumber,
    z.number().int().positive('Seat count must be positive').optional().nullable()
  ),
  colour: z.preprocess(emptyToNull, z.string().optional().nullable()),
  current_mileage: z.number().min(0, 'Mileage cannot be negative').default(0),
  daily_rate: z.number().min(0, 'Daily rate cannot be negative'),
  weekly_rate: z.preprocess(
    preprocessOptionalNumber,
    z.number().min(0, 'Weekly rate cannot be negative').optional().nullable()
  ),
  monthly_rate: z.preprocess(
    preprocessOptionalNumber,
    z.number().min(0, 'Monthly rate cannot be negative').optional().nullable()
  ),
  refundable_deposit: z.number().min(0, 'Refundable deposit cannot be negative').default(0),
  allowed_km_per_day: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  extra_km_charge: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  fuel_capacity_litres: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  service_due_mileage: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  next_service_date: z.preprocess(emptyToNull, z.string().optional().nullable()),
  insurance_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  revenue_license_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  emission_test_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  gps_installed: z.boolean().default(false),
  tracker_id: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'available',
    z
      .enum([
        'pending_inspection',
        'inspection_failed',
        'pending_management_approval',
        'available',
        'available_on_call',
        'standby_pool',
        'reserved',
        'rented',
        'on_trip',
        'maintenance',
        'out_of_service',
        'rejected',
        'archived',
        'inactive',
      ])
      .default('available')
  ),
  description: z.preprocess(emptyToNull, z.string().optional().nullable()),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  ownership_type: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'company',
    z.enum(['company', 'owner_leased', 'external_owner', 'leased', 'financed']).default('company').optional()
  ),
  vehicle_owner_id: optionalUuidField('Vehicle Owner'),
  owner_daily_rate_self: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  owner_monthly_rate_self: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  owner_daily_rate_with_driver: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  owner_monthly_rate_with_driver: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  selling_daily_rate_with_driver: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  selling_monthly_rate_with_driver: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  driver_bata_per_day: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  monthly_km_quota: z.preprocess(preprocessOptionalNumber, z.number().int().min(0).default(3000).optional().nullable()),
  owner_excess_km_rate: z.preprocess(preprocessOptionalNumber, z.number().min(0).default(0).optional().nullable()),
  service_interval_km: z.preprocess(preprocessOptionalNumber, z.number().int().min(0).default(5000).optional().nullable()),
  owner_revenue_share_pct: z.preprocess(preprocessOptionalNumber, z.number().min(0).max(100).optional().nullable()),
})

const OWNER_PAYMENT_TERM_VALUES = [
  'Monthly',
  'Per Trip',
  'Weekly',
  'Quarterly',
  'monthly',
  'per_booking',
  'per_trip',
  'weekly',
  'quarterly',
] as const

// 4b. Inline Vehicle Owner Validation Schema (aligned 1:1 with public.vehicle_owners CHECK constraints)
export const inlineOwnerSchema = z.object({
  full_name: z.string().trim().min(2, 'Owner full name is required'),
  owner_type: z.preprocess(
    (val) => preprocessEnumValue(val, OWNER_TYPE_ALIASES) ?? 'individual',
    z.enum(['individual', 'company', 'partnership']).default('individual')
  ),
  company_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  national_id: z.preprocess(emptyToNull, z.string().optional().nullable()),
  mobile: z.preprocess(emptyToNull, z.string().optional().nullable()),
  whatsapp: z.preprocess(emptyToNull, z.string().optional().nullable()),
  email: optionalEmailField('Owner Email Address'),
  address: z.preprocess(emptyToNull, z.string().optional().nullable()),
  revenue_share_pct: z.preprocess(
    preprocessOptionalNumber,
    z.number().min(0).max(100).default(0).optional().nullable()
  ),
  flat_rate_per_day: z.preprocess(
    preprocessOptionalNumber,
    z.number().min(0).optional().nullable()
  ),
  payment_terms: z.preprocess(
    (val) => preprocessEnumValue(val, undefined, OWNER_PAYMENT_TERM_VALUES) ?? 'Monthly',
    z.enum(OWNER_PAYMENT_TERM_VALUES).default('Monthly')
  ),
  monthly_km_quota: z.preprocess(
    preprocessOptionalNumber,
    z.number().int().min(0).default(3000).optional().nullable()
  ),
  owner_excess_km_rate: z.preprocess(
    preprocessOptionalNumber,
    z.number().min(0).default(0).optional().nullable()
  ),
  bank_account_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  account_holder_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_account_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  account_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_branch: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_swift_or_notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  signature_url: z.preprocess(emptyToNull, z.string().optional().nullable()),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
})

// 4c. Standalone Vehicle Owner Validation Schema (for /api/owners)
export const vehicleOwnerSchema = inlineOwnerSchema.extend({
  settlement_rule: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'percentage',
    z.enum(['fixed_daily', 'percentage', 'fixed_monthly', 'per_booking', 'manual']).default('percentage')
  ),
})

// 5. Driver Validation Schema (aligned 1:1 with public.drivers CHECK constraints)
export const driverSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  nic: z.string().trim().min(5, 'NIC number is required'),
  date_of_birth: z.preprocess(emptyToNull, z.string().optional().nullable()),
  mobile: z.string().trim().min(8, 'Mobile number is required'),
  whatsapp: z.preprocess(emptyToNull, z.string().optional().nullable()),
  email: optionalEmailField('Driver Email Address'),
  address: z.preprocess(emptyToNull, z.string().optional().nullable()),
  emergency_contact_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  emergency_contact_phone: z.preprocess(emptyToNull, z.string().optional().nullable()),
  license_number: z.string().trim().min(2, 'License number is required'),
  license_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  date_joined: z.preprocess(emptyToNull, z.string().optional().nullable()),
  police_clearance_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  medical_expiry: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'available',
    z
      .enum(['available', 'assigned', 'on_trip', 'on_leave', 'unavailable', 'inactive'])
      .default('available')
  ),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
})
