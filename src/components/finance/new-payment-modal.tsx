'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Download,
  ExternalLink,
  Loader2,
  Search,
  WalletCards,
  X,
} from 'lucide-react'
import { apiRequestJson } from '@/lib/api/client-fetch'
import { downloadReceiptPdfById } from '@/lib/documents/client-document-actions'
import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { SearchableBookingCombobox } from '@/components/shared/searchable-booking-combobox'
import { SearchableAgreementCombobox } from '@/components/shared/searchable-agreement-combobox'
import { toast } from '@/components/ui/app-toast'
import {
  DIVISION_META,
  type BusinessDivision,
  type DivisionAccess,
} from '@/lib/divisions/division-config'
import {
  DEFAULT_CURRENCY_RATES,
  PAYMENT_FOR_MAP,
  PAYMENT_FOR_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  SUPPORTED_CURRENCIES,
  type PaymentForType,
  type PaymentMethodType,
  type PaymentModalAgreementOption,
  type PaymentModalBookingOption,
  type PaymentModalCustomerOption,
  type PaymentModalExtensionOption,
  type PaymentModalInvoiceOption,
} from '@/lib/finance/payment-constants'

export interface NewPaymentModalProps {
  isOpen: boolean
  onClose: () => void
  customers: PaymentModalCustomerOption[]
  invoices: PaymentModalInvoiceOption[]
  bookings: PaymentModalBookingOption[]
  agreements: PaymentModalAgreementOption[]
  extensions: PaymentModalExtensionOption[]
  defaultExchangeRates?: Record<string, number>
  initialInvoiceId?: string
  initialBookingId?: string
  initialCustomerId?: string
  initialPaymentFor?: PaymentForType
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}

export function NewPaymentModal(props: NewPaymentModalProps) {
  if (!props.isOpen) return null
  const formKey = [
    props.initialInvoiceId || '',
    props.initialBookingId || '',
    props.initialCustomerId || '',
    props.initialPaymentFor || 'invoice',
    props.customers.length,
    props.invoices.length,
  ].join('|')

  return <NewPaymentModalForm key={formKey} {...props} />
}

function formatMoney(amount: number, currency: string = 'LKR'): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function NewPaymentModalForm({
  onClose,
  customers,
  invoices,
  bookings,
  agreements,
  extensions,
  defaultExchangeRates,
  initialInvoiceId = '',
  initialBookingId = '',
  initialCustomerId = '',
  initialPaymentFor = 'invoice',
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
}: NewPaymentModalProps) {
  const router = useRouter()
  const rateTable = useMemo(
    () => ({ ...DEFAULT_CURRENCY_RATES, ...(defaultExchangeRates || {}) }),
    [defaultExchangeRates]
  )

  const preselectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === initialInvoiceId) || null,
    [invoices, initialInvoiceId]
  )
  const preselectedBooking = useMemo(
    () => bookings.find((b) => b.id === initialBookingId) || null,
    [bookings, initialBookingId]
  )

  const [customerSearch, setCustomerSearch] = useState('')
  const [customerId, setCustomerId] = useState(
    () => preselectedInvoice?.customer_id || preselectedBooking?.customer_id || initialCustomerId || ''
  )
  const [paymentFor, setPaymentFor] = useState<PaymentForType>(() =>
    preselectedInvoice ? 'invoice' : preselectedBooking ? 'booking_advance' : initialPaymentFor
  )
  const [invoiceId, setInvoiceId] = useState(() => preselectedInvoice?.id || '')
  const [bookingId, setBookingId] = useState(
    () => preselectedBooking?.id || preselectedInvoice?.booking_id || ''
  )
  const [agreementId, setAgreementId] = useState('')
  const [extensionId, setExtensionId] = useState('')
  const [businessDivision, setBusinessDivision] = useState<BusinessDivision>(() => {
    if (divisionAccess === 'rent_a_car' || divisionAccess === 'hiring') return divisionAccess
    if (preselectedInvoice?.business_division === 'hiring') return 'hiring'
    if (preselectedBooking?.business_division === 'hiring') return 'hiring'
    return activeDivision
  })
  const [allocationLabel, setAllocationLabel] = useState(() => {
    if (preselectedInvoice) return `Invoice ${preselectedInvoice.invoice_number}`
    if (preselectedBooking) return `Booking ${preselectedBooking.booking_number} Advance`
    return ''
  })

  const [amount, setAmount] = useState(() => {
    if (preselectedInvoice && preselectedInvoice.balance_due > 0) {
      return String(preselectedInvoice.balance_due)
    }
    if (preselectedBooking) {
      const suggested =
        preselectedBooking.advance_required > preselectedBooking.advance_paid
          ? preselectedBooking.advance_required - preselectedBooking.advance_paid
          : preselectedBooking.balance_due
      return suggested > 0 ? String(suggested) : ''
    }
    return ''
  })

  const [currency, setCurrency] = useState(
    () => preselectedInvoice?.currency || preselectedBooking?.currency || 'LKR'
  )
  const [exchangeRate, setExchangeRate] = useState(() =>
    String(
      preselectedInvoice?.exchange_rate ||
        preselectedBooking?.exchange_rate ||
        rateTable[preselectedInvoice?.currency || preselectedBooking?.currency || 'LKR'] ||
        1
    )
  )
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('bank_transfer')
  const [paymentDate, setPaymentDate] = useState(() => getColomboTodayString())
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes, setNotes] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successResult, setSuccessResult] = useState<{
    paymentNumber?: string | null
    receiptId?: string | null
    receiptNumber?: string | null
    allocationLabel: string
    amount: number
    currency: string
  } | null>(null)

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) =>
      [c.full_name, c.mobile, c.nic, c.customer_code]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    )
  }, [customers, customerSearch])

  const scopedInvoices = useMemo(() => {
    const unpaid = invoices.filter(
      (inv) => inv.status !== 'cancelled' && inv.status !== 'paid' && Number(inv.balance_due) > 0
    )
    if (!customerId) return unpaid
    return unpaid.filter((inv) => inv.customer_id === customerId)
  }, [invoices, customerId])

  const scopedBookings = useMemo(() => {
    const valid = bookings.filter((b) => !['cancelled', 'no_show'].includes(b.status))
    if (!customerId) return valid
    return valid.filter((b) => b.customer_id === customerId)
  }, [bookings, customerId])

  const scopedAgreements = useMemo(() => {
    const valid = agreements.filter((a) => a.status !== 'cancelled')
    if (!customerId) return valid
    return valid.filter((a) => a.customer_id === customerId)
  }, [agreements, customerId])

  const scopedExtensions = useMemo(() => {
    if (!customerId) return extensions
    const customerAgreementIds = new Set(scopedAgreements.map((a) => a.id))
    return extensions.filter(
      (ext) => ext.user_agreement_id && customerAgreementIds.has(ext.user_agreement_id)
    )
  }, [extensions, customerId, scopedAgreements])

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === invoiceId) || null,
    [invoices, invoiceId]
  )

  const applyCurrency = (nextCur: string, customRate?: number) => {
    const curUpper = (nextCur || 'LKR').toUpperCase()
    setCurrency(curUpper)
    const nextRate = customRate && customRate > 0 ? customRate : rateTable[curUpper] || 1
    setExchangeRate(String(nextRate))
  }

  const handleCustomerChange = (nextCustomerId: string) => {
    setErrorMsg(null)
    setCustomerId(nextCustomerId)

    // Clear linked items that belong to a different customer
    if (invoiceId) {
      const inv = invoices.find((i) => i.id === invoiceId)
      if (inv && inv.customer_id !== nextCustomerId) {
        setInvoiceId('')
      }
    }
    if (bookingId) {
      const bk = bookings.find((b) => b.id === bookingId)
      if (bk && bk.customer_id !== nextCustomerId) {
        setBookingId('')
      }
    }
    if (agreementId) {
      const agr = agreements.find((a) => a.id === agreementId)
      if (agr && agr.customer_id !== nextCustomerId) {
        setAgreementId('')
        setExtensionId('')
      }
    }
  }

  const handlePaymentForChange = (nextType: PaymentForType) => {
    setErrorMsg(null)
    setPaymentFor(nextType)

    if (nextType !== 'invoice') {
      setInvoiceId('')
    }
    if (nextType !== 'agreement_extension') {
      setAgreementId('')
      setExtensionId('')
    }

    if (nextType === 'extra_charges') {
      setAllocationLabel('Extra KM / Additional Rental Charges')
    } else if (nextType === 'other') {
      setAllocationLabel('')
    } else if (nextType === 'security_deposit') {
      const bk = bookings.find((b) => b.id === bookingId)
      if (bk) {
        setAllocationLabel(`Refundable Security Deposit — ${bk.booking_number}`)
        if (bk.refundable_deposit > 0) setAmount(String(bk.refundable_deposit))
      } else {
        setAllocationLabel('Refundable Security Deposit')
      }
    } else if (nextType === 'booking_advance') {
      const bk = bookings.find((b) => b.id === bookingId)
      setAllocationLabel(bk ? `Booking ${bk.booking_number} Advance` : '')
    } else {
      setAllocationLabel('')
    }
  }

  const handleSelectInvoice = (nextInvoiceId: string) => {
    setErrorMsg(null)
    setInvoiceId(nextInvoiceId)
    const inv = invoices.find((i) => i.id === nextInvoiceId)
    if (!inv) {
      setAllocationLabel('')
      return
    }
    setCustomerId(inv.customer_id)
    setBookingId(inv.booking_id || '')
    if (inv.business_division === 'hiring' || inv.business_division === 'rent_a_car') {
      setBusinessDivision(inv.business_division)
    }
    setAmount(Number(inv.balance_due) > 0 ? String(inv.balance_due) : '')
    applyCurrency(inv.currency || 'LKR', Number(inv.exchange_rate || 1))
    setAllocationLabel(`Invoice ${inv.invoice_number}`)
  }

  const handleSelectBooking = (nextBookingId: string) => {
    setErrorMsg(null)
    setBookingId(nextBookingId)
    const bk = bookings.find((b) => b.id === nextBookingId)
    if (!bk) {
      if (paymentFor === 'booking_advance') setAllocationLabel('')
      return
    }
    setCustomerId(bk.customer_id)
    if (bk.business_division === 'hiring' || bk.business_division === 'rent_a_car') {
      setBusinessDivision(bk.business_division)
    }
    applyCurrency(bk.currency || 'LKR', Number(bk.exchange_rate || 1))

    if (paymentFor === 'security_deposit') {
      setAllocationLabel(`Refundable Security Deposit — ${bk.booking_number}`)
      if (Number(bk.refundable_deposit) > 0) {
        setAmount(String(bk.refundable_deposit))
      }
    } else if (paymentFor === 'booking_advance') {
      setAllocationLabel(`Booking ${bk.booking_number} Advance`)
      const advanceRemaining = Math.max(0, Number(bk.advance_required || 0) - Number(bk.advance_paid || 0))
      const suggested = advanceRemaining > 0 ? advanceRemaining : Number(bk.balance_due || 0)
      if (suggested > 0) setAmount(String(suggested))
    } else if (paymentFor === 'extra_charges') {
      setAllocationLabel(`Extra KM / Charges — ${bk.booking_number}`)
    }
  }

  const handleSelectExtension = (nextExtensionId: string) => {
    setErrorMsg(null)
    setExtensionId(nextExtensionId)
    const ext = extensions.find((e) => e.id === nextExtensionId)
    if (!ext) return

    const linkedAgr = agreements.find((a) => a.id === ext.user_agreement_id) || null
    if (linkedAgr) {
      setAgreementId(linkedAgr.id)
      setCustomerId(linkedAgr.customer_id)
      if (linkedAgr.booking_id) setBookingId(linkedAgr.booking_id)
    }
    if (ext.renewal_amount && Number(ext.renewal_amount) > 0) {
      setAmount(String(ext.renewal_amount))
    }
    if (ext.currency) {
      applyCurrency(ext.currency)
    }
    setAllocationLabel(
      `Agreement Extension — ${ext.extension_number}${ext.vehicle_reg_no ? ` (${ext.vehicle_reg_no})` : ''}`
    )
  }

  const handleSelectAgreement = (nextAgreementId: string) => {
    setErrorMsg(null)
    setAgreementId(nextAgreementId)
    const agr = agreements.find((a) => a.id === nextAgreementId)
    if (!agr) return
    setCustomerId(agr.customer_id)
    if (agr.booking_id) setBookingId(agr.booking_id)
    if (!extensionId) {
      setAllocationLabel(
        `Agreement Renewal — ${agr.agreement_number}${agr.vehicle_reg_no ? ` (${agr.vehicle_reg_no})` : ''}`
      )
    }
  }

  const parsedAmount = Number(amount)
  const parsedRate = Number(exchangeRate) || 1
  const lkrEquivalent =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount * parsedRate : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setErrorMsg(null)

    if (!customerId) {
      setErrorMsg('Please select a Customer (or select an Invoice / Booking linked to a customer).')
      return
    }
    if (paymentFor === 'invoice' && !invoiceId) {
      setErrorMsg('Please select an unpaid or partially paid Invoice to allocate this payment.')
      return
    }
    if ((paymentFor === 'booking_advance' || paymentFor === 'security_deposit') && !bookingId) {
      setErrorMsg(`Please select a Booking for this ${PAYMENT_FOR_MAP[paymentFor].label}.`)
      return
    }
    if ((paymentFor === 'extra_charges' || paymentFor === 'other') && !allocationLabel.trim()) {
      setErrorMsg('Please enter a clear Payment Purpose / Allocation description.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Please enter a valid payment amount greater than 0.')
      return
    }
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setErrorMsg('Exchange rate must be greater than 0.')
      return
    }
    if (
      paymentFor === 'invoice' &&
      selectedInvoice &&
      currency === (selectedInvoice.currency || 'LKR').toUpperCase() &&
      parsedAmount > Number(selectedInvoice.balance_due) + 0.01
    ) {
      setErrorMsg(
        `Payment amount (${formatMoney(parsedAmount, currency)}) exceeds remaining balance due (${formatMoney(
          selectedInvoice.balance_due,
          selectedInvoice.currency
        )}).`
      )
      return
    }

    setSubmitting(true)
    try {
      const result = await apiRequestJson<{
        paymentId?: string
        paymentNumber?: string
        receiptId?: string
        receiptNumber?: string
      }>('/api/payments', 'POST', {
        business_division: businessDivision,
        customer_id: customerId,
        invoice_id: paymentFor === 'invoice' || invoiceId ? invoiceId || null : null,
        booking_id: bookingId || null,
        agreement_id: agreementId || null,
        extension_id: extensionId || null,
        payment_for: paymentFor,
        allocation_label:
          allocationLabel.trim() || PAYMENT_FOR_MAP[paymentFor]?.label || 'Direct Payment',
        amount: parsedAmount,
        currency,
        exchange_rate: parsedRate,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        reference_number: referenceNumber.trim() || null,
        notes: notes.trim() || null,
        status: 'completed',
      })

      if (!result.success) {
        const msg = result.error || 'Failed to record payment. Please check all fields and retry.'
        setErrorMsg(msg)
        toast.error(msg)
        return
      }

      toast.success(
        result.receiptNumber
          ? `Payment saved & receipt ${result.receiptNumber} issued.`
          : 'Payment recorded successfully.'
      )
      setSuccessResult({
        paymentNumber: result.paymentNumber,
        receiptId: result.receiptId,
        receiptNumber: result.receiptNumber,
        allocationLabel:
          allocationLabel.trim() || PAYMENT_FOR_MAP[paymentFor]?.label || 'Direct Payment',
        amount: parsedAmount,
        currency,
      })
      router.refresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while saving payment.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-6">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500">
              <DollarSign size={20} />
            </div>
            <div>
              <h2 className="font-black text-slate-900 dark:text-white text-base">
                Record Payment & Issue Receipt
              </h2>
              <p className="text-[11px] text-slate-500">
                Allocate collection to Invoice, Booking, Security Deposit, or Extension & auto-sync balances.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Success View */}
        {successResult ? (
          <div className="p-6 space-y-5">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-black text-emerald-700 dark:text-emerald-300 text-sm">
                  Payment Recorded & Receipt Generated!
                </p>
                <p className="text-slate-700 dark:text-slate-300">
                  Recorded{' '}
                  <strong className="font-mono">
                    {formatMoney(successResult.amount, successResult.currency)}
                  </strong>{' '}
                  for <strong>{successResult.allocationLabel}</strong>.
                </p>
                <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  {successResult.paymentNumber && (
                    <span>Payment #: <strong>{successResult.paymentNumber}</strong></span>
                  )}
                  {successResult.receiptNumber && (
                    <span>Receipt #: <strong>{successResult.receiptNumber}</strong></span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {successResult.receiptId && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!successResult.receiptId) return
                      try {
                        const { filename } = await downloadReceiptPdfById(successResult.receiptId)
                        toast.success(`Downloaded ${filename}`)
                      } catch (err: unknown) {
                        toast.error(
                          err instanceof Error ? err.message : 'Failed to download receipt PDF.'
                        )
                      }
                    }}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Download Receipt PDF</span>
                  </button>
                  <Link
                    href={`/dashboard/receipts/${successResult.receiptId}/preview`}
                    className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs"
                  >
                    <WalletCards size={14} />
                    <span>View / Print Receipt PDF</span>
                    <ExternalLink size={12} />
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-900 dark:bg-slate-800 text-white font-bold rounded-xl text-xs hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs max-h-[82vh] overflow-y-auto">
            {/* Inline Validation / Error Banner */}
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-start gap-2.5 text-xs">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span className="font-semibold">{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Business Division Account
                </span>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {DIVISION_META[businessDivision].label}
                  {invoiceId || bookingId ? ' (Inherited from linked record)' : ''}
                </span>
              </div>
              {divisionAccess === 'both' && !invoiceId && !bookingId ? (
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                  {(['rent_a_car', 'hiring'] as const).map((divKey) => (
                    <button
                      key={divKey}
                      type="button"
                      onClick={() => setBusinessDivision(divKey)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                        businessDivision === divKey
                          ? divKey === 'hiring'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-amber-400 text-slate-950 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {DIVISION_META[divKey].shortLabel}
                    </button>
                  ))}
                </div>
              ) : (
                <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold border ${DIVISION_META[businessDivision].badgeClasses}`}>
                  {DIVISION_META[businessDivision].shortLabel}
                </span>
              )}
            </div>

            {/* STEP 1: Select Customer */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Step 1 — Select Customer <span className="text-rose-500">*</span>
                </label>
                <span className="text-[10px] text-slate-400">
                  Or pick an Invoice/Booking below to auto-select
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Filter customer name / phone / NIC..."
                    className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <select
                  value={customerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- All Customers ({filteredCustomers.length}) --</option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                      {c.mobile ? ` (${c.mobile})` : ''}
                      {c.customer_code ? ` [${c.customer_code}]` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* STEP 2: Payment For (Allocation Selector) */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Step 2 — Payment For (Allocation) <span className="text-rose-500">*</span>
                </label>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {PAYMENT_FOR_MAP[paymentFor]?.description}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PAYMENT_FOR_OPTIONS.map((opt) => {
                  const active = paymentFor === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handlePaymentForChange(opt.value)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="font-bold text-[11px]">{opt.label}</div>
                    </button>
                  )
                })}
              </div>

              {/* Dynamic Link Selectors based on paymentFor */}
              {paymentFor === 'invoice' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Select Unpaid / Partially Paid Invoice <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={invoiceId}
                    onChange={(e) => handleSelectInvoice(e.target.value)}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">
                      {scopedInvoices.length > 0
                        ? `-- Select Invoice (${scopedInvoices.length} with balance due) --`
                        : '-- No unpaid invoices found for selected customer --'}
                    </option>
                    {scopedInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoice_number} • Due: {formatMoney(inv.balance_due, inv.currency)}
                        {inv.customer_name && !customerId ? ` • ${inv.customer_name}` : ''}
                        {` [${inv.status.toUpperCase()}]`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(paymentFor === 'booking_advance' || paymentFor === 'security_deposit') && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Select Booking {paymentFor === 'security_deposit' ? '(Vehicle / Rental)' : ''}{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <SearchableBookingCombobox
                    bookings={scopedBookings}
                    value={bookingId}
                    onChange={handleSelectBooking}
                    placeholder="Search booking #, customer name, or vehicle..."
                    triggerPlaceholder={
                      scopedBookings.length > 0
                        ? `-- Select Booking (${scopedBookings.length} available) --`
                        : '-- No active bookings found for selected customer --'
                    }
                    emptyOptionLabel="-- Clear Booking Selection --"
                  />
                </div>
              )}

              {paymentFor === 'agreement_extension' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Extension Letter (Optional)
                    </label>
                    <select
                      value={extensionId}
                      onChange={(e) => handleSelectExtension(e.target.value)}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- Select Extension Letter ({scopedExtensions.length}) --</option>
                      {scopedExtensions.map((ext) => (
                        <option key={ext.id} value={ext.id}>
                          {ext.extension_number}
                          {ext.vehicle_reg_no ? ` (${ext.vehicle_reg_no})` : ''}
                          {ext.renewal_amount
                            ? ` • ${ext.currency || 'LKR'} ${Number(ext.renewal_amount).toLocaleString()}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Rental Agreement Link
                    </label>
                    <SearchableAgreementCombobox
                      agreements={scopedAgreements}
                      value={agreementId}
                      onChange={handleSelectAgreement}
                      placeholder="Search AGR #, customer, or Reg No..."
                      triggerPlaceholder={`-- Select Agreement (${scopedAgreements.length}) --`}
                      emptyOptionLabel="-- Clear Agreement Selection --"
                    />
                  </div>
                </div>
              )}

              {(paymentFor === 'extra_charges' || paymentFor === 'other') && scopedBookings.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Link to Booking (Optional)
                  </label>
                  <SearchableBookingCombobox
                    bookings={scopedBookings}
                    value={bookingId}
                    onChange={handleSelectBooking}
                    placeholder="Search booking #, customer name, or vehicle..."
                    triggerPlaceholder="-- Optional Booking Reference --"
                    emptyOptionLabel="-- Clear Booking Selection --"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Allocation / Payment Description {(paymentFor === 'extra_charges' || paymentFor === 'other') && <span className="text-rose-500">*</span>}
                </label>
                <input
                  type="text"
                  value={allocationLabel}
                  onChange={(e) => setAllocationLabel(e.target.value)}
                  placeholder="e.g. Invoice INV-2026-00012 or Extra KM Charges (150 km)"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* STEP 3: Payment Details */}
            <div className="space-y-3">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Step 3 — Payment Details
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Amount ({currency}) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-black text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => applyCurrency(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {currency !== 'LKR' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <div>
                    <label className="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1">
                      Exchange Rate (1 {currency} = LKR)
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(e.target.value)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-amber-500/30 rounded-lg font-mono font-bold text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="flex flex-col justify-center">
                    <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                      LKR Ledger Equivalent
                    </span>
                    <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                      LKR {lkrEquivalent.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Payment Method <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-xs text-slate-900 dark:text-white"
                  >
                    {PAYMENT_METHOD_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Payment Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Reference / Slip No
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="e.g. SLIP-882910"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Notes / Bank Branch Remarks
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional details about bank deposit, payer name, or settlement terms..."
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Recording...</span>
                  </>
                ) : (
                  <>
                    <CreditCard size={14} />
                    <span>Record Payment & Generate Receipt</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
