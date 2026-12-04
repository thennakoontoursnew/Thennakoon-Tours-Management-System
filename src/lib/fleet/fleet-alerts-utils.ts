import type { FleetAlertCategory } from '@/lib/utils/whatsapp'

export interface OwnerAgreementResponsibilityRow {
  vehicle_owner_id: string | null
  maintenance_responsibility?: string | null
  insurance_responsibility?: string | null
  repair_responsibility?: string | null
  license_document_responsibility?: string | null
  status?: string | null
}

export interface VehicleAlertContactTarget {
  responsibleParty: 'Company' | 'Vehicle Owner'
  recipientType: 'company' | 'owner'
  recipientId: string | null
  recipientName: string
  recipientPhone: string
}

export const FLEET_ALERT_DATE_WINDOW_DAYS = 14
export const FLEET_ALERT_MILEAGE_WINDOW_KM = 1000

function isOwnerResponsibleValue(raw: string | null | undefined): boolean {
  if (!raw) return false
  const norm = raw.trim().toLowerCase()
  return norm.includes('owner') && !norm.includes('company_only')
}

export function resolveVehicleAlertTarget(params: {
  alertCategory: FleetAlertCategory
  ownershipType?: string | null
  ownerId?: string | null
  ownerName?: string | null
  ownerWhatsapp?: string | null
  ownerMobile?: string | null
  ownerContactName?: string | null
  ownerContactPhone?: string | null
  agreement?: OwnerAgreementResponsibilityRow | null
  fleetManagerWhatsapp?: string | null
  companyWhatsapp?: string | null
  companyName?: string | null
}): VehicleAlertContactTarget {
  const isOwnerLeased = Boolean(
    params.ownerId ||
      (params.ownershipType && params.ownershipType !== 'company_owned') ||
      params.ownerContactPhone
  )

  const ag = params.agreement
  let ownerResponsible = false

  if (ag) {
    if (params.alertCategory === 'insurance') {
      ownerResponsible = isOwnerResponsibleValue(ag.insurance_responsibility)
    } else if (params.alertCategory === 'revenue_license' || params.alertCategory === 'emission_test') {
      ownerResponsible = isOwnerResponsibleValue(ag.license_document_responsibility)
    } else {
      ownerResponsible =
        isOwnerResponsibleValue(ag.maintenance_responsibility) ||
        isOwnerResponsibleValue(ag.repair_responsibility)
    }
  } else {
    ownerResponsible = isOwnerLeased
  }

  const ownerPhone = params.ownerWhatsapp || params.ownerMobile || params.ownerContactPhone || ''
  const companyPhone = params.fleetManagerWhatsapp || params.companyWhatsapp || ''

  if (ownerResponsible && isOwnerLeased) {
    return {
      responsibleParty: 'Vehicle Owner',
      recipientType: 'owner',
      recipientId: params.ownerId || null,
      recipientName: params.ownerName || params.ownerContactName || 'Vehicle Owner',
      recipientPhone: ownerPhone || companyPhone,
    }
  }

  return {
    responsibleParty: 'Company',
    recipientType: 'company',
    recipientId: null,
    recipientName: params.companyName ? `${params.companyName} Fleet Manager` : 'Fleet Operations',
    recipientPhone: companyPhone || ownerPhone,
  }
}
