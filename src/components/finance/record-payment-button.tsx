'use client'

import { useState } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getCustomerName, toSafeNumber, unwrapSingleRelation } from '@/lib/utils/relation-utils'
import { NewPaymentModal } from './new-payment-modal'
import {
  PaymentForType,
  PaymentModalAgreementOption,
  PaymentModalBookingOption,
  PaymentModalCustomerOption,
  PaymentModalExtensionOption,
  PaymentModalInvoiceOption,
} from '@/lib/finance/payment-constants'
import type { BusinessDivision, DivisionAccess } from '@/lib/divisions/division-config'

export interface RecordPaymentButtonProps {
  initialCustomers?: PaymentModalCustomerOption[]
  initialInvoices?: PaymentModalInvoiceOption[]
  initialBookings?: PaymentModalBookingOption[]
  initialAgreements?: PaymentModalAgreementOption[]
  initialExtensions?: PaymentModalExtensionOption[]
  defaultExchangeRates?: Record<string, number>
  initialInvoiceId?: string
  initialBookingId?: string
  initialCustomerId?: string
  initialPaymentFor?: PaymentForType
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
  label?: string
  className?: string
}

export function RecordPaymentButton({
  initialCustomers,
  initialInvoices,
  initialBookings,
  initialAgreements,
  initialExtensions,
  defaultExchangeRates,
  initialInvoiceId,
  initialBookingId,
  initialCustomerId,
  initialPaymentFor,
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
  label = '+ Record Payment',
  className,
}: RecordPaymentButtonProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [customers, setCustomers] = useState<PaymentModalCustomerOption[]>(initialCustomers || [])
  const [invoices, setInvoices] = useState<PaymentModalInvoiceOption[]>(initialInvoices || [])
  const [bookings, setBookings] = useState<PaymentModalBookingOption[]>(initialBookings || [])
  const [agreements, setAgreements] = useState<PaymentModalAgreementOption[]>(initialAgreements || [])
  const [extensions, setExtensions] = useState<PaymentModalExtensionOption[]>(initialExtensions || [])
  const [rates, setRates] = useState<Record<string, number> | undefined>(defaultExchangeRates)
  const [loadError, setLoadError] = useState<string | null>(null)

  const handleOpen = async () => {
    setLoadError(null)
    if (initialCustomers !== undefined) {
      setCustomers(initialCustomers)
      setInvoices(initialInvoices || [])
      setBookings(initialBookings || [])
      setAgreements(initialAgreements || [])
      setExtensions(initialExtensions || [])
      setRates(defaultExchangeRates)
      setIsOpen(true)
      return
    }

    setLoadingOptions(true)
    try {
      const supabase = createClient()
      const lockedDiv = divisionAccess !== 'both' ? divisionAccess : null

      let invQ = supabase
        .from('invoices')
        .select('id, business_division, invoice_number, customer_id, booking_id, grand_total, amount_paid, balance_due, status, currency, exchange_rate, customer:customers(full_name)')
        .eq('is_archived', false)
        .neq('status', 'cancelled')
        .gt('balance_due', 0)
        .order('created_at', { ascending: false })
        .limit(200)
      if (lockedDiv) invQ = invQ.eq('business_division', lockedDiv)

      let bkgQ = supabase
        .from('bookings')
        .select('id, business_division, booking_number, customer_id, grand_total, advance_required, advance_paid, balance_due, refundable_deposit, status, currency, exchange_rate, customer:customers(full_name), booking_vehicles(vehicle:vehicles(vehicle_name, registration_number))')
        .eq('is_archived', false)
        .not('status', 'in', '(cancelled,no_show)')
        .order('created_at', { ascending: false })
        .limit(200)
      if (lockedDiv) bkgQ = bkgQ.eq('business_division', lockedDiv)

      let agrQ = supabase
        .from('rental_agreements')
        .select('id, business_division, agreement_number, booking_id, customer_id, status, vehicle_snapshot, customer:customers(full_name)')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(200)
      if (lockedDiv) agrQ = agrQ.eq('business_division', lockedDiv)

      const [custRes, invRes, bkgRes, agrRes, extRes, settingsRes] = await Promise.all([
        supabase
          .from('customers')
          .select('id, full_name, mobile, customer_code, nic')
          .eq('is_archived', false)
          .order('full_name', { ascending: true })
          .limit(300),
        invQ,
        bkgQ,
        agrQ,
        supabase
          .from('agreement_extensions')
          .select('id, extension_number, agreement_type, user_agreement_id, vehicle_reg_no, recipient_name, renewal_amount, currency, extension_duration_label')
          .eq('agreement_type', 'user_agreement')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase.from('company_settings').select('default_exchange_rates').limit(1).maybeSingle(),
      ])

      interface RawInvoiceRow {
        id: string
        business_division?: string | null
        invoice_number: string
        customer_id: string
        booking_id: string | null
        grand_total: number | null
        amount_paid: number | null
        balance_due: number | null
        status: string
        currency: string | null
        exchange_rate: number | null
        customer: unknown
      }

      interface RawBookingRow {
        id: string
        business_division?: string | null
        booking_number: string
        customer_id: string
        grand_total: number | null
        advance_required: number | null
        advance_paid: number | null
        balance_due: number | null
        refundable_deposit: number | null
        status: string
        currency: string | null
        exchange_rate: number | null
        customer: unknown
        booking_vehicles?: Array<{ vehicle?: unknown }> | null
      }

      interface RawAgreementRow {
        id: string
        business_division?: string | null
        agreement_number: string
        booking_id: string | null
        customer_id: string
        status: string
        vehicle_snapshot: { registration_number?: string } | null
        customer: unknown
      }

      const mappedCustomers = (custRes.data || []) as PaymentModalCustomerOption[]
      const mappedInvoices: PaymentModalInvoiceOption[] = ((invRes.data || []) as RawInvoiceRow[]).map((row) => ({
        id: row.id,
        business_division: row.business_division || 'rent_a_car',
        invoice_number: row.invoice_number,
        customer_id: row.customer_id,
        booking_id: row.booking_id,
        grand_total: toSafeNumber(row.grand_total),
        amount_paid: toSafeNumber(row.amount_paid),
        balance_due: toSafeNumber(row.balance_due),
        status: row.status,
        currency: row.currency || 'LKR',
        exchange_rate: toSafeNumber(row.exchange_rate) || 1,
        customer_name: getCustomerName(row.customer, '') || null,
      }))

      const mappedBookings: PaymentModalBookingOption[] = ((bkgRes.data || []) as RawBookingRow[]).map((row) => {
        const bvList = Array.isArray(row.booking_vehicles) ? row.booking_vehicles : []
        const vehObj = unwrapSingleRelation<{ vehicle_name?: string | null; registration_number?: string | null }>(
          bvList[0]?.vehicle
        )
        const vehicleLabel = vehObj
          ? `${vehObj.vehicle_name || ''} (${vehObj.registration_number || ''})`.trim()
          : null
        return {
          id: row.id,
          business_division: row.business_division || 'rent_a_car',
          booking_number: row.booking_number,
          customer_id: row.customer_id,
          grand_total: toSafeNumber(row.grand_total),
          advance_required: toSafeNumber(row.advance_required),
          advance_paid: toSafeNumber(row.advance_paid),
          balance_due: toSafeNumber(row.balance_due),
          refundable_deposit: toSafeNumber(row.refundable_deposit),
          status: row.status,
          currency: row.currency || 'LKR',
          exchange_rate: toSafeNumber(row.exchange_rate) || 1,
          vehicle_label: vehicleLabel,
          customer_name: getCustomerName(row.customer, '') || null,
        }
      })

      const mappedAgreements: PaymentModalAgreementOption[] = ((agrRes.data || []) as RawAgreementRow[]).map(
        (row) => ({
          id: row.id,
          business_division: row.business_division || 'rent_a_car',
          agreement_number: row.agreement_number,
          booking_id: row.booking_id,
          customer_id: row.customer_id,
          status: row.status,
          vehicle_reg_no: row.vehicle_snapshot?.registration_number || null,
          customer_name: getCustomerName(row.customer, '') || null,
        })
      )

      setCustomers(mappedCustomers)
      setInvoices(mappedInvoices)
      setBookings(mappedBookings)
      setAgreements(mappedAgreements)
      setExtensions((extRes.data || []) as PaymentModalExtensionOption[])
      if (settingsRes.data?.default_exchange_rates) {
        setRates(settingsRes.data.default_exchange_rates as Record<string, number>)
      }
      setIsOpen(true)
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load payment records.')
    } finally {
      setLoadingOptions(false)
    }
  }

  return (
    <>
      <div className="inline-flex flex-col items-end">
        <button
          type="button"
          onClick={handleOpen}
          disabled={loadingOptions}
          className={
            className ||
            'px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60'
          }
        >
          {loadingOptions ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          <span>{loadingOptions ? 'Loading...' : label}</span>
        </button>
        {loadError && <span className="text-[10px] text-rose-500 mt-1">{loadError}</span>}
      </div>

      <NewPaymentModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        customers={customers}
        invoices={invoices}
        bookings={bookings}
        agreements={agreements}
        extensions={extensions}
        defaultExchangeRates={rates}
        initialInvoiceId={initialInvoiceId}
        initialBookingId={initialBookingId}
        initialCustomerId={initialCustomerId}
        initialPaymentFor={initialPaymentFor}
        activeDivision={activeDivision}
        divisionAccess={divisionAccess}
      />
    </>
  )
}
