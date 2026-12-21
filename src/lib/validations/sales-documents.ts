import { z } from 'zod'
import { sanitizePayload, formatZodIssueError } from './master-data'
import {
  emptyToNull,
  emptyToUndefined,
  optionalUuidField,
  preprocessEnumValue,
  preprocessOptionalNumber,
  requiredUuidField,
} from './zod-helpers'

export { sanitizePayload, formatZodIssueError }

const RATE_TYPE_ALIASES: Record<string, string> = {
  per_day: 'daily',
  day: 'daily',
  per_month: 'monthly',
  month: 'monthly',
  per_year: 'yearly',
  year: 'yearly',
  annual: 'yearly',
  per_hour: 'hourly',
  hour: 'hourly',
  fixed: 'package',
  hire: 'package',
  lump_sum: 'package',
}

// 1. Quotation Item Schema
export const quotationItemSchema = z.object({
  id: z.preprocess(emptyToNull, z.string().optional().nullable()),
  vehicle_id: optionalUuidField('Vehicle'),
  description: z.string().trim().min(1, 'Item description is required'),
  vehicle_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  vehicle_registration_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  vehicle_year_snapshot: z.preprocess(preprocessOptionalNumber, z.number().optional().nullable()),
  quantity: z.number().min(1, 'Quantity must be at least 1').default(1),
  number_of_days: z.number().min(0.01, 'Duration units must be greater than 0').default(1),
  rate_type: z.preprocess(
    (val) => preprocessEnumValue(val, RATE_TYPE_ALIASES),
    z.enum(['daily', 'monthly', 'yearly', 'hourly', 'package']).optional()
  ),
  unit_rate: z.number().min(0, 'Unit rate cannot be negative').default(0),
  allowed_km: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  extra_km_charge: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  deposit_amount: z.number().min(0).default(0),
  driver_charge: z.number().min(0).default(0),
  additional_charge: z.number().min(0).default(0),
  display_order: z.number().int().default(0),
})

// 2. Quotation Schema (aligned with public.quotations CHECK constraints)
export const quotationSchema = z.object({
  business_division: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'rent_a_car',
    z.enum(['rent_a_car', 'hiring']).default('rent_a_car')
  ),
  nature_of_quotation: z.preprocess(emptyToNull, z.string().optional().nullable()),
  delivery_date_label: z.preprocess(emptyToNull, z.string().optional().nullable()),
  payment_terms: z.preprocess(emptyToNull, z.string().optional().nullable()),
  due_date: z.preprocess(emptyToNull, z.string().optional().nullable()),
  customer_id: requiredUuidField('Customer'),
  quotation_date: z.string().trim().min(1, 'Quotation date is required'),
  valid_until: z.preprocess(emptyToNull, z.string().optional().nullable()),
  rental_start_date: z.string().trim().min(1, 'Rental start date is required'),
  rental_end_date: z.string().trim().min(1, 'Rental end date is required'),
  pickup_location: z.preprocess(emptyToNull, z.string().optional().nullable()),
  dropoff_location: z.preprocess(emptyToNull, z.string().optional().nullable()),
  destination: z.preprocess(emptyToNull, z.string().optional().nullable()),
  passenger_count: z.preprocess(preprocessOptionalNumber, z.number().int().positive().optional().nullable()),
  purpose: z.preprocess(emptyToNull, z.string().optional().nullable()),
  currency: z.string().trim().default('LKR'),
  exchange_rate: z.number().min(0).default(1.0),
  discount_type: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'none',
    z.enum(['none', 'percentage', 'fixed']).default('none')
  ),
  discount_value: z.number().min(0).default(0),
  tax_rate: z.number().min(0).max(100).default(0),
  refundable_deposit: z.number().min(0).default(0),
  additional_charges: z.number().min(0).default(0),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  special_notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  important_message: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_account_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_branch_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_account_number_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_swift_code_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  payment_instructions_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  prepared_by_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  prepared_by_designation_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  company_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  terms_and_conditions_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  terms_and_conditions: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'draft',
    z.enum(['draft', 'generated', 'sent', 'accepted', 'rejected', 'expired', 'cancelled']).default('draft')
  ),
  items: z.array(quotationItemSchema).min(1, 'At least one vehicle item is required'),
})

// 3. Booking Vehicle Schema
export const bookingVehicleSchema = z.object({
  id: z.preprocess(emptyToNull, z.string().optional().nullable()),
  vehicle_id: requiredUuidField('Vehicle'),
  driver_id: optionalUuidField('Driver'),
  rental_start_at: z.string().trim().min(1, 'Vehicle start time is required'),
  rental_end_at: z.string().trim().min(1, 'Vehicle end time is required'),
  vehicle_rate: z.number().min(0).default(0),
  driver_charge: z.number().min(0).default(0),
  deposit_amount: z.number().min(0).default(0),
  allowed_km: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  extra_km_charge: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  pickup_mileage: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  return_mileage: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional().nullable()),
  pickup_fuel_level: z.preprocess(preprocessOptionalNumber, z.number().min(0).max(100).optional().nullable()),
  return_fuel_level: z.preprocess(preprocessOptionalNumber, z.number().min(0).max(100).optional().nullable()),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
})

// 4. Booking Schema (aligned 1:1 with public.bookings check_booking_status)
export const bookingSchema = z.object({
  business_division: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum(['rent_a_car', 'hiring']).optional()
  ),
  quotation_id: optionalUuidField('Quotation'),
  customer_id: requiredUuidField('Customer'),
  booking_date: z.string().trim().min(1, 'Booking date is required'),
  rental_start_at: z.string().trim().min(1, 'Rental start date & time is required'),
  rental_end_at: z.string().trim().min(1, 'Rental end date & time is required'),
  pickup_location: z.preprocess(emptyToNull, z.string().optional().nullable()),
  dropoff_location: z.preprocess(emptyToNull, z.string().optional().nullable()),
  destination: z.preprocess(emptyToNull, z.string().optional().nullable()),
  passenger_count: z.preprocess(preprocessOptionalNumber, z.number().int().positive().optional().nullable()),
  special_requests: z.preprocess(emptyToNull, z.string().optional().nullable()),
  currency: z.string().trim().default('LKR'),
  exchange_rate: z.number().min(0).default(1.0),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'pending',
    z
      .enum([
        'pending',
        'confirmed',
        'ready',
        'in_progress',
        'on_trip',
        'returned',
        'completed',
        'closed',
        'cancelled',
        'no_show',
      ])
      .default('pending')
  ),
  discount_amount: z.number().min(0).default(0),
  tax_amount: z.number().min(0).default(0),
  refundable_deposit: z.number().min(0).default(0),
  advance_required: z.number().min(0).default(0),
  vehicles: z.array(bookingVehicleSchema).min(1, 'At least one vehicle must be assigned to the booking'),
})

// 5. Invoice Item Schema
export const invoiceItemSchema = z.object({
  id: z.preprocess(emptyToNull, z.string().optional().nullable()),
  description: z.string().trim().min(1, 'Line item description is required'),
  quantity: z.number().min(0.01).default(1),
  unit_price: z.number().min(0).default(0),
  vehicle_id: optionalUuidField('Vehicle'),
  display_order: z.number().int().default(0),
})

// 5b. Invoice Deduction Schema
export const invoiceDeductionSchema = z.object({
  id: z.preprocess(emptyToUndefined, z.string().optional()),
  description: z.string().trim().min(1, 'Deduction description is required'),
  amount: z.number().min(0, 'Deduction amount must be zero or positive').default(0),
  sort_order: z.number().int().default(0),
})

// 6. Invoice Schema (aligned with public.invoices check_invoice_status)
export const invoiceSchema = z.object({
  business_division: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum(['rent_a_car', 'hiring']).optional()
  ),
  invoice_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  booking_id: optionalUuidField('Booking'),
  quotation_id: optionalUuidField('Quotation'),
  customer_id: requiredUuidField('Customer'),
  invoice_date: z.string().trim().min(1, 'Invoice date is required'),
  due_date: z.preprocess(emptyToNull, z.string().optional().nullable()),
  payment_terms: z.preprocess(emptyToNull, z.string().optional().nullable()),
  nature_of_invoice: z.preprocess(emptyToNull, z.string().optional().nullable()),
  delivery_date: z.preprocess(emptyToNull, z.string().optional().nullable()),
  currency: z.string().trim().default('LKR'),
  exchange_rate: z.number().min(0).default(1.0),
  discount_amount: z.number().min(0).default(0),
  discount_description: z.preprocess(emptyToNull, z.string().optional().nullable()),
  total_deductions: z.number().min(0).default(0),
  deduction_description: z.preprocess(emptyToNull, z.string().optional().nullable()),
  additional_charges: z.number().min(0).default(0),
  additional_charge_description: z.preprocess(emptyToNull, z.string().optional().nullable()),
  tax_rate: z.number().min(0).max(100).default(0),
  refundable_deposit: z.number().min(0).default(0),
  deposit_deductions_total: z.preprocess(preprocessOptionalNumber, z.number().min(0).optional()),
  deposit_deductions_json: z.array(z.record(z.string(), z.unknown())).optional(),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  special_notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  terms_and_conditions: z.preprocess(emptyToNull, z.string().optional().nullable()),
  important_message: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'draft',
    z.enum(['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled']).default('draft')
  ),
  customer_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
  rental_vehicle_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
  prepared_by_name_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  prepared_by_designation_snapshot: z.preprocess(emptyToNull, z.string().optional().nullable()),
  items: z.array(invoiceItemSchema).min(1, 'At least one invoice line item is required'),
  deduction_items: z.array(invoiceDeductionSchema).optional().default([]),
})

// 7. Payment Schema (aligned 1:1 with public.payments CHECK constraints)
export const paymentForSchema = z.enum([
  'invoice',
  'booking_advance',
  'security_deposit',
  'agreement_extension',
  'extra_charges',
  'other',
])

export const paymentSchema = z.object({
  business_division: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum(['rent_a_car', 'hiring']).optional()
  ),
  invoice_id: optionalUuidField('Invoice'),
  booking_id: optionalUuidField('Booking'),
  agreement_id: optionalUuidField('Agreement'),
  extension_id: optionalUuidField('Extension Letter'),
  customer_id: optionalUuidField('Customer'),
  payment_for: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'invoice',
    paymentForSchema.default('invoice')
  ),
  allocation_label: z.preprocess(emptyToNull, z.string().optional().nullable()),
  payment_date: z.string().trim().min(1, 'Payment date is required'),
  amount: z.number().positive('Payment amount must be greater than 0'),
  currency: z.string().trim().default('LKR'),
  exchange_rate: z.number().positive('Exchange rate must be greater than 0').default(1.0),
  payment_method: z.preprocess(
    (val) => preprocessEnumValue(val),
    z.enum(['cash', 'bank_transfer', 'card', 'online', 'cheque', 'other'])
  ),
  reference_number: z.preprocess(emptyToNull, z.string().optional().nullable()),
  bank_name: z.preprocess(emptyToNull, z.string().optional().nullable()),
  notes: z.preprocess(emptyToNull, z.string().optional().nullable()),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'completed',
    z.enum(['pending', 'completed', 'failed', 'refunded', 'cancelled']).default('completed')
  ),
})

// 8. Rental Agreement Schema
export const rentalAgreementSchema = z.object({
  booking_id: requiredUuidField('Booking'),
  customer_id: requiredUuidField('Customer'),
  agreement_date: z.string().trim().min(1, 'Agreement date is required'),
  rental_start_at: z.string().trim().min(1, 'Rental start time is required'),
  rental_end_at: z.string().trim().min(1, 'Rental end time is required'),
  terms_snapshot: z.string().trim().min(10, 'Terms and conditions content is required'),
  status: z.preprocess(
    (val) => preprocessEnumValue(val) ?? 'draft',
    z.enum(['draft', 'generated', 'signed', 'completed', 'cancelled']).default('draft')
  ),
})
