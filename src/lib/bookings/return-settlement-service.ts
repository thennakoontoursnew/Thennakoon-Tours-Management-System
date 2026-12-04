import type { SupabaseClient } from '@supabase/supabase-js'
import {
  calculateCommercialInvoiceFinancials,
  unwrapDeductionsRelation,
} from '@/lib/utils/relation-utils'
import {
  calculateSecurityDepositSettlement,
  normalizeReturnChargeType,
  toBookingChargeType,
  type UserDamageDeductionItem,
} from '@/lib/bookings/return-settlement-utils'

export async function recordReturnDeductionsAndSyncSettlement(
  supabase: SupabaseClient,
  params: {
    bookingId: string
    vehicleId?: string | null
    inspectionId?: string | null
    items: UserDamageDeductionItem[]
    userId?: string | null
  }
) {
  const cleanItems = (params.items || [])
    .map((it) => ({
      charge_type: normalizeReturnChargeType(it.charge_type),
      damage_description: String(it.damage_description || '').trim(),
      estimated_cost: Math.max(0, Number(it.estimated_cost) || 0),
    }))
    .filter((it) => it.damage_description.length > 0 && it.estimated_cost > 0)

  if (cleanItems.length > 0) {
    const chargeRows = cleanItems.map((it) => ({
      booking_id: params.bookingId,
      charge_type: toBookingChargeType(it.charge_type),
      description: it.damage_description,
      quantity: 1,
      unit_amount: it.estimated_cost,
      amount: it.estimated_cost,
      status: 'pending',
      created_by: params.userId || null,
    }))
    await supabase.from('booking_charges').insert(chargeRows)

    const damageItems = cleanItems.filter((it) => it.charge_type === 'damage')
    if (damageItems.length > 0 && params.vehicleId) {
      const year = new Date().getFullYear()
      const dmgRows = damageItems.map((d, idx) => ({
        damage_number: `DMG-${year}-${Math.floor(100000 + Math.random() * 900000)}-${idx + 1}`,
        vehicle_id: params.vehicleId,
        inspection_id: params.inspectionId || null,
        booking_id: params.bookingId,
        damage_type: 'return_inspection_damage',
        location: 'Return Inspection',
        severity: d.estimated_cost >= 25000 ? 'major' : 'moderate',
        description: d.damage_description,
        estimated_cost: d.estimated_cost,
        responsibility: 'customer',
        status: 'reported',
        reported_at: new Date().toISOString(),
        created_by: params.userId || null,
      }))
      await supabase.from('vehicle_damage_records').insert(dmgRows)
    }
  }

  return await syncBookingReturnSettlementToInvoice(supabase, params.bookingId, params.userId || null)
}

export async function syncBookingReturnSettlementToInvoice(
  supabase: SupabaseClient,
  bookingId: string,
  userId?: string | null
) {
  const [{ data: booking }, { data: bookingCharges }, { data: activeInvoice }] = await Promise.all([
    supabase
      .from('bookings')
      .select('id, refundable_deposit, subtotal, discount_amount, tax_amount, grand_total, advance_paid')
      .eq('id', bookingId)
      .maybeSingle(),
    supabase
      .from('booking_charges')
      .select('id, charge_type, description, amount, status')
      .eq('booking_id', bookingId)
      .neq('status', 'waived')
      .order('created_at', { ascending: true }),
    supabase
      .from('invoices')
      .select('*, items:invoice_items(*), deductions:invoice_deductions(*)')
      .eq('booking_id', bookingId)
      .neq('status', 'cancelled')
      .neq('status', 'void')
      .maybeSingle(),
  ])

  if (!booking) return null

  const normalizedCharges: UserDamageDeductionItem[] = (bookingCharges || []).map((c) => ({
    charge_type: normalizeReturnChargeType(c.charge_type),
    damage_description: String(c.description || 'Return Charge'),
    estimated_cost: Math.max(0, Number(c.amount) || 0),
  }))

  const bookingDeposit = Number(activeInvoice?.refundable_deposit ?? booking.refundable_deposit ?? 0)
  const settlement = calculateSecurityDepositSettlement(bookingDeposit, normalizedCharges)

  await supabase
    .from('bookings')
    .update({
      user_deductions_total: settlement.totalCharges,
      deposit_refund_balance: settlement.refundableDepositBalance,
      additional_settlement_due: settlement.additionalBalanceDue,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  await supabase
    .from('booking_return_checks')
    .update({
      damage_charges_json: normalizedCharges,
      total_return_charges: settlement.totalCharges,
      deposit_refund_due: settlement.refundableDepositBalance,
      additional_balance_due: settlement.additionalBalanceDue,
      updated_at: new Date().toISOString(),
    })
    .eq('booking_id', bookingId)

  if (activeInvoice) {
    const rawItems = Array.isArray(activeInvoice.items) ? activeInvoice.items : []
    const itemSubtotal = rawItems.reduce(
      (sum: number, it: Record<string, unknown>) =>
        sum + Number(it.line_total ?? Number(it.quantity || 1) * Number(it.unit_price || 0)),
      0
    )
    const deductionItems = unwrapDeductionsRelation(
      activeInvoice.deductions,
      Number(activeInvoice.total_deductions || 0),
      activeInvoice.deduction_description
    )

    const financials = calculateCommercialInvoiceFinancials({
      subtotal: itemSubtotal > 0 ? itemSubtotal : Number(activeInvoice.subtotal || 0),
      discount_amount: Number(activeInvoice.discount_amount || 0),
      total_deductions: Number(activeInvoice.total_deductions || 0),
      deduction_items: deductionItems,
      additional_charges: Number(activeInvoice.additional_charges || 0),
      tax_rate: Number(activeInvoice.tax_rate || 0),
      refundable_deposit: Number(activeInvoice.refundable_deposit ?? booking.refundable_deposit ?? 0),
      deposit_deductions_total: settlement.totalCharges,
      amount_paid: Number(activeInvoice.amount_paid || 0),
    })

    await supabase
      .from('invoices')
      .update({
        deposit_deductions_json: normalizedCharges,
        deposit_deductions_total: financials.depositDeductionsTotal,
        deposit_refund_balance: financials.depositRefundBalance,
        deposit_excess_due: financials.depositExcessDue,
        grand_total: financials.netAmount,
        balance_due: financials.balanceDue,
        updated_by: userId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', activeInvoice.id)
  }

  return settlement
}
