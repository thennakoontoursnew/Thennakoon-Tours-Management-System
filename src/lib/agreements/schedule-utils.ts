export interface ScheduleTableRow {
  label: string
  value: string
  secondaryLabel?: string
  secondaryValue?: string
  isPickupRow?: boolean
  pickupChecked?: boolean
}

export interface PermittedDriver {
  name: string
  license_number: string
  identifier_no?: string
  address?: string
  mobile?: string
}

type UnknownRecord = Record<string, unknown>

function asRecord(val: unknown): UnknownRecord {
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return asRecord(JSON.parse(trimmed))
      } catch {
        return {}
      }
    }
    return {}
  }
  if (Array.isArray(val)) {
    return val.length > 0 ? asRecord(val[0]) : {}
  }
  if (val && typeof val === 'object') {
    return val as UnknownRecord
  }
  return {}
}

function firstString(...values: unknown[]): string {
  for (const val of values) {
    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (trimmed.length > 0) return trimmed
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val)
    }
  }
  return ''
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const val of values) {
    if (typeof val === 'number' && Number.isFinite(val)) return val
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val.replace(/,/g, '').replace(/[^0-9.-]/g, ''))
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

function firstBoolean(...values: unknown[]): boolean | undefined {
  for (const val of values) {
    if (typeof val === 'boolean') return val
  }
  return undefined
}

export function isScheduleSectionTitle(title?: string | null, isScheduleFlag?: boolean): boolean {
  if (isScheduleFlag) return true
  if (!title) return false
  return /\b(?:schedule|shedule)\b/i.test(title)
}

export function formatLkrAmount(
  value: unknown,
  options?: { allowZero?: boolean; suffix?: string }
): string {
  const num = firstNumber(value)
  if (num === undefined) return '—'
  if (num === 0 && !options?.allowZero) return '—'
  const formatted = `LKR ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
  return options?.suffix ? `${formatted}${options.suffix}` : formatted
}

function formatOrdinalNumber(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

export function formatScheduleOrdinalDay(dateStr?: string | null): string {
  if (!dateStr) return '1st'
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(dateStr.trim())
  if (isoMatch) {
    const day = Number(isoMatch[3])
    if (day >= 1 && day <= 31) return formatOrdinalNumber(day)
  }
  const parsed = new Date(dateStr)
  if (!Number.isNaN(parsed.getTime())) {
    return formatOrdinalNumber(parsed.getDate())
  }
  return '1st'
}

function formatScheduleDate(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const trimmed = dateStr.trim()
  if (!trimmed) return '—'
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed)
  const parsed = isoMatch
    ? new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]))
    : new Date(trimmed)

  if (Number.isNaN(parsed.getTime())) return trimmed
  const day = formatOrdinalNumber(parsed.getDate())
  const month = parsed.toLocaleDateString('en-US', { month: 'long' })
  const year = parsed.getFullYear()
  return `${day} ${month} ${year}`
}

function formatOdometer(raw: unknown): string {
  if (typeof raw === 'string') {
    const stripped = raw.replace(/\s*(?:KM|km)+\b/gi, '').trim()
    const parsed = firstNumber(stripped)
    if (parsed !== undefined) {
      return `${parsed.toLocaleString('en-US')} KM`
    }
    return stripped ? `${stripped} KM` : '—'
  }
  const num = firstNumber(raw)
  if (num === undefined) return '—'
  return `${num.toLocaleString('en-US')} KM`
}

export function formatPickupWindow(
  pickupFee?: number | string | null,
  withinBusinessHours?: boolean | null
): string {
  const feeNum = firstNumber(pickupFee) ?? 0
  const checked = feeNum > 0 && withinBusinessHours !== false
  return `${checked ? '☑' : '☐'} From (8.am to 6.P.M)`
}

export const DEFAULT_LESSOR_BRANCH_ADDRESS =
  '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka'

export const DEFAULT_WITNESS_DOTTED_LINE = '………………………………'

export interface WitnessExecutionInfo {
  name: string
  idNo: string
  address: string
  mobile: string
  signatureUrl: string | null
}

export interface UserAgreementExecutionBlock {
  lessorOfficerId: string | null
  lessorOfficerNic: string
  lessorOfficerDesignation: string
  lessorOfficerName: string
  lessorOfficerAddress: string
  lessorSignatureUrl: string | null
  includeLessorSignature: boolean
  lessee1SignatureUrl: string | null
  lessee2SignatureUrl: string | null
  signingLocation: string
  witness1: WitnessExecutionInfo
  witness2: WitnessExecutionInfo
}

export const DEFAULT_OWNER_REGISTERED_OFFICE =
  'No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala.'

export type CompanySignatureMode = 'auto' | 'manual' | 'custom'

export interface OwnerAgreementExecutionBlock {
  companyRepId: string | null
  companyRepNic: string
  companyRepDesignation: string
  companyRepName: string
  companyRepAddress: string
  signatureMode: CompanySignatureMode
  companyRepSignatureUrl: string | null
  ownerName: string
  ownerNic: string
  ownerSignatureUrl: string | null
  agreementDateText: string
  signingLocation: string
  witness1: WitnessExecutionInfo
  witness2: WitnessExecutionInfo
}

/**
 * Resolves the Formal Execution & Signatories block data for a User Agreement
 * with deterministic precedence:
 * Dedicated columns -> lessor_representative/lessee/witnesses snapshots -> prepared_by profile -> company_settings branch address.
 */
export function resolveUserAgreementExecutionBlock(
  agreement?: unknown,
  companySettings?: unknown
): UserAgreementExecutionBlock {
  const ag = asRecord(agreement)
  const rep = asRecord(ag.lessor_representative_snapshot)
  const agLessee = asRecord(ag.lessee_snapshot)
  const prof = asRecord(ag.prepared_by_profile)
  const cs = asRecord(companySettings)
  const agWitnesses = asRecord(ag.witnesses_snapshot)
  const w1Snap = asRecord(agWitnesses.witness_1)
  const w2Snap = asRecord(agWitnesses.witness_2)
  const agVars = asRecord(ag.agreement_variables_snapshot)
  const varsW1 = asRecord(agVars.witness_1)
  const varsW2 = asRecord(agVars.witness_2)

  const lessorOfficerId =
    firstString(ag.lessor_officer_id, rep.id, ag.prepared_by) || null
  const lessorOfficerNic = firstString(
    ag.lessor_officer_nic,
    rep.nic,
    prof.nic
  )
  const lessorOfficerDesignation =
    firstString(
      ag.lessor_officer_designation,
      rep.position,
      rep.designation,
      prof.designation
    ) || 'Authorized Officer'
  const lessorOfficerName =
    firstString(ag.lessor_officer_name, rep.name, prof.full_name) ||
    'Authorized Officer'
  const lessorOfficerAddress =
    firstString(
      ag.lessor_officer_address,
      rep.address,
      prof.address,
      cs.address,
      cs.default_agreement_location,
      DEFAULT_LESSOR_BRANCH_ADDRESS
    ) || DEFAULT_LESSOR_BRANCH_ADDRESS
  const lessorSignatureUrl =
    firstString(
      ag.lessor_signature_url,
      ag.company_signature_path,
      rep.signature_url,
      prof.signature_url
    ) || null

  let includeLessorSignature = true
  if (typeof ag.include_lessor_signature === 'boolean') {
    includeLessorSignature = ag.include_lessor_signature
  } else if (typeof rep.include_signature === 'boolean') {
    includeLessorSignature = rep.include_signature
  }

  const lessee1SignatureUrl =
    firstString(
      ag.lessee_1_signature_url,
      ag.customer_signature_path,
      agLessee.include_signature ? agLessee.saved_signature_url : ''
    ) || null
  const lessee2SignatureUrl =
    firstString(ag.lessee_2_signature_url, agLessee.lessee_2_signature_url) ||
    null

  const witness1: WitnessExecutionInfo = {
    name: firstString(ag.witness_1_name, w1Snap.name, varsW1.name),
    idNo: firstString(
      ag.witness_1_id,
      w1Snap.id_no,
      w1Snap.identifier_no,
      w1Snap.nic,
      varsW1.id_no,
      varsW1.nic
    ),
    address: firstString(ag.witness_1_address, w1Snap.address, varsW1.address),
    mobile: firstString(ag.witness_1_mobile, w1Snap.mobile, varsW1.mobile),
    signatureUrl: firstString(ag.witness_1_signature_url, w1Snap.signature_url) || null,
  }

  const witness2: WitnessExecutionInfo = {
    name: firstString(ag.witness_2_name, w2Snap.name, varsW2.name),
    idNo: firstString(
      ag.witness_2_id,
      w2Snap.id_no,
      w2Snap.identifier_no,
      w2Snap.nic,
      varsW2.id_no,
      varsW2.nic
    ),
    address: firstString(ag.witness_2_address, w2Snap.address, varsW2.address),
    mobile: firstString(ag.witness_2_mobile, w2Snap.mobile, varsW2.mobile),
    signatureUrl: firstString(ag.witness_2_signature_url, w2Snap.signature_url) || null,
  }

  const signingLocation =
    firstString(
      ag.signing_location,
      agVars.signing_location,
      rep.signing_location,
      cs.address,
      DEFAULT_LESSOR_BRANCH_ADDRESS
    ) || DEFAULT_LESSOR_BRANCH_ADDRESS

  return {
    lessorOfficerId,
    lessorOfficerNic,
    lessorOfficerDesignation,
    lessorOfficerName,
    lessorOfficerAddress,
    lessorSignatureUrl,
    includeLessorSignature,
    lessee1SignatureUrl,
    lessee2SignatureUrl,
    signingLocation,
    witness1,
    witness2,
  }
}

/**
 * Resolves the Formal Execution & Signatories block data for a Vehicle Owner Agreement,
 * preserving the selected Company Signature Mode (`auto` | `manual` | `custom`),
 * Company Representative details, single Vehicle Owner block, Witnesses, and Attestation line.
 */
export function resolveOwnerAgreementExecutionBlock(
  agreement?: unknown,
  companySettings?: unknown
): OwnerAgreementExecutionBlock {
  const ag = asRecord(agreement)
  const agData = asRecord(ag.agreement_data)
  const sig = asRecord(agData.signatories)
  const dataOwner = asRecord(agData.owner)
  const relOwner = asRecord(ag.owner)
  const lesseeSnap = asRecord(ag.lessee_snapshot)
  const rep = asRecord(ag.lessor_representative_snapshot)
  const prof = asRecord(ag.prepared_by_profile)
  const cs = asRecord(companySettings)
  const agVars = asRecord(ag.agreement_variables_snapshot)

  const w1Obj = asRecord(sig.witness_1)
  const w2Obj = asRecord(sig.witness_2)

  const companyRepId =
    firstString(sig.company_rep_id, ag.company_signed_by, rep.id, ag.prepared_by) || null
  const companyRepNic = firstString(
    sig.company_rep_nic,
    ag.company_rep_nic,
    rep.nic,
    prof.nic
  )
  const companyRepDesignation =
    firstString(
      sig.company_rep_designation,
      ag.company_rep_designation,
      rep.position,
      rep.designation,
      prof.designation
    ) || 'Authorized Officer'
  const companyRepName =
    firstString(
      sig.company_rep_name,
      ag.company_rep_name,
      rep.name,
      prof.full_name,
      cs.prepared_by_name
    ) || 'Authorized Officer'
  const companyRepAddress =
    firstString(
      sig.company_rep_address,
      ag.company_rep_address,
      rep.address,
      prof.address,
      cs.address,
      DEFAULT_OWNER_REGISTERED_OFFICE
    ) || DEFAULT_OWNER_REGISTERED_OFFICE

  const rawSavedSig = firstString(
    sig.saved_signature_url,
    sig.company_rep_signature_url,
    ag.company_signature_path,
    rep.signature_url,
    prof.signature_url
  )
  const rawCustomSig = firstString(sig.custom_signature_url, sig.company_rep_signature_url)

  const rawMode = firstString(sig.signature_mode).toLowerCase()
  let signatureMode: CompanySignatureMode
  if (rawMode === 'auto' || rawMode === 'manual' || rawMode === 'custom') {
    signatureMode = rawMode
  } else if (sig.include_company_signature === false || rep.include_signature === false) {
    signatureMode = 'manual'
  } else if (rawSavedSig) {
    signatureMode = 'auto'
  } else {
    signatureMode = 'manual'
  }

  const companyRepSignatureUrl =
    signatureMode === 'manual'
      ? null
      : signatureMode === 'custom'
      ? rawCustomSig || rawSavedSig || null
      : firstString(sig.company_rep_signature_url, rawSavedSig) || null

  const ownerName =
    firstString(
      dataOwner.full_name,
      relOwner.full_name,
      lesseeSnap.full_name,
      lesseeSnap.company_name
    ) || 'Vehicle Owner'
  const ownerNic = firstString(
    dataOwner.national_id,
    relOwner.national_id,
    lesseeSnap.identifier_no,
    lesseeSnap.nic
  )
  const includeOwnerSig = firstBoolean(sig.include_owner_signature, lesseeSnap.include_signature)
  const ownerSignatureUrl =
    includeOwnerSig === false
      ? null
      : firstString(
          sig.owner_signature_url,
          ag.owner_signature_path,
          ag.customer_signature_path,
          relOwner.signature_url,
          lesseeSnap.saved_signature_url
        ) || null

  const witness1: WitnessExecutionInfo = {
    name: firstString(w1Obj.name, sig.company_witness_name, sig.witness_1_name),
    idNo: firstString(w1Obj.id_no, w1Obj.nic, sig.company_witness_nic, sig.witness_1_id),
    address: firstString(w1Obj.address, sig.company_witness_address, sig.witness_1_address),
    mobile: firstString(
      w1Obj.mobile,
      w1Obj.phone,
      sig.company_witness_contact,
      sig.company_witness_mobile,
      sig.witness_1_mobile
    ),
    signatureUrl: firstString(w1Obj.signature_url, sig.witness_1_signature_url) || null,
  }

  const witness2: WitnessExecutionInfo = {
    name: firstString(w2Obj.name, sig.owner_witness_name, sig.witness_2_name),
    idNo: firstString(w2Obj.id_no, w2Obj.nic, sig.owner_witness_nic, sig.witness_2_id),
    address: firstString(w2Obj.address, sig.owner_witness_address, sig.witness_2_address),
    mobile: firstString(
      w2Obj.mobile,
      w2Obj.phone,
      sig.owner_witness_contact,
      sig.owner_witness_mobile,
      sig.witness_2_mobile
    ),
    signatureUrl: firstString(w2Obj.signature_url, sig.witness_2_signature_url) || null,
  }

  const rawDate = firstString(
    agData.execution_date,
    ag.agreement_date,
    ag.activated_at,
    ag.agreement_start_date,
    ag.created_at
  )
  const formattedOrdinal = rawDate ? formatScheduleDate(rawDate) : ''
  const agreementDateText =
    firstString(agData.execution_date_formatted) ||
    (formattedOrdinal && formattedOrdinal !== '—' ? formattedOrdinal : '') ||
    formatScheduleDate(new Date().toISOString().slice(0, 10))

  const signingLocation =
    firstString(
      sig.signing_location,
      agData.signing_location,
      ag.signing_location,
      agVars.signing_location,
      cs.address,
      DEFAULT_OWNER_REGISTERED_OFFICE
    ) || DEFAULT_OWNER_REGISTERED_OFFICE

  return {
    companyRepId,
    companyRepNic,
    companyRepDesignation,
    companyRepName,
    companyRepAddress,
    signatureMode,
    companyRepSignatureUrl,
    ownerName,
    ownerNic,
    ownerSignatureUrl,
    agreementDateText,
    signingLocation,
    witness1,
    witness2,
  }
}

export interface BuildScheduleVariablesParams {
  formData?: unknown
  agreement?: unknown
  customer?: unknown
  vehicle?: unknown
  booking?: unknown
  companySettings?: unknown
}

/**
 * Builds the complete flat merge-tag dictionary for User Agreement Schedule fields
 * from either wizard formData or persisted DB records (agreement/customer/vehicle/booking).
 */
export function buildUserScheduleTemplateVariables({
  formData,
  agreement,
  customer,
  vehicle,
  booking,
  companySettings,
}: BuildScheduleVariablesParams): Record<string, string> {
  const fd = asRecord(formData)
  const fdLessee = asRecord(fd.lessee)
  const fdVehicle = asRecord(fd.vehicle)
  const fdRental = asRecord(fd.rental)
  const fdPickup = asRecord(fd.pickup_delivery)
  const fdRep = asRecord(fd.lessor_representative)
  const fdWitnesses = asRecord(fd.witnesses)
  const fdW1 = asRecord(fdWitnesses.witness_1)
  const fdW2 = asRecord(fdWitnesses.witness_2)

  const ag = asRecord(agreement)
  const agLessee = asRecord(ag.lessee_snapshot)
  const agVehicle = asRecord(ag.vehicle_snapshot)
  const agRental = asRecord(ag.rental_snapshot)
  const agPickup = asRecord(ag.pickup_delivery_snapshot)
  const agRep = asRecord(ag.lessor_representative_snapshot)
  const agWitnesses = asRecord(ag.witnesses_snapshot)
  const agW1 = asRecord(agWitnesses.witness_1)
  const agW2 = asRecord(agWitnesses.witness_2)
  const cs = asRecord(companySettings)
  const cust = asRecord(customer ?? ag.customer)
  const veh = asRecord(vehicle ?? ag.vehicle)
  const bkg = asRecord(booking ?? ag.booking)

  const startDateRaw = firstString(
    fd.rental_start_at,
    fd.start_date,
    ag.rental_start_at,
    ag.start_date,
    bkg.rental_start_at,
    bkg.start_date
  )
  const endDateRaw = firstString(
    fd.rental_end_at,
    fd.end_date,
    ag.rental_end_at,
    ag.end_date,
    bkg.rental_end_at,
    bkg.end_date
  )
  const agreementDateRaw = firstString(fd.agreement_date, ag.agreement_date, startDateRaw)

  let totalDays = firstNumber(
    fd.rental_period_days,
    fd.total_days,
    ag.rental_period_days,
    ag.total_days,
    ag.duration_days,
    bkg.total_days
  )
  if ((totalDays === undefined || totalDays <= 0) && startDateRaw && endDateRaw) {
    const diffMs = new Date(endDateRaw).getTime() - new Date(startDateRaw).getTime()
    if (Number.isFinite(diffMs)) {
      totalDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
    }
  }

  const startFormatted = formatScheduleDate(startDateRaw)
  const endFormatted = formatScheduleDate(endDateRaw)
  const periodLabel =
    totalDays && totalDays > 0
      ? startDateRaw && endDateRaw
        ? `${totalDays} ${totalDays === 1 ? 'Day' : 'Days'} (${startFormatted} to ${endFormatted})`
        : `${totalDays} ${totalDays === 1 ? 'Day' : 'Days'}`
      : startDateRaw && endDateRaw
      ? `${startFormatted} to ${endFormatted}`
      : '—'

  const make = firstString(fdVehicle.make, agVehicle.make, ag.vehicle_make, veh.make, veh.brand)
  const model = firstString(fdVehicle.model, agVehicle.model, ag.vehicle_model, veh.model)
  const year = firstString(fdVehicle.year, agVehicle.year, ag.vehicle_year, veh.year)
  const combinedMakeModel = [make, model, year ? `(${year})` : '']
    .filter(Boolean)
    .join(' ')
    .trim()
  const makeModel =
    firstString(
      fdVehicle.make_model,
      agVehicle.make_model,
      ag.vehicle_make_model,
      combinedMakeModel,
      fdVehicle.vehicle_name,
      agVehicle.vehicle_name,
      veh.name
    ) || '—'

  const regNo =
    firstString(
      fdVehicle.registration_number,
      agVehicle.registration_number,
      ag.vehicle_reg_no,
      veh.registration_number
    ) || '—'
  const color =
    firstString(
      fdVehicle.color,
      agVehicle.color,
      agVehicle.colour,
      ag.vehicle_color,
      veh.colour,
      veh.color
    ) || '—'
  const fuelType =
    firstString(
      fdVehicle.fuel_type,
      agVehicle.fuel_type,
      ag.vehicle_fuel_type,
      veh.fuel_type
    ) || '—'

  const odometerValue = firstNumber(
    fdVehicle.pickup_odometer,
    agVehicle.pickup_odometer,
    agVehicle.odometer_reading,
    ag.odometer_reading,
    ag.pickup_odometer,
    veh.current_mileage
  )
  const odometerStr = formatOdometer(odometerValue)

  const dailyRateNum = firstNumber(
    fdRental.daily_rental_rate,
    agRental.daily_rental_rate,
    agRental.daily_rate,
    ag.daily_rate,
    veh.daily_rate,
    bkg.daily_rate
  )
  const monthlyRateNum = firstNumber(
    fdRental.monthly_rental_rate,
    agRental.monthly_rental_rate,
    agRental.monthly_rate,
    ag.monthly_rate,
    veh.monthly_rate,
    dailyRateNum !== undefined ? dailyRateNum * 30 : undefined
  )
  const securityDepositNum = firstNumber(
    fdRental.security_deposit,
    agRental.security_deposit,
    agRental.refundable_deposit,
    ag.security_deposit,
    bkg.refundable_deposit,
    veh.refundable_deposit
  )
  const advancePaidNum = firstNumber(
    fdRental.advance_paid,
    agRental.advance_paid,
    agRental.advance_amount,
    ag.advance_amount,
    ag.advance_paid,
    bkg.advance_paid
  )
  const deliveryFeeNum = firstNumber(
    fdRental.delivery_fee,
    agRental.delivery_fee,
    ag.delivery_fee,
    bkg.delivery_fee,
    0
  )
  const pickupFeeNum = firstNumber(
    fdRental.pickup_fee,
    agRental.pickup_fee,
    ag.pickup_fee,
    bkg.pickup_fee,
    0
  )
  const extraKmNum = firstNumber(
    fdRental.extra_km_rate,
    agRental.extra_km_rate,
    agVehicle.extra_km_charge,
    ag.extra_km_charge,
    ag.excess_km_rate,
    veh.extra_km_charge
  )
  const monthlyKmQuotaNum = firstNumber(
    fdRental.monthly_km_quota,
    agRental.monthly_km_quota,
    agVehicle.monthly_km_quota,
    ag.monthly_km_quota,
    veh.monthly_km_quota,
    3000
  )
  const allowedKmPerDayNum = firstNumber(
    fdRental.allowed_km_per_day,
    agRental.allowed_km_per_day,
    agVehicle.allowed_km_per_day,
    ag.allowed_km_per_day,
    veh.allowed_km_per_day,
    100
  )

  const defaultDueDay = formatScheduleOrdinalDay(startDateRaw || agreementDateRaw)
  const paymentDueDate =
    firstString(
      fdRental.payment_due_date,
      agRental.payment_due_date,
      ag.payment_due_date
    ) || `${defaultDueDay} of every month`

  const deliveryLocation =
    firstString(
      fdPickup.delivery_fee_to,
      agPickup.delivery_fee_to,
      ag.delivery_location,
      fdPickup.pickup_location,
      agPickup.pickup_location,
      ag.pickup_location,
      bkg.pickup_location
    ) || '—'

  const pickupWithinBusinessHours = firstBoolean(
    fdPickup.pickup_within_business_hours,
    agPickup.pickup_within_business_hours,
    ag.pickup_within_business_hours,
    (pickupFeeNum ?? 0) > 0
  )
  const effectivePickupFee = pickupFeeNum ?? 0
  const pickupChecked = effectivePickupFee > 0 && pickupWithinBusinessHours !== false
  const pickupWindow = formatPickupWindow(effectivePickupFee, pickupWithinBusinessHours)

  const inventoryRemarks =
    firstString(fd.inventory_remarks, ag.inventory_remarks) ||
    'Refer delivery and return note'

  const permittedDrivers = normalizePermittedDrivers(
    Array.isArray(fd.nominated_drivers)
      ? fd.nominated_drivers
      : Array.isArray(ag.nominated_drivers) && ag.nominated_drivers.length > 0
      ? ag.nominated_drivers
      : ag.nominated_drivers_snapshot
  )
  const permittedDriversBlock = formatPermittedDriversBlockHtml(permittedDrivers)

  const lesseeName =
    firstString(
      fdLessee.company_name,
      fdLessee.full_name,
      agLessee.company_name,
      agLessee.full_name,
      ag.lessee_name,
      cust.full_name,
      cust.name
    ) || '—'
  const lesseeNic =
    firstString(
      fdLessee.identifier_no,
      fdLessee.nic,
      agLessee.identifier_no,
      agLessee.nic,
      ag.lessee_nic,
      cust.nic,
      fdLessee.passport_number,
      agLessee.passport_number,
      ag.lessee_passport,
      cust.passport_number
    ) || '—'
  const lesseeDl =
    firstString(
      fdLessee.driving_license_number,
      agLessee.driving_license_number,
      ag.lessee_dl_number,
      cust.driving_license_number
    ) || '—'
  const lesseePhone =
    firstString(
      fdLessee.mobile,
      agLessee.mobile,
      ag.lessee_phone,
      cust.mobile,
      cust.phone
    ) || '—'
  const lesseeAltPhone =
    firstString(
      fdLessee.fixed_line,
      agLessee.fixed_line,
      ag.lessee_alt_phone,
      cust.whatsapp !== cust.mobile ? cust.whatsapp : ''
    ) || '—'
  const lesseeEmail =
    firstString(
      fdLessee.email,
      agLessee.email,
      ag.lessee_email,
      cust.email
    ) || '—'
  const lesseeAddress =
    firstString(
      fdLessee.address,
      agLessee.address,
      ag.lessee_address,
      cust.address,
      cust.address_line_1
    ) || '—'

  const dailyRateStr = formatLkrAmount(dailyRateNum, { allowZero: false })
  const monthlyRateStr = formatLkrAmount(monthlyRateNum, { allowZero: false })
  const securityDepositStr = formatLkrAmount(securityDepositNum, { allowZero: true })
  const advancePaidStr = formatLkrAmount(advancePaidNum ?? 0, { allowZero: true })
  const deliveryFeeStr = formatLkrAmount(deliveryFeeNum ?? 0, { allowZero: true })
  const pickupFeeStr = formatLkrAmount(pickupFeeNum ?? 0, { allowZero: true })
  const extraKmStr = formatLkrAmount(extraKmNum, { allowZero: false })

  const lessorOfficerNic = firstString(
    ag.lessor_officer_nic,
    fdRep.nic,
    agRep.nic
  )
  const lessorOfficerDesignation =
    firstString(
      ag.lessor_officer_designation,
      fdRep.position,
      agRep.position,
      agRep.designation
    ) || 'Authorized Officer'
  const lessorOfficerName =
    firstString(
      ag.lessor_officer_name,
      fdRep.name,
      agRep.name
    ) || 'Authorized Officer'
  const lessorOfficerAddress =
    firstString(
      ag.lessor_officer_address,
      fdRep.address,
      agRep.address,
      cs.address,
      cs.default_agreement_location,
      DEFAULT_LESSOR_BRANCH_ADDRESS
    ) || DEFAULT_LESSOR_BRANCH_ADDRESS

  return {
    lessee_name: lesseeName,
    lessee_nic: lesseeNic,
    lessee_dl_number: lesseeDl,
    lessee_phone: lesseePhone,
    lessee_alt_phone: lesseeAltPhone,
    lessee_email: lesseeEmail,
    lessee_address: lesseeAddress,
    vehicle_make_model: makeModel,
    vehicle_model: makeModel,
    vehicle_reg_no: regNo,
    vehicle_color: color,
    vehicle_fuel_type: fuelType,
    odometer_reading: odometerStr,
    monthly_rate: monthlyRateStr,
    monthly_rental: monthlyRateStr,
    payment_due_date: paymentDueDate,
    daily_rate: dailyRateStr,
    security_deposit: securityDepositStr,
    deposit_amount: securityDepositStr,
    rental_period: periodLabel,
    rental_start: startFormatted,
    rental_end: endFormatted,
    end_date: endFormatted,
    start_date: startFormatted,
    extra_km_charge: extraKmStr,
    excess_km_rate: extraKmStr,
    monthly_km_quota:
      monthlyKmQuotaNum !== undefined ? `${monthlyKmQuotaNum.toLocaleString('en-US')} km` : '3,000 km',
    allowed_km_per_day:
      allowedKmPerDayNum !== undefined ? `${allowedKmPerDayNum.toLocaleString('en-US')} km` : '100 km',
    delivery_fee: deliveryFeeStr,
    delivery_location: deliveryLocation,
    pickup_fee: pickupFeeStr,
    pickup_window: pickupWindow,
    pickup_within_business_hours: String(pickupChecked),
    advance_paid: advancePaidStr,
    inventory_remarks: inventoryRemarks,
    nominated_drivers_block: permittedDriversBlock,
    permitted_drivers: permittedDriversBlock,
    lessor_officer_nic: lessorOfficerNic || '—',
    lessor_officer_designation: lessorOfficerDesignation,
    lessor_officer_name: lessorOfficerName,
    lessor_officer_address: lessorOfficerAddress,
    company_rep_name: lessorOfficerName,
    company_rep_designation: lessorOfficerDesignation,
    company_rep_nic: lessorOfficerNic || '—',
    witness_1_name: firstString(ag.witness_1_name, fdW1.name, agW1.name) || DEFAULT_WITNESS_DOTTED_LINE,
    witness_1_id:
      firstString(ag.witness_1_id, fdW1.id_no, fdW1.identifier_no, fdW1.nic, agW1.id_no, agW1.identifier_no, agW1.nic) ||
      DEFAULT_WITNESS_DOTTED_LINE,
    witness_1_address: firstString(ag.witness_1_address, fdW1.address, agW1.address) || DEFAULT_WITNESS_DOTTED_LINE,
    witness_1_mobile: firstString(ag.witness_1_mobile, fdW1.mobile, agW1.mobile) || DEFAULT_WITNESS_DOTTED_LINE,
    witness_2_name: firstString(ag.witness_2_name, fdW2.name, agW2.name) || DEFAULT_WITNESS_DOTTED_LINE,
    witness_2_id:
      firstString(ag.witness_2_id, fdW2.id_no, fdW2.identifier_no, fdW2.nic, agW2.id_no, agW2.identifier_no, agW2.nic) ||
      DEFAULT_WITNESS_DOTTED_LINE,
    witness_2_address: firstString(ag.witness_2_address, fdW2.address, agW2.address) || DEFAULT_WITNESS_DOTTED_LINE,
    witness_2_mobile: firstString(ag.witness_2_mobile, fdW2.mobile, agW2.mobile) || DEFAULT_WITNESS_DOTTED_LINE,
    signing_location:
      firstString(
        fd.signing_location,
        ag.signing_location,
        agRep.signing_location,
        cs.address,
        DEFAULT_LESSOR_BRANCH_ADDRESS
      ) || DEFAULT_LESSOR_BRANCH_ADDRESS,
    execution_location:
      firstString(
        fd.signing_location,
        ag.signing_location,
        agRep.signing_location,
        cs.address,
        DEFAULT_LESSOR_BRANCH_ADDRESS
      ) || DEFAULT_LESSOR_BRANCH_ADDRESS,
  }
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
}

function stripTags(input: string): string {
  return decodeBasicEntities(input.replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function resolveInlineTokens(text: string, fallbackVars?: Record<string, string>): string {
  if (!fallbackVars) return text
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = fallbackVars[key]
    return val !== undefined && val !== '' ? val : '—'
  })
}

function isEmptyOrPlaceholder(val: string): boolean {
  const cleaned = val.trim()
  return (
    cleaned === '' ||
    cleaned === '—' ||
    cleaned === '-' ||
    cleaned === '--' ||
    cleaned.toUpperCase() === 'N/A' ||
    /^km$/i.test(cleaned) ||
    /^[:.…]+$/.test(cleaned)
  )
}

function normalizeLabelKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface ScheduleFieldBehavior {
  fallbackKey?: string
  allowZeroCurrency?: boolean
  isCurrency?: boolean
  isDl?: boolean
  isDrivingLicensePhrase?: boolean
  isOdometer?: boolean
  isLicense?: boolean
  isDeliverFee?: boolean
  isPickupFee?: boolean
  isInventoryRemarks?: boolean
}

const SCHEDULE_FIELD_BEHAVIORS: Array<{
  matches: (norm: string) => boolean
  behavior: ScheduleFieldBehavior
}> = [
  {
    matches: (n) => n === 'lessee name' || n.includes('lessee name') || n === 'hirer',
    behavior: { fallbackKey: 'lessee_name' },
  },
  {
    matches: (n) => n === 'nic number' || n === 'i d number' || n === 'id number' || n.includes('nic') || n.includes('passport'),
    behavior: { fallbackKey: 'lessee_nic' },
  },
  {
    matches: (n) => n.includes('driving licen'),
    behavior: { fallbackKey: 'lessee_dl_number', isDl: true, isDrivingLicensePhrase: true },
  },
  {
    matches: (n) => n === 'd/l number' || n === 'd l number' || n === 'dl number',
    behavior: { fallbackKey: 'lessee_dl_number', isDl: true },
  },
  {
    matches: (n) => n.includes('mobile') || n === 'phone' || n === 'contact number',
    behavior: { fallbackKey: 'lessee_phone' },
  },
  {
    matches: (n) => n.includes('fixed line') || n.includes('relative') || n.includes('alt phone'),
    behavior: { fallbackKey: 'lessee_alt_phone' },
  },
  {
    matches: (n) => n.includes('e mail') || n.includes('email'),
    behavior: { fallbackKey: 'lessee_email' },
  },
  {
    matches: (n) => n.includes('registered post address') || n.includes('address'),
    behavior: { fallbackKey: 'lessee_address' },
  },
  {
    matches: (n) => n.includes('license') && n.includes('insurance'),
    behavior: { isLicense: true },
  },
  {
    matches: (n) => n.includes('make') && n.includes('model'),
    behavior: { fallbackKey: 'vehicle_make_model' },
  },
  {
    matches: (n) => n.includes('registration'),
    behavior: { fallbackKey: 'vehicle_reg_no' },
  },
  {
    matches: (n) => n === 'color' || n === 'colour' || n.includes('vehicle color'),
    behavior: { fallbackKey: 'vehicle_color' },
  },
  {
    matches: (n) => n.includes('fuel'),
    behavior: { fallbackKey: 'vehicle_fuel_type' },
  },
  {
    matches: (n) => n.includes('odometer'),
    behavior: { fallbackKey: 'odometer_reading', isOdometer: true },
  },
  {
    matches: (n) => n.includes('monthly rental') || n.includes('monthly rate'),
    behavior: { fallbackKey: 'monthly_rate', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('payment due'),
    behavior: { fallbackKey: 'payment_due_date' },
  },
  {
    matches: (n) => n.includes('daily rental') || n.includes('daily rate'),
    behavior: { fallbackKey: 'daily_rate', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('security deposit') || n === 'deposit',
    behavior: { fallbackKey: 'security_deposit', isCurrency: true, allowZeroCurrency: true },
  },
  {
    matches: (n) => n === 'period' || n.includes('rental period'),
    behavior: { fallbackKey: 'rental_period' },
  },
  {
    matches: (n) => n.includes('extra mileage') || n.includes('extra km') || n.includes('excess km'),
    behavior: { fallbackKey: 'extra_km_charge', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('deliver fee') || n.includes('delivery fee'),
    behavior: { fallbackKey: 'delivery_fee', isCurrency: true, allowZeroCurrency: true, isDeliverFee: true },
  },
  {
    matches: (n) => n === 'deliver to' || n === 'to' || n.includes('delivery location'),
    behavior: { fallbackKey: 'delivery_location' },
  },
  {
    matches: (n) => n.includes('pick up fee') || n.includes('pickup fee'),
    behavior: { fallbackKey: 'pickup_fee', isCurrency: true, allowZeroCurrency: true, isPickupFee: true },
  },
  {
    matches: (n) => n === 'advance' || n.includes('advance paid'),
    behavior: { fallbackKey: 'advance_paid', isCurrency: true, allowZeroCurrency: true },
  },
  {
    matches: (n) => n.includes('return date') || n.includes('end date'),
    behavior: { fallbackKey: 'end_date' },
  },
  {
    matches: (n) => n.includes('inventory remarks') || n.includes('remarks'),
    behavior: { fallbackKey: 'inventory_remarks', isInventoryRemarks: true },
  },
]

function matchScheduleFieldBehavior(normLabel: string): ScheduleFieldBehavior | undefined {
  for (const entry of SCHEDULE_FIELD_BEHAVIORS) {
    if (entry.matches(normLabel)) return entry.behavior
  }
  return undefined
}

function lookupFallbackByKey(
  fallbackKey: string | undefined,
  fallbackVars?: Record<string, string>
): string | undefined {
  if (!fallbackKey || !fallbackVars) return undefined
  if (fallbackKey === 'vehicle_make_model') {
    return fallbackVars.vehicle_make_model || fallbackVars.vehicle_model
  }
  if (fallbackKey === 'monthly_rate') {
    return fallbackVars.monthly_rate || fallbackVars.monthly_rental
  }
  if (fallbackKey === 'security_deposit') {
    return fallbackVars.security_deposit || fallbackVars.deposit_amount
  }
  if (fallbackKey === 'extra_km_charge') {
    return fallbackVars.extra_km_charge || fallbackVars.excess_km_rate
  }
  if (fallbackKey === 'end_date') {
    return fallbackVars.end_date || fallbackVars.rental_end
  }
  return fallbackVars[fallbackKey]
}

function cleanOdometerValue(value: string): string {
  return value.replace(/\b(KM|km)\s+\1\b/gi, '$1').replace(/(KM)\s*KM/gi, '$1').trim()
}

function normalizeCurrencyText(value: string, allowZero: boolean): string {
  const trimmed = value.trim()
  const pureCurrencyRegex =
    /^(?:LKR|Rs\.?)?\s*[\d,]+(?:\.\d+)?(?:\s*(?:\/=?\s*(?:per\s+)?km|per\s+km|\/\s*km))?$/i
  if (pureCurrencyRegex.test(trimmed)) {
    return formatLkrAmount(trimmed, { allowZero })
  }
  return trimmed
}

function extractRawLines(body: string): Array<{ label: string; value: string } | string> {
  const results: Array<{ label: string; value: string } | string> = []

  // First check if there is an HTML table in the section body
  const trMatches = Array.from(body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi))
  if (trMatches.length > 0) {
    for (const tr of trMatches) {
      const cells = Array.from(tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)).map((m) =>
        stripTags(m[1])
      )
      if (cells.length >= 2) {
        const label = cells[0].replace(/[:：]\s*$/, '').trim()
        const value = cells.slice(1).join(' | ').trim()
        if (label && !/^field\s*\/\s*particular$/i.test(label)) {
          results.push({ label, value })
        }
      } else if (cells.length === 1 && cells[0]) {
        results.push(cells[0])
      }
    }
    if (results.length > 0) return results
  }

  // When HTML tags are present, collapse raw HTML source newlines FIRST so wrapped text inside
  // <p>Fuel\nType</p> or <p>Pick\nup fee</p> never splits mid-label; then break strictly on tags.
  const hasHtmlTags = /<[a-z!/][\s\S]*>/i.test(body)
  if (hasHtmlTags) {
    const lineBrokenHtml = body
      .replace(/\r?\n/g, ' ')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/?(?:p|div|li|tr|h[1-6]|ul|ol)\b[^>]*>/gi, '\n')

    const lines = lineBrokenHtml
      .split('\n')
      .map((chunk) => stripTags(chunk))
      .filter(Boolean)

    for (const line of lines) {
      results.push(line)
    }
    return results
  }

  // Plain-text / markdown content: split directly on real line breaks
  const plainLines = decodeBasicEntities(body)
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  for (const line of plainLines) {
    results.push(line)
  }
  return results
}

function applyRowValueCleanup(
  behavior: ScheduleFieldBehavior | undefined,
  rawValue: string,
  fallbackVars?: Record<string, string>
): string {
  let val = resolveInlineTokens(rawValue, fallbackVars).trim()

  if (behavior?.isLicense) {
    if (isEmptyOrPlaceholder(val) || /received at delivery/i.test(val)) {
      return 'Received at delivery, Signature ………………'
    }
    return val
  }

  if (behavior?.isInventoryRemarks) {
    const fb = lookupFallbackByKey(behavior.fallbackKey, fallbackVars)
    if (isEmptyOrPlaceholder(val)) {
      return fb?.trim() || 'Refer delivery and return note'
    }
    if (
      /^refer delivery and return note$/i.test(val) &&
      fb &&
      fb.trim() &&
      !/^refer delivery and return note$/i.test(fb.trim())
    ) {
      return fb.trim()
    }
    return val
  }

  if (behavior?.isOdometer) {
    val = cleanOdometerValue(val)
  }

  if (isEmptyOrPlaceholder(val)) {
    const fb = lookupFallbackByKey(behavior?.fallbackKey, fallbackVars)
    if (fb && fb.trim()) {
      const candidate = behavior?.isOdometer ? cleanOdometerValue(fb) : fb.trim()
      return behavior?.isCurrency
        ? normalizeCurrencyText(candidate, Boolean(behavior.allowZeroCurrency))
        : candidate
    }
    return '—'
  }

  if (behavior?.isOdometer) {
    if (/^\d[\d,]*$/.test(val)) {
      return `${val} KM`
    }
    return cleanOdometerValue(val)
  }

  if (behavior?.isCurrency) {
    return normalizeCurrencyText(val, Boolean(behavior.allowZeroCurrency))
  }

  return val
}

/**
 * Parses a Schedule section's HTML or plain-text body dynamically in the exact
 * row order and exact user-authored labels defined in the template:
 * - Preserves every custom or edited label verbatim
 * - Preserves template row order and supports custom added rows
 * - Only drops a duplicate blank "Driving license Number :" row if another row
 *   already holds the driving license value
 * - Attaches paired Pick up fee checkbox state (`pickupChecked: fee > 0 && withinHours`)
 */
export function extractScheduleTableRows(
  body: string,
  fallbackVars?: Record<string, string>
): ScheduleTableRow[] {
  if (!body || !body.trim()) return []

  const rawItems = extractRawLines(body)
  interface ParsedRowEntry {
    row: ScheduleTableRow
    isDl: boolean
    isDrivingLicensePhrase: boolean
    hadRawValue: boolean
  }
  const entries: ParsedRowEntry[] = []

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i]
    let rawLabel = ''
    let rawValue = ''

    if (typeof item === 'string') {
      const resolvedLine = resolveInlineTokens(item, fallbackVars).trim()
      if (!resolvedLine) continue

      const colonIdx = resolvedLine.indexOf(':')
      if (colonIdx === -1) {
        if (
          entries.length > 0 &&
          /from\s*\(?\s*8\.?\s*am/i.test(resolvedLine) &&
          entries[entries.length - 1].row.isPickupRow
        ) {
          const feeNum =
            firstNumber(entries[entries.length - 1].row.value, fallbackVars?.pickup_fee) ?? 0
          const rawChecked = !/^☐/.test(resolvedLine)
          const withinHours =
            fallbackVars?.pickup_within_business_hours !== undefined
              ? fallbackVars.pickup_within_business_hours !== 'false'
              : fallbackVars?.pickup_window
              ? !/^☐/.test(fallbackVars.pickup_window.trim())
              : rawChecked
          const checked = feeNum > 0 && withinHours
          entries[entries.length - 1].row.pickupChecked = checked
          entries[entries.length - 1].row.secondaryValue = formatPickupWindow(feeNum, withinHours)
        }
        continue
      }
      rawLabel = resolvedLine.slice(0, colonIdx).trim()
      rawValue = resolvedLine.slice(colonIdx + 1).trim()
    } else {
      rawLabel = resolveInlineTokens(item.label, fallbackVars).trim()
      rawValue = resolveInlineTokens(item.value, fallbackVars).trim()
    }

    // Keep user's exact label text (only remove trailing colon/punctuation)
    const userLabel = rawLabel.replace(/[:：]+$/, '').trim()
    if (!userLabel) continue
    const norm = normalizeLabelKey(userLabel)
    const behavior = matchScheduleFieldBehavior(norm)

    // Handle Deliver Fee: only split "| To:" if the single line combined them
    if (behavior?.isDeliverFee) {
      let feePart = rawValue
      let toValue = ''
      const toSplit = rawValue.match(/^([\s\S]*?)\|\s*(?:Deliver\s+)?To:\s*\|?\s*([\s\S]*)$/i)
      if (toSplit) {
        feePart = toSplit[1].trim()
        toValue = toSplit[2].trim()
      } else if (rawValue.includes('|')) {
        const parts = rawValue.split('|')
        feePart = (parts[0] || '').trim()
        toValue = parts.slice(1).join('|').replace(/^(?:Deliver\s+)?To:\s*\|?\s*/i, '').trim()
      }

      const feeCleaned = applyRowValueCleanup(behavior, feePart, fallbackVars)
      entries.push({
        row: { label: userLabel, value: feeCleaned },
        isDl: false,
        isDrivingLicensePhrase: false,
        hadRawValue: !isEmptyOrPlaceholder(feePart),
      })

      if (toValue) {
        const deliverToBehavior = matchScheduleFieldBehavior('deliver to')
        const toCleaned = applyRowValueCleanup(deliverToBehavior, toValue, fallbackVars)
        entries.push({
          row: { label: 'Deliver To', value: toCleaned },
          isDl: false,
          isDrivingLicensePhrase: false,
          hadRawValue: !isEmptyOrPlaceholder(toValue),
        })
      }
      continue
    }

    // Handle Pick up fee + paired right-side checkbox ("From (8.am to 6.P.M)")
    // Checked ONLY when numeric pickup fee > 0 (and within business hours !== false)
    if (behavior?.isPickupFee) {
      let feePart = rawValue
      let windowPart = ''

      if (rawValue.includes('|')) {
        const parts = rawValue.split('|')
        feePart = (parts[0] || '').trim()
        windowPart = parts.slice(1).join('|').trim()
      } else {
        const inlineWindowMatch = rawValue.match(
          /^([\s\S]*?)\s*([☑☐✓□]?\s*From\s*\(?\s*8\.?\s*am[\s\S]*)$/i
        )
        if (inlineWindowMatch) {
          feePart = inlineWindowMatch[1].trim()
          windowPart = inlineWindowMatch[2].trim()
        }
      }

      const nextItem = rawItems[i + 1]
      if (!windowPart && typeof nextItem === 'string') {
        const nextLine = resolveInlineTokens(nextItem, fallbackVars).trim()
        if (/^(?:From\s*\(?\s*8\.?\s*am|[☑☐✓□]\s*From)/i.test(nextLine)) {
          windowPart = nextLine
          i += 1
        }
      }

      const feeCleaned = applyRowValueCleanup(behavior, feePart, fallbackVars)
      const numericPickupFee = firstNumber(feeCleaned, fallbackVars?.pickup_fee) ?? 0

      let withinHours = true
      if (fallbackVars?.pickup_within_business_hours !== undefined) {
        withinHours = fallbackVars.pickup_within_business_hours !== 'false'
      } else if (fallbackVars?.pickup_window) {
        withinHours = !/^☐/.test(fallbackVars.pickup_window.trim())
      } else if (windowPart) {
        withinHours = !/^☐/.test(windowPart.trim())
      }

      const pickupChecked = numericPickupFee > 0 && withinHours
      const secondaryWindow = formatPickupWindow(numericPickupFee, withinHours)

      entries.push({
        row: {
          label: userLabel,
          value: feeCleaned,
          secondaryValue: secondaryWindow,
          isPickupRow: true,
          pickupChecked,
        },
        isDl: false,
        isDrivingLicensePhrase: false,
        hadRawValue: !isEmptyOrPlaceholder(feePart),
      })
      continue
    }

    // Track original item raw text before resolveInlineTokens for blank-duplicate DL detection
    const rawValueBeforeFallback =
      typeof item === 'string'
        ? item.slice(item.indexOf(':') + 1).trim()
        : item.value.trim()
    const cleanedValue = applyRowValueCleanup(behavior, rawValue, fallbackVars)

    entries.push({
      row: { label: userLabel, value: cleanedValue },
      isDl: Boolean(behavior?.isDl),
      isDrivingLicensePhrase: Boolean(behavior?.isDrivingLicensePhrase),
      hadRawValue: !isEmptyOrPlaceholder(rawValueBeforeFallback),
    })
  }

  // Only skip a blank duplicate "Driving license Number :" row if another row
  // already holds a valid driving license value
  return entries
    .filter((entry, idx) => {
      if (entry.isDl && entry.isDrivingLicensePhrase && !entry.hadRawValue) {
        const anotherDlHasValue = entries.some(
          (other, otherIdx) =>
            otherIdx !== idx && other.isDl && !isEmptyOrPlaceholder(other.row.value)
        )
        if (anotherDlHasValue) return false
      }
      return true
    })
    .map((e) => e.row)
}

/**
 * Formats a ScheduleTableRow value (including paired secondary cells) for plain-text/PDF display.
 */
export function formatScheduleRowDisplayValue(row: ScheduleTableRow): string {
  if (row.secondaryLabel && row.secondaryValue) {
    return `${row.value}   |   ${row.secondaryLabel}: ${row.secondaryValue}`
  }
  if (row.secondaryValue) {
    return `${row.value}   |   ${row.secondaryValue}`
  }
  return row.value
}

function escapeBasicHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Normalizes any raw permitted/additional drivers input into a clean list
 * of `{ name, license_number, ... }` entries, filtering out completely empty rows.
 */
export function normalizePermittedDrivers(input: unknown): PermittedDriver[] {
  let rawList: unknown = input
  if (typeof rawList === 'string') {
    try {
      rawList = JSON.parse(rawList)
    } catch {
      return []
    }
  }
  if (!Array.isArray(rawList)) return []

  const drivers: PermittedDriver[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const name = typeof rec.name === 'string' ? rec.name.trim() : ''
    const licenseNumber =
      typeof rec.license_number === 'string'
        ? rec.license_number.trim()
        : typeof rec.dl_number === 'string'
        ? rec.dl_number.trim()
        : ''
    if (!name && !licenseNumber) continue
    drivers.push({
      name,
      license_number: licenseNumber,
      identifier_no: typeof rec.identifier_no === 'string' ? rec.identifier_no.trim() : undefined,
      address: typeof rec.address === 'string' ? rec.address.trim() : undefined,
      mobile: typeof rec.mobile === 'string' ? rec.mobile.trim() : undefined,
    })
  }
  return drivers
}

/**
 * Resolves stored permitted drivers from a rental_agreements record,
 * checking `nominated_drivers`, `nominated_drivers_snapshot`, and `agreement_variables_snapshot`.
 */
export function resolveAgreementPermittedDrivers(agreement: unknown): PermittedDriver[] {
  const ag = asRecord(agreement)
  if (Array.isArray(ag.nominated_drivers) && ag.nominated_drivers.length > 0) {
    return normalizePermittedDrivers(ag.nominated_drivers)
  }
  const varsSnap = asRecord(ag.agreement_variables_snapshot)
  if (Array.isArray(varsSnap.nominated_drivers)) {
    return normalizePermittedDrivers(varsSnap.nominated_drivers)
  }
  if (Array.isArray(ag.nominated_drivers_snapshot) && ag.nominated_drivers_snapshot.length > 0) {
    return normalizePermittedDrivers(ag.nominated_drivers_snapshot)
  }
  return []
}

/**
 * Formats permitted/additional drivers as sanitized-safe HTML for `{{nominated_drivers_block}}`.
 */
export function formatPermittedDriversBlockHtml(drivers: PermittedDriver[]): string {
  const cleaned = normalizePermittedDrivers(drivers)
  if (cleaned.length === 0) {
    return '<p><i>None (Lessee Only)</i></p>'
  }
  return cleaned
    .map(
      (d) =>
        `<p><b>Driver Name :</b> ${escapeBasicHtml(d.name || '—')} &nbsp;|&nbsp; <b>Driving license Number :</b> ${escapeBasicHtml(d.license_number || '—')}</p>`
    )
    .join('\n')
}

export function isPermittedDriversSection(title?: string | null, body?: string | null): boolean {
  const rawBody = body || ''
  if (/\{\{\s*(?:nominated_drivers_block|permitted_drivers)\s*\}\}/i.test(rawBody)) {
    return true
  }
  if (
    /addition\s+to(?:\s*:\s*&\s*from\s+to)?\s+vehicle\s+user|only\s+following\s+drivers\s+will\s+be\s+permitted/i.test(
      rawBody.replace(/\s+/g, ' ')
    )
  ) {
    return true
  }
  const cleanedTitle = (title || '').trim()
  if (
    /^(?:special\s+note|permitted\s*(?:\/|&)?\s*additional\s+drivers|nominated\s+drivers)\s*:?$/i.test(
      cleanedTitle
    ) &&
    !/\{\{\s*special_notes\s*\}\}/i.test(rawBody)
  ) {
    return true
  }
  return false
}

export interface ExtractedPermittedDriversSection {
  introText: string
  drivers: PermittedDriver[]
}

/**
 * Extracts the intro line and driver pairs from a Special Note / Permitted Drivers section,
 * falling back cleanly to structured `externalDrivers` when legacy templates have blank lines
 * or omit `{{nominated_drivers_block}}`.
 */
export function extractPermittedDriversContent(
  body: string,
  externalDrivers?: PermittedDriver[]
): ExtractedPermittedDriversSection {
  const lines = extractRawLines(body || '')
    .map((item) => (typeof item === 'string' ? item : `${item.label}: ${item.value}`))
    .map((line) => line.trim())
    .filter(Boolean)

  const introLines: string[] = []
  const bodyDrivers: PermittedDriver[] = []
  let pendingDriver: PermittedDriver | null = null

  for (const line of lines) {
    if (/^\{\{\s*(?:nominated_drivers_block|permitted_drivers)\s*\}\}$/i.test(line)) {
      continue
    }
    if (/^None\s*\(Lessee\s+Only\)$/i.test(line)) {
      continue
    }

    // Combined format: "Driver Name : X | Driving license Number : Y"
    const combinedMatch = line.match(
      /^Driver\s*Name\s*:\s*([\s\S]*?)\s*\|\s*Driving\s*licen[cs]e\s*Number\s*:\s*([\s\S]*)$/i
    )
    if (combinedMatch) {
      const name = combinedMatch[1].trim()
      const license = combinedMatch[2].trim()
      if ((name && name !== '—') || (license && license !== '—')) {
        bodyDrivers.push({
          name: name === '—' ? '' : name,
          license_number: license === '—' ? '' : license,
        })
      }
      pendingDriver = null
      continue
    }

    const nameMatch = line.match(/^Driver\s*Name\s*:\s*([\s\S]*)$/i)
    if (nameMatch) {
      if (pendingDriver && (pendingDriver.name || pendingDriver.license_number)) {
        bodyDrivers.push(pendingDriver)
      }
      const rawName = nameMatch[1].trim()
      pendingDriver = {
        name: rawName === '—' ? '' : rawName,
        license_number: '',
      }
      continue
    }

    const dlMatch = line.match(/^Driving\s*licen[cs]e\s*Number\s*:\s*([\s\S]*)$/i)
    if (dlMatch) {
      const rawDl = dlMatch[1].trim()
      const cleanDl = rawDl === '—' ? '' : rawDl
      if (pendingDriver) {
        pendingDriver.license_number = cleanDl
        if (pendingDriver.name || pendingDriver.license_number) {
          bodyDrivers.push(pendingDriver)
        }
        pendingDriver = null
      } else if (cleanDl) {
        bodyDrivers.push({ name: '', license_number: cleanDl })
      }
      continue
    }

    // Remove inline tokens if embedded in intro sentence
    const cleanedIntro = line
      .replace(/\{\{\s*(?:nominated_drivers_block|permitted_drivers)\s*\}\}/gi, '')
      .trim()
    if (cleanedIntro) {
      introLines.push(cleanedIntro)
    }
  }

  if (pendingDriver && (pendingDriver.name || pendingDriver.license_number)) {
    bodyDrivers.push(pendingDriver)
  }

  const defaultIntro =
    'Addition to vehicle user, only following drivers will be permitted to drive the vehicle,'
  const rawIntro = introLines.join(' ').replace(/\s+/g, ' ').trim()
  const introText = rawIntro
    ? rawIntro.replace(/^Addition\s+To\s*:\s*&\s*From\s+to\s+vehicle\s+user/i, 'Addition to vehicle user')
    : defaultIntro

  const drivers =
    externalDrivers !== undefined
      ? normalizePermittedDrivers(externalDrivers)
      : bodyDrivers

  return {
    introText,
    drivers,
  }
}
