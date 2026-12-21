import {
  getCustomerMobile,
  getCustomerName,
  unwrapArrayRelation,
  unwrapSingleRelation,
} from '@/lib/utils/relation-utils'

export interface InvoiceVehicleJoin {
  brand?: string | null
  model?: string | null
  vehicle_name?: string | null
  registration_number?: string | null
}

export interface InvoiceListRow {
  id: string
  business_division?: string | null
  invoice_number?: string | null
  invoice_date?: string | null
  due_date?: string | null
  currency?: string | null
  grand_total?: number | null
  amount_paid?: number | null
  balance_due?: number | null
  status?: string | null
  customer_id?: string | null
  customer_snapshot?: Record<string, unknown> | null
  rental_vehicle_snapshot?: Record<string, unknown> | null
  customer?:
    | { full_name?: string | null; mobile?: string | null; whatsapp?: string | null }
    | Array<{ full_name?: string | null; mobile?: string | null; whatsapp?: string | null }>
    | null
  booking?:
    | {
        booking_number?: string | null
        booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
      }
    | Array<{
        booking_number?: string | null
        booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
      }>
    | null
}

export function extractInvoiceCustomerInfo(inv: InvoiceListRow): { name: string; phone: string } {
  const snap =
    inv.customer_snapshot && typeof inv.customer_snapshot === 'object'
      ? inv.customer_snapshot
      : null
  const snapName = snap && typeof snap.full_name === 'string' ? snap.full_name.trim() : ''
  const snapPhone = snap && typeof snap.mobile === 'string' ? snap.mobile.trim() : ''

  return {
    name: snapName || getCustomerName(inv.customer, 'Valued Customer'),
    phone: snapPhone || getCustomerMobile(inv.customer),
  }
}

export function extractInvoiceVehicleInfo(inv: InvoiceListRow): {
  vehicleName: string
  plateNumber: string
} {
  const snap =
    inv.rental_vehicle_snapshot && typeof inv.rental_vehicle_snapshot === 'object'
      ? inv.rental_vehicle_snapshot
      : null
  const snapName = snap && typeof snap.vehicle_name === 'string' ? snap.vehicle_name.trim() : ''
  const snapReg =
    snap && typeof snap.registration_number === 'string' ? snap.registration_number.trim() : ''

  if (snapName || snapReg) {
    return {
      vehicleName: snapName || 'Assigned Vehicle',
      plateNumber: snapReg,
    }
  }

  const booking = unwrapSingleRelation<{
    booking_vehicles?: Array<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }> | null
  }>(inv.booking)

  const bvList = unwrapArrayRelation<{ vehicle?: InvoiceVehicleJoin | InvoiceVehicleJoin[] | null }>(
    booking?.booking_vehicles
  )

  for (const bv of bvList) {
    const veh = unwrapSingleRelation<InvoiceVehicleJoin>(bv.vehicle)
    if (!veh) continue
    const makeModel = [veh.brand, veh.model]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .join(' ')
      .trim()
    const name = makeModel || (typeof veh.vehicle_name === 'string' ? veh.vehicle_name.trim() : '')
    const plate = typeof veh.registration_number === 'string' ? veh.registration_number.trim() : ''
    if (name || plate) {
      return {
        vehicleName: name || 'Assigned Vehicle',
        plateNumber: plate,
      }
    }
  }

  return {
    vehicleName: '',
    plateNumber: '',
  }
}
