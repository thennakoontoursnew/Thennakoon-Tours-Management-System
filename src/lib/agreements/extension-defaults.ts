import { formatDateOrdinal } from '@/lib/utils/formatters'

export interface ExtensionDefaults {
  defaultRecipientName: string
  defaultVehicleRegNo: string
  defaultOriginalRef: string
  defaultCurrentEndDate?: string | null
  defaultRenewalAmount?: number | null
  defaultCurrency?: string
  defaultRecipientSignatureUrl?: string | null
}

function parsePositiveAmount(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null
  const cleaned = typeof val === 'string' ? val.replace(/,/g, '').trim() : val
  const num = Number(cleaned)
  return Number.isFinite(num) && num > 0 ? num : null
}

interface ExtensionPartyLike {
  full_name?: string | null
  company_name?: string | null
  signature_url?: string | null
}

interface ExtensionRateVehicle {
  monthly_rate?: number | string | null
  daily_rate?: number | string | null
  owner_monthly_rate?: number | string | null
  agreed_rate?: number | string | null
  vehicle_rate?: number | string | null
  registration_number?: string | null
  vehicle?: {
    monthly_rate?: number | string | null
    daily_rate?: number | string | null
    owner_monthly_rate?: number | string | null
    registration_number?: string | null
  } | null
}

interface ExtensionBookingSource {
  id?: string
  booking_number?: string | null
  monthly_rate?: number | string | null
  currency?: string | null
  customer?: ExtensionPartyLike | null
  vehicle?: ExtensionRateVehicle | null
  vehicles?: ExtensionRateVehicle[] | null
}

interface ExtensionAgreementSource {
  agreement_number?: string | null
  agreement_start_date?: string | null
  agreement_end_date?: string | null
  agreement_date?: string | null
  rental_start_at?: string | null
  rental_end_at?: string | null
  created_at?: string | null
  currency?: string | null
  fixed_monthly_amount?: number | string | null
  monthly_rate?: number | string | null
  daily_rate?: number | string | null
  customer_signature_path?: string | null
  owner?: ExtensionPartyLike | ExtensionPartyLike[] | null
  customer?: ExtensionPartyLike | null
  vehicles?: ExtensionRateVehicle[] | null
  vehicle?: ExtensionRateVehicle | null
  booking?: ExtensionBookingSource | null
  customer_snapshot?: {
    full_name?: string | null
    company_name?: string | null
  } | null
  lessee_snapshot?: {
    saved_signature_url?: string | null
  } | null
  rental_snapshot?: {
    currency?: string | null
    monthly_rental_rate?: number | string | null
    monthly_rate?: number | string | null
    daily_rental_rate?: number | string | null
  } | null
  vehicle_snapshot?: {
    registration_number?: string | null
    monthly_rate?: number | string | null
  } | null
  agreement_data?: {
    monthly_amount?: number | string | null
    owner?: {
      full_name?: string | null
    } | null
    vehicle?: {
      registration_number?: string | null
    } | null
    signatories?: {
      owner_signature_url?: string | null
    } | null
    financials?: {
      fixed_monthly_amount?: number | string | null
      monthly_rental?: number | string | null
      monthly_amount?: number | string | null
    } | null
  } | null
}

function resolveDefaultRenewalAmount({
  agreementType,
  agreement,
  booking,
  vehicle,
  vehicles,
}: {
  agreementType: 'user' | 'owner'
  agreement?: ExtensionAgreementSource | null
  booking?: ExtensionBookingSource | null
  vehicle?: ExtensionRateVehicle | null
  vehicles?: ExtensionRateVehicle[] | null
}): number | null {
  if (agreementType === 'owner') {
    const resolvedVehicles = Array.isArray(vehicles)
      ? vehicles
      : Array.isArray(agreement?.vehicles)
      ? agreement.vehicles
      : []
    const firstVeh = resolvedVehicles[0]
    const nestedVeh = Array.isArray(firstVeh?.vehicle) ? firstVeh.vehicle[0] : firstVeh?.vehicle
    return (
      parsePositiveAmount(agreement?.fixed_monthly_amount) ??
      parsePositiveAmount(agreement?.agreement_data?.financials?.monthly_rental) ??
      parsePositiveAmount(agreement?.agreement_data?.financials?.fixed_monthly_amount) ??
      parsePositiveAmount(agreement?.agreement_data?.financials?.monthly_amount) ??
      parsePositiveAmount(agreement?.agreement_data?.monthly_amount) ??
      parsePositiveAmount(firstVeh?.agreed_rate) ??
      parsePositiveAmount(nestedVeh?.owner_monthly_rate)
    )
  }

  const rentalSnap = agreement?.rental_snapshot || {}
  const vehSnap = agreement?.vehicle_snapshot || {}
  const resolvedVehicle = vehicle || agreement?.vehicle || booking?.vehicle || agreement?.booking?.vehicle
  const bookingVehRow = booking?.vehicles?.[0] || agreement?.booking?.vehicles?.[0]

  return (
    parsePositiveAmount(rentalSnap?.monthly_rental_rate) ??
    parsePositiveAmount(rentalSnap?.monthly_rate) ??
    parsePositiveAmount(agreement?.monthly_rate) ??
    parsePositiveAmount(booking?.monthly_rate) ??
    parsePositiveAmount(resolvedVehicle?.monthly_rate) ??
    parsePositiveAmount(vehSnap?.monthly_rate) ??
    parsePositiveAmount(bookingVehRow?.vehicle?.monthly_rate) ??
    parsePositiveAmount(rentalSnap?.daily_rental_rate) ??
    parsePositiveAmount(agreement?.daily_rate) ??
    parsePositiveAmount(bookingVehRow?.vehicle_rate) ??
    parsePositiveAmount(resolvedVehicle?.daily_rate) ??
    parsePositiveAmount(bookingVehRow?.vehicle?.daily_rate)
  )
}

export function buildExtensionModalDefaults({
  agreementType,
  agreement,
  booking,
  customer,
  vehicle,
  owner,
  vehicles,
}: {
  agreementType: 'user' | 'owner'
  agreement?: ExtensionAgreementSource | null
  booking?: ExtensionBookingSource | null
  customer?: ExtensionPartyLike | null
  vehicle?: ExtensionRateVehicle | null
  owner?: ExtensionPartyLike | null
  vehicles?: ExtensionRateVehicle[] | null
}): ExtensionDefaults {
  const safeAgreement: ExtensionAgreementSource =
    agreement && typeof agreement === 'object' ? agreement : {}
  const safeAgreementData =
    safeAgreement.agreement_data && typeof safeAgreement.agreement_data === 'object'
      ? safeAgreement.agreement_data
      : {}

  const defaultRenewalAmount = resolveDefaultRenewalAmount({
    agreementType,
    agreement: { ...safeAgreement, agreement_data: safeAgreementData },
    booking,
    vehicle,
    vehicles,
  })

  if (agreementType === 'owner') {
    const rawOwner = owner || safeAgreement.owner
    const resolvedOwner = Array.isArray(rawOwner) ? rawOwner[0] : rawOwner
    const rawVehicles = vehicles || safeAgreement.vehicles
    const resolvedVehicles = Array.isArray(rawVehicles) ? rawVehicles : []
    const regNos = resolvedVehicles
      .map((item) => {
        const innerV = Array.isArray(item?.vehicle) ? item.vehicle[0] : item?.vehicle
        return innerV?.registration_number || item?.registration_number
      })
      .filter(Boolean)
      .join(', ')

    const baseDate =
      safeAgreement.agreement_start_date || safeAgreement.agreement_date || safeAgreement.created_at
    const formattedDate = baseDate ? formatDateOrdinal(baseDate) : ''
    const dateSuffix = formattedDate ? ` dated ${formattedDate}` : ''

    return {
      defaultRecipientName:
        resolvedOwner?.full_name ||
        resolvedOwner?.company_name ||
        safeAgreementData?.owner?.full_name ||
        'Vehicle Owner',
      defaultVehicleRegNo: regNos || safeAgreementData?.vehicle?.registration_number || '',
      defaultOriginalRef: `${safeAgreement.agreement_number || 'Owner Agreement'}${dateSuffix}`,
      defaultCurrentEndDate: safeAgreement.agreement_end_date
        ? String(safeAgreement.agreement_end_date).slice(0, 10)
        : null,
      defaultRenewalAmount,
      defaultCurrency: safeAgreement.currency || 'LKR',
      defaultRecipientSignatureUrl:
        resolvedOwner?.signature_url ||
        safeAgreementData?.signatories?.owner_signature_url ||
        null,
    }
  }

  const resolvedCustomer =
    customer || safeAgreement.customer || booking?.customer || safeAgreement.booking?.customer
  const custSnap = safeAgreement.customer_snapshot || {}
  const resolvedVehicle =
    vehicle || safeAgreement.vehicle || booking?.vehicle || safeAgreement.booking?.vehicle
  const vehSnap = safeAgreement.vehicle_snapshot || {}
  const rentalSnap = safeAgreement.rental_snapshot || {}

  const recipientName =
    resolvedCustomer?.full_name ||
    resolvedCustomer?.company_name ||
    custSnap?.full_name ||
    custSnap?.company_name ||
    'Customer'

  const regNo = resolvedVehicle?.registration_number || vehSnap?.registration_number || ''

  const baseDate =
    safeAgreement.agreement_date || safeAgreement.rental_start_at || safeAgreement.created_at
  const formattedDate = baseDate ? formatDateOrdinal(baseDate) : ''
  const dateSuffix = formattedDate ? ` dated ${formattedDate}` : ''

  return {
    defaultRecipientName: recipientName,
    defaultVehicleRegNo: regNo,
    defaultOriginalRef: `${safeAgreement.agreement_number || 'User Agreement'}${dateSuffix}`,
    defaultCurrentEndDate: safeAgreement.rental_end_at
      ? String(safeAgreement.rental_end_at).slice(0, 10)
      : null,
    defaultRenewalAmount,
    defaultCurrency: rentalSnap?.currency || booking?.currency || safeAgreement.currency || 'LKR',
    defaultRecipientSignatureUrl:
      resolvedCustomer?.signature_url ||
      safeAgreement.customer_signature_path ||
      safeAgreement.lessee_snapshot?.saved_signature_url ||
      null,
  }
}
