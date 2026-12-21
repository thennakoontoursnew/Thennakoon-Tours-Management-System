export type PaymentForType =
  | 'invoice'
  | 'booking_advance'
  | 'security_deposit'
  | 'agreement_extension'
  | 'extra_charges'
  | 'other'

export type PaymentMethodType =
  | 'cash'
  | 'bank_transfer'
  | 'card'
  | 'online'
  | 'cheque'
  | 'other'

export interface PaymentForMeta {
  value: PaymentForType
  label: string
  shortLabel: string
  description: string
  badgeClass: string
}

export const PAYMENT_FOR_OPTIONS: PaymentForMeta[] = [
  {
    value: 'invoice',
    label: 'Invoice Payment',
    shortLabel: 'Invoice',
    description: 'Settle or partially pay an issued customer invoice and update its balance.',
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
  },
  {
    value: 'booking_advance',
    label: 'Booking Advance / Rental',
    shortLabel: 'Booking Advance',
    description: 'Record an advance deposit or rental collection against a booking.',
    badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
  },
  {
    value: 'security_deposit',
    label: 'Refundable Security Deposit',
    shortLabel: 'Security Deposit',
    description: 'Collect a refundable security deposit linked to a booking or vehicle.',
    badgeClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
  },
  {
    value: 'agreement_extension',
    label: 'Agreement Extension / Renewal',
    shortLabel: 'Extension / Renewal',
    description: 'Record payment for a rental agreement renewal or extension letter.',
    badgeClass: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
  },
  {
    value: 'extra_charges',
    label: 'Extra KM / Other Charges',
    shortLabel: 'Extra Charges',
    description: 'Collect excess mileage, late return, fuel difference, or ancillary fees.',
    badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
  },
  {
    value: 'other',
    label: 'Direct / Other Collection',
    shortLabel: 'Other',
    description: 'General customer receipt with a custom purpose description.',
    badgeClass: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
  },
]

export const PAYMENT_FOR_MAP: Record<PaymentForType, PaymentForMeta> = PAYMENT_FOR_OPTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item
    return acc
  },
  {} as Record<PaymentForType, PaymentForMeta>
)

export const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethodType; label: string }> = [
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card / POS' },
  { value: 'online', label: 'Online / Gateway' },
  { value: 'cheque', label: 'Cheque' },
]

export const SUPPORTED_CURRENCIES = ['LKR', 'USD', 'EUR', 'GBP', 'AUD'] as const

export const DEFAULT_CURRENCY_RATES: Record<string, number> = {
  LKR: 1,
  USD: 300,
  EUR: 325,
  GBP: 380,
  AUD: 195,
}

export interface PaymentModalCustomerOption {
  id: string
  full_name: string
  mobile?: string | null
  customer_code?: string | null
  nic?: string | null
}

export interface PaymentModalInvoiceOption {
  id: string
  business_division?: string | null
  invoice_number: string
  customer_id: string
  booking_id?: string | null
  grand_total: number
  amount_paid: number
  balance_due: number
  status: string
  currency: string
  exchange_rate: number
  customer_name?: string | null
}

export interface PaymentModalBookingOption {
  id: string
  business_division?: string | null
  booking_number: string
  customer_id: string
  grand_total: number
  advance_required: number
  advance_paid: number
  balance_due: number
  refundable_deposit: number
  status: string
  currency: string
  exchange_rate: number
  vehicle_label?: string | null
  customer_name?: string | null
}

export interface PaymentModalAgreementOption {
  id: string
  business_division?: string | null
  agreement_number: string
  booking_id?: string | null
  customer_id: string
  status: string
  vehicle_reg_no?: string | null
  customer_name?: string | null
}

export interface PaymentModalExtensionOption {
  id: string
  extension_number: string
  user_agreement_id?: string | null
  vehicle_reg_no?: string | null
  recipient_name?: string | null
  renewal_amount?: number | null
  currency?: string | null
  extension_duration_label?: string | null
}
