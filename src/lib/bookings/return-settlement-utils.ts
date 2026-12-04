export type ReturnChargeType = 'damage' | 'fine' | 'extra_mileage' | 'fuel'

export interface UserDamageDeductionItem {
  charge_type: ReturnChargeType
  damage_description: string
  estimated_cost: number
}

export interface DepositSettlementSummary {
  securityDeposit: number
  totalCharges: number
  deductedFromDeposit: number
  refundableDepositBalance: number
  additionalBalanceDue: number
}

export const RETURN_CHARGE_TYPE_LABELS: Record<ReturnChargeType, string> = {
  damage: 'Damage Repair',
  fine: 'Traffic / Penalty Fine',
  extra_mileage: 'Extra Mileage',
  fuel: 'Fuel Shortage',
}

export function normalizeReturnChargeType(raw: string | null | undefined): ReturnChargeType {
  const val = String(raw || '').toLowerCase()
  if (val === 'damage') return 'damage'
  if (val === 'fine' || val === 'late_return' || val === 'penalty') return 'fine'
  if (val === 'extra_mileage' || val === 'extra_km') return 'extra_mileage'
  if (val === 'fuel' || val === 'fuel_shortage') return 'fuel'
  return 'damage'
}

export function toBookingChargeType(chargeType: ReturnChargeType): string {
  switch (chargeType) {
    case 'extra_mileage':
      return 'extra_km'
    case 'fuel':
      return 'fuel_shortage'
    case 'fine':
      return 'fine'
    case 'damage':
    default:
      return 'damage'
  }
}

export function calculateSecurityDepositSettlement(
  securityDepositInput: number,
  charges: Array<{ estimated_cost?: number | string | null; amount?: number | string | null }>
): DepositSettlementSummary {
  const securityDeposit = Math.max(0, Number(securityDepositInput) || 0)
  const totalCharges = (charges || []).reduce((sum, item) => {
    const raw = item.estimated_cost ?? item.amount ?? 0
    const val = Number(raw)
    return sum + (Number.isFinite(val) && val > 0 ? val : 0)
  }, 0)

  const deductedFromDeposit = Math.min(securityDeposit, totalCharges)
  const refundableDepositBalance = Math.max(0, securityDeposit - totalCharges)
  const additionalBalanceDue = Math.max(0, totalCharges - securityDeposit)

  return {
    securityDeposit,
    totalCharges,
    deductedFromDeposit,
    refundableDepositBalance,
    additionalBalanceDue,
  }
}
