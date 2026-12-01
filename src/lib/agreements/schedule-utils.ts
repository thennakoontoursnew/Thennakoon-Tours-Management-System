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
  const extraKmStr = formatLkrAmount(extraKmNum, { allowZero: false, suffix: ' / km' })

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

function lookupFallbackForLabel(
  normLabel: string,
  fallbackVars?: Record<string, string>
): string | undefined {
  if (!fallbackVars) return undefined

  if (normLabel.includes('lessee name') || normLabel === 'hirer') return fallbackVars.lessee_name
  if (normLabel.includes('nic') || normLabel.includes('passport')) return fallbackVars.lessee_nic
  if (
    normLabel.includes('d/l') ||
    normLabel.includes('dl number') ||
    normLabel.includes('driving licen')
  ) {
    return fallbackVars.lessee_dl_number
  }
  if (normLabel.includes('mobile') || normLabel === 'phone' || normLabel === 'contact number') {
    return fallbackVars.lessee_phone
  }
  if (
    normLabel.includes('fixed line') ||
    normLabel.includes('relative') ||
    normLabel.includes('alt phone')
  ) {
    return fallbackVars.lessee_alt_phone
  }
  if (normLabel.includes('e mail') || normLabel.includes('email')) return fallbackVars.lessee_email
  if (normLabel.includes('address')) return fallbackVars.lessee_address
  if (normLabel.includes('make') && normLabel.includes('model')) {
    return fallbackVars.vehicle_make_model || fallbackVars.vehicle_model
  }
  if (normLabel.includes('registration')) return fallbackVars.vehicle_reg_no
  if (normLabel === 'color' || normLabel === 'colour' || normLabel.includes('vehicle color')) {
    return fallbackVars.vehicle_color
  }
  if (normLabel.includes('fuel')) return fallbackVars.vehicle_fuel_type
  if (normLabel.includes('odometer')) return fallbackVars.odometer_reading
  if (normLabel.includes('monthly rental') || normLabel.includes('monthly rate')) {
    return fallbackVars.monthly_rate || fallbackVars.monthly_rental
  }
  if (normLabel.includes('payment due')) return fallbackVars.payment_due_date
  if (normLabel.includes('daily rental') || normLabel.includes('daily rate')) {
    return fallbackVars.daily_rate
  }
  if (normLabel.includes('security deposit') || normLabel === 'deposit') {
    return fallbackVars.security_deposit || fallbackVars.deposit_amount
  }
  if (normLabel === 'period' || normLabel.includes('rental period')) {
    return fallbackVars.rental_period
  }
  if (
    normLabel.includes('extra mileage') ||
    normLabel.includes('extra km') ||
    normLabel.includes('excess km')
  ) {
    return fallbackVars.extra_km_charge || fallbackVars.excess_km_rate
  }
  if (normLabel.includes('deliver fee') || normLabel.includes('delivery fee')) {
    return fallbackVars.delivery_fee
  }
  if (normLabel === 'to' || normLabel.includes('delivery location')) {
    return fallbackVars.delivery_location
  }
  if (normLabel.includes('pick up fee') || normLabel.includes('pickup fee')) {
    return fallbackVars.pickup_fee
  }
  if (normLabel === 'advance' || normLabel.includes('advance paid')) {
    return fallbackVars.advance_paid
  }
  if (normLabel.includes('return date') || normLabel.includes('end date')) {
    return fallbackVars.end_date || fallbackVars.rental_end
  }
  if (normLabel.includes('inventory remarks') || normLabel.includes('remarks')) {
    return fallbackVars.inventory_remarks
  }
  return undefined
}

function cleanOdometerValue(value: string): string {
  return value.replace(/\b(KM|km)\s+\1\b/gi, '$1').replace(/(KM)\s*KM/gi, '$1').trim()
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

  // Otherwise extract explicit <li>...</li> items first (preserving nested elements cleanly)
  const liTagMatches = Array.from(body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi))
  if (liTagMatches.length > 0) {
    for (const m of liTagMatches) {
      const text = stripTags(m[1].replace(/<\s*br\s*\/?>/gi, ' '))
      if (text) results.push(text)
    }
    return results
  }

  // Fallback for paragraph/line-break separated content or unclosed <li>
  const normalizedHtml = body
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(?:li|p|div|h[1-6])>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n')

  const lines = stripTags(normalizedHtml.replace(/\n/g, '|||NEWLINE|||'))
    .split('|||NEWLINE|||')
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    results.push(line)
  }
  return results
}

function applyRowValueCleanup(
  label: string,
  rawValue: string,
  fallbackVars?: Record<string, string>
): string {
  let val = resolveInlineTokens(rawValue, fallbackVars).trim()
  const norm = normalizeLabelKey(label)

  if (norm.includes('odometer')) {
    val = cleanOdometerValue(val)
  }

  // Keep signature placeholder on License & Insurance of vehicle
  if (norm.includes('license') && norm.includes('insurance')) {
    return isEmptyOrPlaceholder(val) ? 'Received at delivery, Signature ………………' : val
  }

  if (isEmptyOrPlaceholder(val)) {
    const fb = lookupFallbackForLabel(norm, fallbackVars)
    if (fb && fb.trim()) {
      return norm.includes('odometer') ? cleanOdometerValue(fb) : fb.trim()
    }
    return '—'
  }

  // Normalize bare numbers in legacy Odometer cells
  if (norm.includes('odometer') && /^\d[\d,]*$/.test(val)) {
    return `${val} KM`
  }

  return val
}

/**
 * Parses a Schedule section's HTML or plain-text body into clean, structured
 * rows with duplicate-label consolidation, KM collapse, paired Delivery/Pickup
 * formatting, and fallback variable hydration for empty colons.
 */
export function extractScheduleTableRows(
  body: string,
  fallbackVars?: Record<string, string>
): ScheduleTableRow[] {
  if (!body || !body.trim()) return []

  const rawItems = extractRawLines(body)
  const rows: ScheduleTableRow[] = []
  let dlRowIndex: number | null = null

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i]
    let rawLabel = ''
    let rawValue = ''

    if (typeof item === 'string') {
      const resolvedLine = resolveInlineTokens(item, fallbackVars).trim()
      if (!resolvedLine) continue

      // Check paired delivery or pickup inline format first
      const colonIdx = resolvedLine.indexOf(':')
      if (colonIdx === -1) {
        // Standalone checkbox or note line belonging to previous Pick up fee row
        if (
          rows.length > 0 &&
          /from\s*\(?\s*8\.?\s*am/i.test(resolvedLine) &&
          normalizeLabelKey(rows[rows.length - 1].label).includes('pick up')
        ) {
          rows[rows.length - 1].secondaryValue = resolvedLine
          continue
        }
        continue
      }
      rawLabel = resolvedLine.slice(0, colonIdx).trim()
      rawValue = resolvedLine.slice(colonIdx + 1).trim()
    } else {
      rawLabel = resolveInlineTokens(item.label, fallbackVars).trim()
      rawValue = resolveInlineTokens(item.value, fallbackVars).trim()
    }

    const label = rawLabel.replace(/[:：]+$/, '').trim()
    if (!label) continue
    const norm = normalizeLabelKey(label)

    // Handle Deliver Fee paired row: "Deliver Fee: ... | To: ..." or consecutive "To:" line
    if (norm.includes('deliver fee') || norm.includes('delivery fee')) {
      let feePart = rawValue
      let toValue = ''
      const toSplit = rawValue.match(/^([\s\S]*?)\|\s*To:\s*\|?\s*([\s\S]*)$/i)
      if (toSplit) {
        feePart = toSplit[1].trim()
        toValue = toSplit[2].trim()
      } else if (rawValue.includes('|')) {
        const parts = rawValue.split('|')
        feePart = (parts[0] || '').trim()
        toValue = parts.slice(1).join('|').replace(/^(?:To:\s*\|?\s*)/i, '').trim()
      }

      const feeCleaned = applyRowValueCleanup(label, feePart, fallbackVars)
      let toCleaned = resolveInlineTokens(toValue, fallbackVars).trim()
      if (isEmptyOrPlaceholder(toCleaned) && fallbackVars?.delivery_location) {
        toCleaned = fallbackVars.delivery_location
      }

      // Check if next item is standalone "To:" row
      const nextItem = rawItems[i + 1]
      if (typeof nextItem === 'string') {
        const nextLine = resolveInlineTokens(nextItem, fallbackVars).trim()
        const nextToMatch = /^To:\s*([\s\S]*)$/i.exec(nextLine)
        if (nextToMatch) {
          const nextToVal = nextToMatch[1].trim()
          if (!isEmptyOrPlaceholder(nextToVal)) toCleaned = nextToVal
          i += 1
        }
      }

      rows.push({
        label: 'Deliver Fee',
        value: feeCleaned,
        secondaryLabel: 'To',
        secondaryValue: toCleaned || '—',
      })
      continue
    }

    // Skip orphaned "To:" only if directly after Deliver Fee (handled above), otherwise keep cleanly
    if (norm.includes('pick up fee') || norm.includes('pickup fee')) {
      let feePart = rawValue
      let windowPart = ''
      if (rawValue.includes('|')) {
        const parts = rawValue.split('|')
        feePart = (parts[0] || '').trim()
        windowPart = parts.slice(1).join('|').trim()
      }

      const feeCleaned = applyRowValueCleanup(label, feePart, fallbackVars)
      let windowCleaned = resolveInlineTokens(windowPart, fallbackVars).trim()

      const nextItem = rawItems[i + 1]
      if (typeof nextItem === 'string') {
        const nextLine = resolveInlineTokens(nextItem, fallbackVars).trim()
        if (/^(?:From\s*\(?\s*8\.?\s*am|[☑☐✓□])/i.test(nextLine)) {
          if (!windowCleaned) windowCleaned = nextLine
          i += 1
        }
      }

      if (isEmptyOrPlaceholder(windowCleaned)) {
        windowCleaned = fallbackVars?.pickup_window || '☑ From (8.am to 6.P.M)'
      } else if (/^From\s*\(/i.test(windowCleaned)) {
        windowCleaned = `☑ ${windowCleaned}`
      }

      rows.push({
        label: 'Pick up fee',
        value: feeCleaned,
        secondaryValue: windowCleaned,
      })
      continue
    }

    // Deduplicate redundant Driving license Number when D/L Number already exists
    const isDlRow =
      norm === 'd l number' ||
      norm === 'd/l number' ||
      norm === 'dl number' ||
      norm.includes('driving licen')

    const cleanedValue = applyRowValueCleanup(label, rawValue, fallbackVars)

    if (isDlRow) {
      if (dlRowIndex !== null) {
        if (isEmptyOrPlaceholder(rows[dlRowIndex].value) && !isEmptyOrPlaceholder(cleanedValue)) {
          rows[dlRowIndex].value = cleanedValue
        }
        continue
      }
      dlRowIndex = rows.length
      rows.push({
        label: 'D/L Number',
        value: cleanedValue,
      })
      continue
    }

    rows.push({
      label,
      value: cleanedValue,
    })
  }

  return rows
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
