export interface ScheduleTableRow {
  label: string
  value: string
  secondaryLabel?: string
  secondaryValue?: string
}

type UnknownRecord = Record<string, unknown>

function asRecord(val: unknown): UnknownRecord {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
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

export function formatPickupWindow(withinBusinessHours?: boolean | null): string {
  const checked = withinBusinessHours !== false
  return `${checked ? '☑' : '☐'} From (8.am to 6.P.M)`
}

export interface BuildScheduleVariablesParams {
  formData?: unknown
  agreement?: unknown
  customer?: unknown
  vehicle?: unknown
  booking?: unknown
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
}: BuildScheduleVariablesParams): Record<string, string> {
  const fd = asRecord(formData)
  const fdLessee = asRecord(fd.lessee)
  const fdVehicle = asRecord(fd.vehicle)
  const fdRental = asRecord(fd.rental)
  const fdPickup = asRecord(fd.pickup_delivery)

  const ag = asRecord(agreement)
  const agLessee = asRecord(ag.lessee_snapshot)
  const agVehicle = asRecord(ag.vehicle_snapshot)
  const agRental = asRecord(ag.rental_snapshot)
  const agPickup = asRecord(ag.pickup_delivery_snapshot)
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
    true
  )
  const pickupWindow =
    firstString(fdPickup.pickup_fee_from, agPickup.pickup_fee_from, ag.pickup_window) ||
    formatPickupWindow(pickupWithinBusinessHours)

  const inventoryRemarks =
    firstString(fd.inventory_remarks, ag.inventory_remarks) ||
    'Refer delivery and return note'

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
    advance_paid: advancePaidStr,
    inventory_remarks: inventoryRemarks,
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

interface CanonicalFieldSpec {
  order: number
  label: string
  fallbackKey?: string
  allowZeroCurrency?: boolean
  isCurrency?: boolean
  isDl?: boolean
  isOdometer?: boolean
  isLicense?: boolean
  isDeliverFee?: boolean
  isDeliverTo?: boolean
  isPickupFee?: boolean
  isInventoryRemarks?: boolean
}

const CANONICAL_SCHEDULE_SPECS: Array<{
  matches: (norm: string) => boolean
  spec: CanonicalFieldSpec
}> = [
  {
    matches: (n) => n === 'lessee name' || n.includes('lessee name') || n === 'hirer',
    spec: { order: 1, label: 'Lessee Name', fallbackKey: 'lessee_name' },
  },
  {
    matches: (n) => n === 'nic number' || n === 'i d number' || n === 'id number' || n.includes('nic') || n.includes('passport'),
    spec: { order: 2, label: 'NIC Number', fallbackKey: 'lessee_nic' },
  },
  {
    matches: (n) => n === 'd/l number' || n === 'd l number' || n === 'dl number' || n.includes('driving licen'),
    spec: { order: 3, label: 'D/L Number', fallbackKey: 'lessee_dl_number', isDl: true },
  },
  {
    matches: (n) => n.includes('mobile') || n === 'phone' || n === 'contact number',
    spec: { order: 4, label: 'Mobile number', fallbackKey: 'lessee_phone' },
  },
  {
    matches: (n) => n.includes('fixed line') || n.includes('relative') || n.includes('alt phone'),
    spec: { order: 5, label: 'Fixed Line/Relative', fallbackKey: 'lessee_alt_phone' },
  },
  {
    matches: (n) => n.includes('e mail') || n.includes('email'),
    spec: { order: 6, label: 'E-mail address', fallbackKey: 'lessee_email' },
  },
  {
    matches: (n) => n.includes('registered post address') || n.includes('address'),
    spec: { order: 7, label: 'Registered post address', fallbackKey: 'lessee_address' },
  },
  {
    matches: (n) => n.includes('license') && n.includes('insurance'),
    spec: { order: 8, label: 'License & Insurance of vehicle', isLicense: true },
  },
  {
    matches: (n) => n.includes('make') && n.includes('model'),
    spec: { order: 9, label: 'Make & Model', fallbackKey: 'vehicle_make_model' },
  },
  {
    matches: (n) => n.includes('registration'),
    spec: { order: 10, label: 'Registration No', fallbackKey: 'vehicle_reg_no' },
  },
  {
    matches: (n) => n === 'color' || n === 'colour' || n.includes('vehicle color'),
    spec: { order: 11, label: 'Color', fallbackKey: 'vehicle_color' },
  },
  {
    matches: (n) => n.includes('fuel'),
    spec: { order: 12, label: 'Fuel Type', fallbackKey: 'vehicle_fuel_type' },
  },
  {
    matches: (n) => n.includes('odometer'),
    spec: { order: 13, label: 'Odometer Reading', fallbackKey: 'odometer_reading', isOdometer: true },
  },
  {
    matches: (n) => n.includes('monthly rental') || n.includes('monthly rate'),
    spec: { order: 14, label: 'Monthly Rental', fallbackKey: 'monthly_rate', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('payment due'),
    spec: { order: 15, label: 'Payment Due Date', fallbackKey: 'payment_due_date' },
  },
  {
    matches: (n) => n.includes('daily rental') || n.includes('daily rate'),
    spec: { order: 16, label: 'Daily Rental Fee', fallbackKey: 'daily_rate', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('security deposit') || n === 'deposit',
    spec: { order: 17, label: 'Security Deposit', fallbackKey: 'security_deposit', isCurrency: true, allowZeroCurrency: true },
  },
  {
    matches: (n) => n === 'period' || n.includes('rental period'),
    spec: { order: 18, label: 'Period', fallbackKey: 'rental_period' },
  },
  {
    matches: (n) => n.includes('extra mileage') || n.includes('extra km') || n.includes('excess km'),
    spec: { order: 19, label: 'Extra Mileage Fee', fallbackKey: 'extra_km_charge', isCurrency: true, allowZeroCurrency: false },
  },
  {
    matches: (n) => n.includes('deliver fee') || n.includes('delivery fee'),
    spec: { order: 20, label: 'Deliver Fee', fallbackKey: 'delivery_fee', isCurrency: true, allowZeroCurrency: true, isDeliverFee: true },
  },
  {
    matches: (n) => n === 'deliver to' || n === 'to' || n.includes('delivery location'),
    spec: { order: 21, label: 'Deliver To', fallbackKey: 'delivery_location', isDeliverTo: true },
  },
  {
    matches: (n) => n.includes('pick up fee') || n.includes('pickup fee'),
    spec: { order: 22, label: 'Pick up fee', fallbackKey: 'pickup_fee', isCurrency: true, allowZeroCurrency: true, isPickupFee: true },
  },
  {
    matches: (n) => n === 'advance' || n.includes('advance paid'),
    spec: { order: 23, label: 'Advance', fallbackKey: 'advance_paid', isCurrency: true, allowZeroCurrency: true },
  },
  {
    matches: (n) => n.includes('return date') || n.includes('end date'),
    spec: { order: 24, label: 'Return Date', fallbackKey: 'end_date' },
  },
  {
    matches: (n) => n.includes('inventory remarks') || n.includes('remarks'),
    spec: { order: 25, label: 'Inventory Remarks', fallbackKey: 'inventory_remarks', isInventoryRemarks: true },
  },
]

function matchCanonicalSpec(normLabel: string): CanonicalFieldSpec | undefined {
  for (const entry of CANONICAL_SCHEDULE_SPECS) {
    if (entry.matches(normLabel)) return entry.spec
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
  spec: CanonicalFieldSpec | undefined,
  rawValue: string,
  fallbackVars?: Record<string, string>
): string {
  let val = resolveInlineTokens(rawValue, fallbackVars).trim()

  if (spec?.isLicense) {
    if (isEmptyOrPlaceholder(val) || /received at delivery/i.test(val)) {
      return 'Received at delivery, Signature ………………'
    }
    return val
  }

  if (spec?.isInventoryRemarks) {
    const fb = lookupFallbackByKey(spec.fallbackKey, fallbackVars)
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

  if (spec?.isOdometer) {
    val = cleanOdometerValue(val)
  }

  if (isEmptyOrPlaceholder(val)) {
    const fb = lookupFallbackByKey(spec?.fallbackKey, fallbackVars)
    if (fb && fb.trim()) {
      const candidate = spec?.isOdometer ? cleanOdometerValue(fb) : fb.trim()
      return spec?.isCurrency
        ? normalizeCurrencyText(candidate, Boolean(spec.allowZeroCurrency))
        : candidate
    }
    return '—'
  }

  if (spec?.isOdometer) {
    if (/^\d[\d,]*$/.test(val)) {
      return `${val} KM`
    }
    return cleanOdometerValue(val)
  }

  if (spec?.isCurrency) {
    return normalizeCurrencyText(val, Boolean(spec.allowZeroCurrency))
  }

  return val
}

/**
 * Parses a Schedule section's HTML or plain-text body into clean, ordered rows
 * following the canonical 25-row User Agreement Schedule specification:
 * - Splits `<br>`, `<p>`, `<div>`, `<li>`, `<tr>` tags without breaking source-wrapped labels
 * - Consolidates `D/L Number` and skips blank duplicate `Driving license Number` rows
 * - Outputs separate `Deliver Fee` and `Deliver To` rows
 * - Preserves full `Pick up fee` + `☑/☐ From (8.am to 6.P.M)` checkbox label
 * - Normalizes currency (`LKR X,XXX.XX`) and odometer (`XX,XXX KM`) formatting
 */
export function extractScheduleTableRows(
  body: string,
  fallbackVars?: Record<string, string>
): ScheduleTableRow[] {
  if (!body || !body.trim()) return []

  const rawItems = extractRawLines(body)
  const collected: Array<{ row: ScheduleTableRow; order: number; sourceIndex: number }> = []
  let dlCollectedIdx: number | null = null
  let sequence = 0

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
          collected.length > 0 &&
          /from\s*\(?\s*8\.?\s*am/i.test(resolvedLine) &&
          collected[collected.length - 1].row.label === 'Pick up fee'
        ) {
          collected[collected.length - 1].row.secondaryValue = resolvedLine
        }
        continue
      }
      rawLabel = resolvedLine.slice(0, colonIdx).trim()
      rawValue = resolvedLine.slice(colonIdx + 1).trim()
    } else {
      rawLabel = resolveInlineTokens(item.label, fallbackVars).trim()
      rawValue = resolveInlineTokens(item.value, fallbackVars).trim()
    }

    const cleanedInputLabel = rawLabel.replace(/[:：]+$/, '').trim()
    if (!cleanedInputLabel) continue
    const norm = normalizeLabelKey(cleanedInputLabel)
    const spec = matchCanonicalSpec(norm)

    // Handle Deliver Fee: if legacy body combined "| To: ...", split into two separate rows
    if (spec?.isDeliverFee) {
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

      const feeCleaned = applyRowValueCleanup(spec, feePart, fallbackVars)
      collected.push({
        row: { label: 'Deliver Fee', value: feeCleaned },
        order: 20,
        sourceIndex: sequence++,
      })

      if (toValue && !collected.some((c) => c.row.label === 'Deliver To')) {
        const deliverToSpec = matchCanonicalSpec('deliver to')
        const toCleaned = applyRowValueCleanup(deliverToSpec, toValue, fallbackVars)
        collected.push({
          row: { label: 'Deliver To', value: toCleaned },
          order: 21,
          sourceIndex: sequence++,
        })
      }
      continue
    }

    // Handle Pick up fee + full checkbox label "☑ From (8.am to 6.P.M)" / "☐ From (8.am to 6.P.M)"
    if (spec?.isPickupFee) {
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

      const feeCleaned = applyRowValueCleanup(spec, feePart, fallbackVars)
      let windowCleaned = resolveInlineTokens(windowPart, fallbackVars).trim()

      const nextItem = rawItems[i + 1]
      if (typeof nextItem === 'string') {
        const nextLine = resolveInlineTokens(nextItem, fallbackVars).trim()
        if (/^(?:From\s*\(?\s*8\.?\s*am|[☑☐✓□]\s*From)/i.test(nextLine)) {
          if (!windowCleaned) windowCleaned = nextLine
          i += 1
        }
      }

      const fallbackWindow = fallbackVars?.pickup_window?.trim()
      if (isEmptyOrPlaceholder(windowCleaned)) {
        windowCleaned = fallbackWindow || '☑ From (8.am to 6.P.M)'
      } else {
        // Normalize static checkbox text to full canonical label while respecting fallback boolean state
        const cleanedWindowLabel = windowCleaned.replace(/\s+/g, ' ').trim()
        if (fallbackWindow && /^☐\s*From\b/i.test(cleanedWindowLabel)) {
          windowCleaned = fallbackWindow
        } else if (/^From\s*\(/i.test(cleanedWindowLabel)) {
          windowCleaned = fallbackWindow || `☑ ${cleanedWindowLabel}`
        } else {
          windowCleaned = cleanedWindowLabel
        }
      }

      collected.push({
        row: {
          label: 'Pick up fee',
          value: feeCleaned,
          secondaryValue: windowCleaned,
        },
        order: 22,
        sourceIndex: sequence++,
      })
      continue
    }

    // Deduplicate Driving license Number when D/L Number already exists
    if (spec?.isDl) {
      const cleanedDl = applyRowValueCleanup(spec, rawValue, fallbackVars)
      if (dlCollectedIdx !== null) {
        if (
          isEmptyOrPlaceholder(collected[dlCollectedIdx].row.value) &&
          !isEmptyOrPlaceholder(cleanedDl)
        ) {
          collected[dlCollectedIdx].row.value = cleanedDl
        }
        continue
      }
      dlCollectedIdx = collected.length
      collected.push({
        row: { label: 'D/L Number', value: cleanedDl },
        order: 3,
        sourceIndex: sequence++,
      })
      continue
    }

    const displayLabel = spec ? spec.label : cleanedInputLabel
    const cleanedValue = applyRowValueCleanup(spec, rawValue, fallbackVars)

    // Avoid duplicate Deliver To if both inline '| To:' and separate 'Deliver To:' were present
    if (spec?.isDeliverTo) {
      const existingTo = collected.find((c) => c.row.label === 'Deliver To')
      if (existingTo) {
        if (isEmptyOrPlaceholder(existingTo.row.value) && !isEmptyOrPlaceholder(cleanedValue)) {
          existingTo.row.value = cleanedValue
        }
        continue
      }
    }

    collected.push({
      row: { label: displayLabel, value: cleanedValue },
      order: spec ? spec.order : 1000 + sequence,
      sourceIndex: sequence++,
    })
  }

  collected.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.sourceIndex - b.sourceIndex))
  return collected.map((c) => c.row)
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
