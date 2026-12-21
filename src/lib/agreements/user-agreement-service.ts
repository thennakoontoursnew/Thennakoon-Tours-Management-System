import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { calculateRentalDuration } from '@/lib/utils/rental-duration'
import { buildFallbackNumberPreviews, previewNextDivisionNumber } from '@/lib/utils/document-numbering'
import { normalizeBusinessDivision, type BusinessDivision } from '@/lib/divisions/division-config'
import {
  DEFAULT_LESSOR_BRANCH_ADDRESS,
  formatPickupWindow,
  formatScheduleOrdinalDay,
} from './schedule-utils'
import {
  USER_AGREEMENT_VERSION,
  REQUIRED_USER_AGREEMENT_TOKENS,
} from './templates/user-agreement-v1'

export interface UserAgreementFormData {
  id?: string
  business_division?: BusinessDivision
  agreement_number: string
  booking_id: string
  customer_id: string
  vehicle_id?: string
  template_version: string

  // Section A: Agreement Info
  agreement_date: string
  rental_start_at: string
  rental_end_at: string
  rental_period_days: number
  rental_period_weeks?: number
  rental_period_months?: number

  // Section B: Lessee Info
  lessee: {
    full_name: string
    company_name?: string
    nic?: string
    passport_number?: string
    identifier_type: 'NIC' | 'Passport'
    identifier_no: string
    mobile: string
    fixed_line?: string
    email?: string
    address: string
    nationality?: string
    driving_license_number?: string
    driving_license_expiry?: string
    saved_signature_url?: string | null
    include_signature?: boolean
    lessee_1_signature_url?: string | null
    lessee_2_signature_url?: string | null
  }

  // Section C: Vehicle Info
  vehicle: {
    id?: string
    vehicle_name: string
    make_model: string
    registration_number: string
    color?: string
    fuel_type?: string
    category_name?: string
    pickup_odometer?: number
  }

  // Section D & E: Rental & Financial Information
  rental: {
    daily_rental_rate: number
    monthly_rental_rate?: number
    payment_due_date?: string
    security_deposit: number
    advance_paid: number
    balance_due: number
    monthly_km_quota: number
    allowed_km_per_day: number
    extra_km_rate: number
    delivery_fee?: number
    pickup_fee?: number
  }

  // Section F: Nominated Drivers
  nominated_drivers: Array<{
    name: string
    identifier_no?: string
    license_number: string
    address?: string
    mobile?: string
  }>

  // Section G: Pickup & Delivery Info
  pickup_delivery: {
    pickup_location: string
    pickup_time?: string
    dropoff_location: string
    delivery_fee_to?: string
    pickup_fee_from?: string
    pickup_within_business_hours?: boolean
  }

  // Section H: Special & Inventory Notes
  special_notes?: string
  inventory_remarks?: string
  signing_location?: string

  // Section I: Lessor Representative
  lessor_representative: {
    id?: string | null
    name: string
    position: string
    nic?: string
    address?: string
    signature_url?: string | null
    include_signature?: boolean
    signature_date: string
  }

  // Section J: Witnesses
  witnesses: {
    witness_1: { name: string; id_no?: string; address?: string; mobile?: string; signature_url?: string | null }
    witness_2: { name: string; id_no?: string; address?: string; mobile?: string; signature_url?: string | null }
  }

  // Section K: Configurable Agreement Variables
  variables: {
    minor_repair_limit: number
    insurance_excess: number
    minor_accident_threshold: number
    cleaning_fee: number
    full_interior_cleaning_fee: number
    additional_driver_fee: number
    security_deposit_hold_days: number
    notice_period_days: number
    allowed_km_per_day: number
    third_party_insurance_cover: number
    agreement_location: string
    company_hotline: string
    company_bank_details: string
  }
}

export async function getInitialUserAgreementFormData(
  supabase: any,
  bookingId: string
): Promise<UserAgreementFormData> {
  const todayStr = getColomboTodayString()

  // 1. Fetch Booking details
  const { data: booking, error: bErr } = await supabase
    .from('bookings')
    .select('*, customer:customers(*)')
    .eq('id', bookingId)
    .single()

  if (bErr || !booking) {
    throw new Error('Booking not found.')
  }

  const customer = booking.customer || {}

  // 2. Fetch Allocated Vehicle
  const { data: bVehicles } = await supabase
    .from('booking_vehicles')
    .select('*, vehicle:vehicles(*), driver:drivers(*)')
    .eq('booking_id', bookingId)

  const firstBV = bVehicles && bVehicles.length > 0 ? bVehicles[0] : null
  const vehicleObj = firstBV?.vehicle || {}

  // 3. Fetch Quotation if linked
  let quotation: any = null
  if (booking.quotation_id) {
    const { data: q } = await supabase
      .from('quotations')
      .select('*')
      .eq('id', booking.quotation_id)
      .maybeSingle()
    quotation = q
  }

  // 4. Fetch Company Settings & Logged-In Staff Officer
  const [{ data: companySettings }, authRes] = await Promise.all([
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
    supabase.auth.getUser(),
  ])

  let currentStaff: any = null
  const authUser = authRes?.data?.user || null
  const currentUserId = authUser?.id || null
  if (currentUserId) {
    const { data: prof } = await supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('id', currentUserId)
      .maybeSingle()
    currentStaff = prof
  }
  const authMeta = (authUser?.user_metadata || {}) as Record<string, any>

  const formattedRole = currentStaff?.role
    ? currentStaff.role.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())
    : 'Authorized Officer'

  const bookingDivision = normalizeBusinessDivision(
    (booking as { business_division?: string | null }).business_division
  )

  // 5. Non-consuming preview of the next agreement number (real sequence allocated atomically inside INSERT)
  const agreementNumber = await previewNextDivisionNumber(
    supabase,
    'rental_agreement',
    bookingDivision,
    bookingDivision === 'hiring'
      ? buildFallbackNumberPreviews().hiringAgreementNumber
      : buildFallbackNumberPreviews().agreementNumber
  )

  // Calculate rental period (24h = 1 day, 30d = 1 month)
  const duration =
    quotation?.rental_start_date && quotation?.rental_end_date
      ? calculateRentalDuration(quotation.rental_start_date, quotation.rental_end_date)
      : calculateRentalDuration(booking.rental_start_at, booking.rental_end_at)
  const totalDays = duration.totalDays

  const lesseeNic = customer.nic || ''
  const lesseePassport = customer.passport_number || ''
  const identifierType = lesseeNic ? 'NIC' : 'Passport'
  const identifierNo = lesseeNic || lesseePassport || 'N/A'

  const resolvedMonthlyKmQuota = Number(vehicleObj.monthly_km_quota ?? 3000)
  const resolvedAllowedKmPerDay = Number(
    firstBV?.allowed_km ?? vehicleObj.allowed_km_per_day ?? companySettings?.default_allowed_km_per_day ?? 100
  )
  const resolvedExtraKmRate = Number(
    firstBV?.extra_km_charge ?? vehicleObj.extra_km_charge ?? companySettings?.default_extra_km_rate ?? 75
  )

  return {
    business_division: bookingDivision,
    agreement_number: agreementNumber,
    booking_id: booking.id,
    customer_id: customer.id,
    vehicle_id: vehicleObj.id,
    template_version: USER_AGREEMENT_VERSION,

    agreement_date: todayStr,
    rental_start_at: booking.rental_start_at,
    rental_end_at: booking.rental_end_at,
    rental_period_days: totalDays,
    rental_period_weeks: Math.round((totalDays / 7) * 10) / 10,
    rental_period_months: duration.monthsExact,

    lessee: {
      full_name: customer.full_name || '',
      company_name: customer.company_name || '',
      nic: lesseeNic,
      passport_number: lesseePassport,
      identifier_type: identifierType,
      identifier_no: identifierNo,
      mobile: customer.mobile || '',
      fixed_line: customer.whatsapp && customer.whatsapp !== customer.mobile ? customer.whatsapp : '',
      email: customer.email || '',
      address: customer.address || customer.address_line_1 || 'Sri Lanka',
      nationality: customer.nationality || 'Sri Lankan',
      driving_license_number: customer.driving_license_number || '',
      driving_license_expiry: customer.driving_license_expiry || '',
      saved_signature_url: customer.signature_url || null,
      include_signature: false,
      lessee_1_signature_url: null,
      lessee_2_signature_url: null,
    },

    vehicle: {
      id: vehicleObj.id,
      vehicle_name: vehicleObj.vehicle_name || 'Vehicle Allocated',
      make_model: `${vehicleObj.brand || vehicleObj.make || ''} ${vehicleObj.model || ''}`.trim() || vehicleObj.vehicle_name || 'Toyota Axio',
      registration_number: vehicleObj.registration_number || 'TBD',
      color: vehicleObj.colour || vehicleObj.color || 'White',
      fuel_type: vehicleObj.fuel_type || 'Petrol',
      category_name: vehicleObj.vehicle_category || 'Sedan',
      pickup_odometer: vehicleObj.current_mileage || 0,
    },

    rental: {
      daily_rental_rate: Number(vehicleObj.daily_rate || firstBV?.vehicle_rate || 7500),
      monthly_rental_rate:
        vehicleObj.monthly_rate != null && Number(vehicleObj.monthly_rate) > 0
          ? Number(vehicleObj.monthly_rate)
          : Number(vehicleObj.daily_rate || firstBV?.vehicle_rate || 0) > 0
          ? Number(vehicleObj.daily_rate || firstBV?.vehicle_rate) * 30
          : undefined,
      payment_due_date: `${formatScheduleOrdinalDay(booking.rental_start_at || todayStr)} of every month`,
      security_deposit: Number(booking.refundable_deposit ?? firstBV?.deposit_amount ?? vehicleObj.refundable_deposit ?? 50000),
      advance_paid: Number(booking.advance_paid || 0),
      balance_due: Number(booking.balance_due || 0),
      monthly_km_quota: resolvedMonthlyKmQuota,
      allowed_km_per_day: resolvedAllowedKmPerDay,
      extra_km_rate: resolvedExtraKmRate,
      delivery_fee: Number(quotation?.additional_charges || 0),
      pickup_fee: 0,
    },

    nominated_drivers: [],

    pickup_delivery: {
      pickup_location: booking.pickup_location || 'Kohuwala, Sri Lanka',
      pickup_time: '09:00 AM',
      dropoff_location: booking.dropoff_location || 'Kohuwala, Sri Lanka',
      delivery_fee_to: booking.pickup_location || 'Kohuwala, Sri Lanka',
      pickup_fee_from: formatPickupWindow(0, false),
      pickup_within_business_hours: false,
    },

    special_notes: booking.special_requests || booking.notes || '',
    inventory_remarks: 'Refer delivery and return note',
    signing_location:
      companySettings?.address || DEFAULT_LESSOR_BRANCH_ADDRESS,

    lessor_representative: {
      id: currentStaff?.id || currentUserId || null,
      name: currentStaff?.full_name || authMeta?.full_name || 'Authorized Officer',
      position: currentStaff?.designation || authMeta?.designation || formattedRole,
      nic: currentStaff?.nic || authMeta?.nic || '',
      address:
        currentStaff?.address ||
        authMeta?.address ||
        companySettings?.address ||
        companySettings?.default_agreement_location ||
        DEFAULT_LESSOR_BRANCH_ADDRESS,
      signature_url: currentStaff?.signature_url || null,
      include_signature: true,
      signature_date: todayStr,
    },

    witnesses: {
      witness_1: { name: '', id_no: '', address: '', mobile: '', signature_url: null },
      witness_2: { name: '', id_no: '', address: '', mobile: '', signature_url: null },
    },

    // Audited monetary values from official source template
    variables: {
      minor_repair_limit: companySettings?.default_minor_repair_limit || 13500,
      insurance_excess: companySettings?.default_insurance_excess || 15000,
      minor_accident_threshold: companySettings?.default_minor_accident_threshold || 25000,
      cleaning_fee: companySettings?.default_cleaning_fee || 1500,
      full_interior_cleaning_fee: companySettings?.default_full_interior_cleaning_fee || 12000,
      additional_driver_fee: companySettings?.default_additional_driver_fee || 5000,
      security_deposit_hold_days: companySettings?.default_security_deposit_hold_days || 14,
      notice_period_days: companySettings?.default_notice_period_days || 30,
      allowed_km_per_day: resolvedAllowedKmPerDay,
      third_party_insurance_cover: 500000,
      agreement_location: companySettings?.default_agreement_location || 'Kohuwala, Sri Lanka',
      company_hotline: companySettings?.default_company_hotline || '+94 112 823 723 / +94 760 080 155',
      company_bank_details: companySettings?.default_agreement_bank_info || 'Nations Trust Bank - Nugegoda Branch, Account # 100530013140, Swift Code: NTBCLKLX, Thennakoon Tours (Pvt) Ltd',
    },
  }
}

export function validateUserAgreementData(data: UserAgreementFormData): {
  isValid: boolean
  missingTokens: string[]
} {
  const missingTokens: string[] = []

  if (!data.agreement_number) missingTokens.push('AGREEMENT_NUMBER')
  if (!data.agreement_date) missingTokens.push('AGREEMENT_DATE')
  if (!data.lessee?.full_name) missingTokens.push('LESSEE_FULL_NAME')
  if (!data.lessee?.identifier_no || data.lessee.identifier_no === 'N/A') missingTokens.push('LESSEE_IDENTIFIER_NO')
  if (!data.rental_start_at) missingTokens.push('RENTAL_START')
  if (!data.rental_end_at) missingTokens.push('RENTAL_END')
  if (!data.rental?.daily_rental_rate) missingTokens.push('DAILY_RENTAL')
  if (data.rental?.security_deposit === undefined || data.rental?.security_deposit === null) missingTokens.push('SECURITY_DEPOSIT')

  return {
    isValid: missingTokens.length === 0,
    missingTokens,
  }
}
