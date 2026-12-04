export function formatWhatsAppPhone(phone?: string | null): string {
  if (!phone) return ''
  let cleaned = phone.replace(/\D/g, '')

  // If phone starts with '0' (e.g. 0771234567), replace leading 0 with Sri Lanka country code 94
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '94' + cleaned.slice(1)
  }

  // If phone is 9 digits (e.g. 771234567), prepend 94
  if (cleaned.length === 9 && !cleaned.startsWith('94')) {
    cleaned = '94' + cleaned
  }

  return cleaned
}

export type FleetAlertCategory =
  | 'insurance'
  | 'revenue_license'
  | 'emission_test'
  | 'service'
  | 'maintenance'

export interface FleetAlertWhatsAppPayload {
  alertCategory: FleetAlertCategory
  vehicleRegNo: string
  vehicleName: string
  dueDate?: string | null
  daysRemaining?: number | null
  currentMileage?: number | null
  serviceDueMileage?: number | null
  responsibleParty?: string | null
  recipientName?: string | null
  recipientPhone?: string | null
  taskTitle?: string | null
}

const ALERT_TITLES: Record<FleetAlertCategory, string> = {
  insurance: 'Vehicle Insurance Renewal Alert',
  revenue_license: 'Revenue License Renewal Alert',
  emission_test: 'Emission Test Certificate Renewal Alert',
  service: 'Scheduled Vehicle Service Due',
  maintenance: 'Vehicle Maintenance Alert',
}

export function buildFleetAlertWhatsAppMessage(payload: FleetAlertWhatsAppPayload): string {
  const headline = ALERT_TITLES[payload.alertCategory] || 'Fleet Alert'
  const greetingName = payload.recipientName?.trim() || 'Partner'
  const responsible = payload.responsibleParty?.trim() || 'Company'

  let daysLine = ''
  if (typeof payload.daysRemaining === 'number' && Number.isFinite(payload.daysRemaining)) {
    if (payload.daysRemaining < 0) {
      daysLine = `OVERDUE by ${Math.abs(payload.daysRemaining)} day(s)`
    } else if (payload.daysRemaining === 0) {
      daysLine = 'DUE TODAY'
    } else {
      daysLine = `${payload.daysRemaining} day(s) remaining`
    }
  }

  const lines: string[] = [
    `*THENNAKOON TOURS (PVT) LTD — ${headline.toUpperCase()}*`,
    '',
    `Dear ${greetingName},`,
    '',
    `This is an automated fleet reminder regarding the following vehicle:`,
    `• *Vehicle:* ${payload.vehicleRegNo}${payload.vehicleName ? ` (${payload.vehicleName})` : ''}`,
  ]

  if (payload.taskTitle) {
    lines.push(`• *Task / Notice:* ${payload.taskTitle}`)
  }

  if (payload.dueDate) {
    lines.push(`• *Expiry / Due Date:* ${payload.dueDate}`)
  }

  if (daysLine) {
    lines.push(`• *Urgency:* ${daysLine}`)
  }

  if (
    typeof payload.serviceDueMileage === 'number' &&
    payload.serviceDueMileage > 0 &&
    typeof payload.currentMileage === 'number'
  ) {
    const remainingKm = payload.serviceDueMileage - payload.currentMileage
    const kmNote =
      remainingKm <= 0
        ? `Overdue by ${Math.abs(remainingKm).toLocaleString()} km`
        : `${remainingKm.toLocaleString()} km remaining`
    lines.push(
      `• *Mileage Status:* ${payload.currentMileage.toLocaleString()} km / Due ${payload.serviceDueMileage.toLocaleString()} km (${kmNote})`
    )
  }

  lines.push(`• *Responsible Party:* ${responsible}`)
  lines.push('')
  lines.push(
    responsible.toLowerCase().includes('owner')
      ? 'Kindly arrange the necessary renewal / service and forward a copy of the updated document or service record to Fleet Operations.'
      : 'Our Fleet Operations team is scheduling this renewal / service on behalf of the company. Thank you.'
  )
  lines.push('')
  lines.push('Thank you,\n*Thennakoon Tours (Pvt) Ltd — Fleet Operations*')

  return lines.join('\n')
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = formatWhatsAppPhone(phone)
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}
