import { COMPANY_CONFIG } from '@/lib/company-config'
import { formatDateOrdinal, formatRentalPeriodOrdinal, normalizeNewlines } from '@/lib/utils/formatters'
import {
  calculateCommercialInvoiceFinancials,
  toSafeNumber,
  unwrapDeductionsRelation,
} from '@/lib/utils/relation-utils'

export type CommercialDocKind = 'quotation' | 'invoice'

export interface CommercialMetadataRow {
  label: string
  value: string
  boldValue?: boolean
}

export interface CommercialLineItemRow {
  index: number
  description: string
  qtyLabel: string
  unitRateFormatted: string
  lineTotalFormatted: string
}

export interface CommercialSummaryRow {
  label: string
  valueFormatted: string
  tone?: 'normal' | 'discount' | 'addition' | 'deposit' | 'paid' | 'net'
}

export interface NormalizedCommercialDocument {
  kind: CommercialDocKind
  bannerTitle: string
  refLabel: string
  refNumber: string
  refDisplay: string
  status?: string | null
  statusLabel?: string | null
  currency: string
  partyHeading: string
  leftRows: CommercialMetadataRow[]
  rightRows: CommercialMetadataRow[]
  tableHeaders: {
    index: string
    description: string
    qty: string
    unitRate: string
    lineTotal: string
  }
  items: CommercialLineItemRow[]
  summaryRows: CommercialSummaryRow[]
  grandTotalLabel: string
  grandTotalFormatted: string
  amountPaidFormatted?: string
  balanceDue?: number
  balanceDueFormatted?: string
  bankDetails: {
    accountName: string
    bankName: string
    accountNumber: string
    swiftCode: string
  }
  specialNotes: string
  importantTerms: string
  preparedBy: {
    name: string
    designation: string
    companyName: string
    signatureUrl: string | null
  }
  companySealUrl: string | null
  letterheadUrl: string
}

function asObj(val: unknown): Record<string, unknown> {
  if (!val) return {}
  if (Array.isArray(val)) {
    return val[0] && typeof val[0] === 'object' ? (val[0] as Record<string, unknown>) : {}
  }
  return typeof val === 'object' ? (val as Record<string, unknown>) : {}
}

function hasMeaningfulValue(val: unknown): boolean {
  if (val === null || val === undefined) return false
  const str = String(val).trim()
  if (!str) return false
  return !['n/a', 'na', '-', 'null', 'undefined', 'none'].includes(str.toLowerCase())
}

function pickStr(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    if (hasMeaningfulValue(c)) {
      return String(c).trim()
    }
  }
  return null
}

function formatMoneyAmount(val: unknown, currency: string = 'LKR'): string {
  const num = Number(val ?? 0)
  const safeNum = Number.isFinite(num) ? num : 0
  return `${currency} ${safeNum.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatNumberPlain(val: unknown): string {
  const num = Number(val ?? 0)
  const safeNum = Number.isFinite(num) ? num : 0
  return safeNum.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function cleanRefDisplay(rawNumber: unknown, fallback: string): { refNumber: string; refDisplay: string } {
  const clean = pickStr(rawNumber) || fallback
  const noHash = clean.replace(/^#+/, '').trim()
  return {
    refNumber: noHash,
    refDisplay: `#${noHash}`,
  }
}

function formatVehicleDisplay(
  vehObj: Record<string, unknown>,
  fallbackName?: unknown,
  fallbackReg?: unknown
): string | null {
  const makeModel =
    [vehObj.brand, vehObj.model]
      .filter((v) => hasMeaningfulValue(v))
      .map((v) => String(v).trim())
      .join(' ') ||
    pickStr(vehObj.vehicle_name, fallbackName)
  const reg = pickStr(vehObj.registration_number, fallbackReg)

  if (makeModel && reg) {
    if (makeModel.toLowerCase().includes(reg.toLowerCase())) {
      return makeModel
    }
    return `${makeModel} (${reg})`
  }
  if (makeModel) return makeModel
  if (reg) return `Vehicle (${reg})`
  return null
}

function formatStatusLabel(status?: string | null): string | null {
  if (!hasMeaningfulValue(status)) return null
  return String(status)
    .trim()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function resolveBankDetails(
  doc: Record<string, unknown>,
  cs: Record<string, unknown>
): NormalizedCommercialDocument['bankDetails'] {
  const csAcc = pickStr(cs.bank_account_number)
  const isLegacyPlaceholder = csAcc === '100-200-300400'
  const csSwift = pickStr(cs.bank_swift_code)
  const isLegacySwift = csSwift === 'NTBKLKLX'

  const docBankName = pickStr(doc.bank_name_snapshot)
  const docBranch = pickStr(doc.bank_branch_snapshot)
  const csBankName = !isLegacyPlaceholder ? pickStr(cs.bank_name) : null
  const csBranch = !isLegacyPlaceholder ? pickStr(cs.bank_branch) : null

  const combinedBank = docBankName
    ? docBranch && !docBankName.toLowerCase().includes(docBranch.toLowerCase())
      ? `${docBankName} (${docBranch})`
      : docBankName
    : csBankName
    ? csBranch && !csBankName.toLowerCase().includes(csBranch.toLowerCase())
      ? `${csBankName} (${csBranch})`
      : csBankName
    : COMPANY_CONFIG.bank.bankName

  return {
    accountName:
      pickStr(doc.bank_account_name_snapshot, !isLegacyPlaceholder ? cs.bank_account_name : null) ||
      COMPANY_CONFIG.bank.accountName,
    bankName: combinedBank,
    accountNumber:
      pickStr(doc.bank_account_number_snapshot, !isLegacyPlaceholder ? csAcc : null) ||
      COMPANY_CONFIG.bank.accountNumber,
    swiftCode:
      pickStr(doc.bank_swift_code_snapshot, !isLegacySwift ? csSwift : null) ||
      COMPANY_CONFIG.bank.swiftCode,
  }
}

function resolveLetterheadUrl(cs: Record<string, unknown>): string {
  const custom = pickStr(cs.letterhead_url, cs.document_letterhead_asset_path)
  if (custom) return custom
  return '/documents/thennakoon-tours-letterhead.png'
}

function resolveLeftPartyRows(
  partyLabel: string,
  primary: Record<string, unknown>,
  fallback: Record<string, unknown>
): CommercialMetadataRow[] {
  const fullName =
    pickStr(primary.full_name, fallback.full_name, primary.company_name, fallback.company_name) ||
    'Valued Customer'
  const companyName = pickStr(primary.company_name, fallback.company_name)
  const displayName =
    companyName && companyName.toLowerCase() !== fullName.toLowerCase()
      ? `${fullName} (${companyName})`
      : fullName

  const mobile = pickStr(
    primary.mobile,
    primary.phone,
    primary.whatsapp,
    fallback.mobile,
    fallback.phone,
    fallback.whatsapp
  )
  const nicOrPassport = pickStr(
    primary.nic,
    primary.passport_number,
    primary.identifier_no,
    fallback.nic,
    fallback.passport_number,
    fallback.identifier_no
  )
  const email = pickStr(primary.email, fallback.email)
  const address = pickStr(
    primary.address,
    primary.address_line_1,
    fallback.address,
    fallback.address_line_1
  )

  const secondaryParts = [nicOrPassport, email].filter(Boolean) as string[]
  const thirdValue =
    secondaryParts.length > 0
      ? secondaryParts.join(' • ')
      : address || 'N/A'

  const rows: CommercialMetadataRow[] = [
    { label: partyLabel, value: displayName, boldValue: true },
    { label: 'Mobile', value: mobile || 'N/A', boldValue: true },
    {
      label: nicOrPassport ? 'NIC / Passport' : email ? 'Email' : 'Address',
      value: thirdValue,
      boldValue: Boolean(nicOrPassport),
    },
  ]

  if (address && thirdValue !== address) {
    rows.push({ label: 'Address', value: address, boldValue: false })
  }

  return rows
}

/**
 * Normalizes a Quotation or Invoice record plus company_settings into a single canonical
 * structure shared by both vector jsPDF exports and HTML Preview / Print views.
 */
export function normalizeCommercialDocument({
  kind,
  record,
  companySettings,
}: {
  kind: CommercialDocKind
  record: Record<string, unknown>
  companySettings?: Record<string, unknown> | null
}): NormalizedCommercialDocument {
  const doc = record || {}
  const cs = asObj(companySettings)
  const currency = pickStr(doc.currency) || 'LKR'
  const customerSnap = asObj(doc.customer_snapshot)
  const customerRel = asObj(doc.customer || doc.lessee_snapshot)
  const vehicleSnap = asObj(doc.rental_vehicle_snapshot)
  const booking = asObj(doc.booking)
  const rawItems = Array.isArray(doc.items) ? (doc.items as Array<Record<string, unknown>>) : []

  // Resolve vehicle display across snapshot, item relation, or booking relation
  const firstItem = rawItems[0] || {}
  const firstItemVeh = asObj(firstItem.vehicle)
  const bookingVehicles = Array.isArray(booking.booking_vehicles)
    ? (booking.booking_vehicles as Array<Record<string, unknown>>)
    : []
  const bookingVeh = asObj(bookingVehicles[0]?.vehicle)

  const vehicleDisplay =
    formatVehicleDisplay(
      vehicleSnap,
      pickStr(vehicleSnap.vehicle_name, doc.vehicle_name, firstItemVeh.vehicle_name, firstItem.vehicle_name_snapshot, bookingVeh.vehicle_name),
      pickStr(vehicleSnap.registration_number, doc.vehicle_registration, firstItemVeh.registration_number, bookingVeh.registration_number)
    ) ||
    formatVehicleDisplay(firstItemVeh, firstItem.vehicle_name_snapshot) ||
    formatVehicleDisplay(bookingVeh)

  const rentalStart = pickStr(
    vehicleSnap.rental_start_date,
    doc.rental_start_date,
    typeof booking.rental_start_at === 'string' ? booking.rental_start_at.slice(0, 10) : null
  )
  const rentalEnd = pickStr(
    vehicleSnap.rental_end_date,
    doc.rental_end_date,
    typeof booking.rental_end_at === 'string' ? booking.rental_end_at.slice(0, 10) : null
  )
  const rentalDays = vehicleSnap.rental_days ?? doc.rental_days ?? booking.rental_days ?? null

  const rentalDaysNum =
    rentalDays !== null && rentalDays !== undefined && rentalDays !== ''
      ? toSafeNumber(rentalDays)
      : undefined

  const rentalPeriodText =
    rentalStart && rentalEnd
      ? formatRentalPeriodOrdinal(rentalStart, rentalEnd, rentalDaysNum)
      : rentalStart
      ? formatDateOrdinal(rentalStart)
      : null

  const destinationText = pickStr(
    doc.destination,
    vehicleSnap.destination,
    doc.rental_purpose,
    doc.purpose,
    booking.destination,
    booking.pickup_location
  )

  const prepProfile = asObj(doc.prepared_by_profile)
  const preparedByName =
    pickStr(doc.prepared_by_name_snapshot, prepProfile.full_name) || 'Rashanthi Gunasekara'
  const preparedByDesignation =
    pickStr(doc.prepared_by_designation_snapshot, prepProfile.designation) || 'Director'
  const companyName = pickStr(doc.company_name_snapshot, cs.company_name) || COMPANY_CONFIG.name
  const prepSignatureUrl = pickStr(prepProfile.signature_url, cs.signature_url)

  const companySealUrl = pickStr(cs.company_seal_url)
  const letterheadUrl = resolveLetterheadUrl(cs)
  const bankDetails = resolveBankDetails(doc, cs)

  if (kind === 'quotation') {
    const { refNumber, refDisplay } = cleanRefDisplay(
      doc.quotation_number,
      doc.id ? `QT-${String(doc.id).slice(0, 5).toUpperCase()}` : 'QT-10001'
    )
    const leftRows = resolveLeftPartyRows('QUOTATION TO', customerRel, customerSnap)

    const qDate = formatDateOrdinal(doc.quotation_date || doc.created_at) || 'N/A'
    const validUntilDate = doc.valid_until ? formatDateOrdinal(doc.valid_until) : null
    const rightRows: CommercialMetadataRow[] = [
      { label: 'Quotation Date', value: qDate, boldValue: true },
    ]
    if (validUntilDate) {
      rightRows.push({ label: 'Valid Until', value: validUntilDate, boldValue: true })
    }
    if (vehicleDisplay) {
      rightRows.push({ label: 'Vehicle', value: vehicleDisplay, boldValue: true })
    }
    if (rentalPeriodText) {
      rightRows.push({ label: 'Rental Period', value: rentalPeriodText, boldValue: true })
    }
    rightRows.push({
      label: 'Destination',
      value: destinationText || 'As requested',
      boldValue: true,
    })

    const items: CommercialLineItemRow[] = rawItems.map((it, idx) => {
      const qty = toSafeNumber(it.number_of_days || it.quantity || 1)
      const rate = toSafeNumber(it.unit_rate ?? it.unit_price)
      const driverCharge = toSafeNumber(it.driver_charge)
      const lineTotal =
        it.line_total !== undefined && it.line_total !== null
          ? toSafeNumber(it.line_total)
          : qty * rate + driverCharge
      const snapName = pickStr(it.vehicle_name_snapshot)
      const baseDesc = pickStr(it.description) || 'Vehicle Rental'
      const fullDesc =
        snapName && !baseDesc.toLowerCase().includes(snapName.toLowerCase())
          ? `${baseDesc} (${snapName})`
          : baseDesc
      const descWithDriver =
        driverCharge > 0
          ? `${fullDesc} [Incl. Driver: ${currency} ${formatNumberPlain(driverCharge)}]`
          : fullDesc

      return {
        index: idx + 1,
        description: descWithDriver,
        qtyLabel: String(qty),
        unitRateFormatted: `${currency} ${formatNumberPlain(rate)}`,
        lineTotalFormatted: `${currency} ${formatNumberPlain(lineTotal)}`,
      }
    })

    const subtotalNum = toSafeNumber(doc.subtotal)
    const discountNum = toSafeNumber(doc.discount_amount)
    const depositNum = toSafeNumber(doc.refundable_deposit)
    const grandTotalNum = toSafeNumber(doc.grand_total)

    const summaryRows: CommercialSummaryRow[] = [
      { label: 'Subtotal', valueFormatted: formatMoneyAmount(subtotalNum, currency), tone: 'normal' },
    ]
    if (discountNum > 0) {
      summaryRows.push({
        label: 'Discount',
        valueFormatted: `- ${formatMoneyAmount(discountNum, currency)}`,
        tone: 'discount',
      })
    }
    if (depositNum > 0) {
      summaryRows.push({
        label: 'Refundable Deposit',
        valueFormatted: `+ ${formatMoneyAmount(depositNum, currency)}`,
        tone: 'deposit',
      })
    }

    const specialNotes = normalizeNewlines(
      pickStr(doc.special_notes, cs.default_special_notes) || COMPANY_CONFIG.defaultInvoiceSpecialNotes
    )
    const importantTerms = normalizeNewlines(
      pickStr(
        doc.important_message,
        doc.terms_and_conditions,
        cs.default_quotation_terms,
        cs.default_invoice_terms
      ) || COMPANY_CONFIG.defaultInvoiceImportantTerms
    )

    return {
      kind: 'quotation',
      bannerTitle: 'OFFICIAL QUOTATION',
      refLabel: 'Quotation No.',
      refNumber,
      refDisplay,
      status: pickStr(doc.status),
      statusLabel: formatStatusLabel(pickStr(doc.status)),
      currency,
      partyHeading: 'QUOTATION TO',
      leftRows,
      rightRows,
      tableHeaders: {
        index: '#',
        description: 'Description',
        qty: 'Days',
        unitRate: `Unit Price (${currency})`,
        lineTotal: `Line Total (${currency})`,
      },
      items,
      summaryRows,
      grandTotalLabel: 'GRAND TOTAL',
      grandTotalFormatted: formatMoneyAmount(grandTotalNum, currency),
      bankDetails,
      specialNotes,
      importantTerms,
      preparedBy: {
        name: preparedByName,
        designation: preparedByDesignation,
        companyName,
        signatureUrl: prepSignatureUrl,
      },
      companySealUrl,
      letterheadUrl,
    }
  }

  // Commercial Invoice Normalization
  const { refNumber, refDisplay } = cleanRefDisplay(
    doc.invoice_number,
    doc.id ? `TT-IN-${String(doc.id).slice(0, 5).toUpperCase()}` : 'TT-IN-10001'
  )
  const leftRows = resolveLeftPartyRows('INVOICE TO', customerSnap, customerRel)

  const invDate = formatDateOrdinal(doc.invoice_date || doc.created_at) || 'N/A'
  const dueDate = formatDateOrdinal(doc.due_date || doc.invoice_date)
  const rightRows: CommercialMetadataRow[] = [
    { label: 'Invoice Date', value: invDate, boldValue: true },
  ]
  if (dueDate) {
    rightRows.push({ label: 'Due Date', value: dueDate, boldValue: true })
  }
  if (vehicleDisplay) {
    rightRows.push({ label: 'Vehicle', value: vehicleDisplay, boldValue: true })
  }
  if (rentalPeriodText) {
    rightRows.push({ label: 'Rental Period', value: rentalPeriodText, boldValue: true })
  }
  if (destinationText) {
    rightRows.push({ label: 'Destination', value: destinationText, boldValue: true })
  } else if (hasMeaningfulValue(booking.booking_number)) {
    rightRows.push({
      label: 'Booking Ref',
      value: `#${String(booking.booking_number).replace(/^#+/, '')}`,
      boldValue: true,
    })
  } else if (hasMeaningfulValue(doc.payment_terms)) {
    rightRows.push({
      label: 'Terms',
      value: String(doc.payment_terms).trim(),
      boldValue: true,
    })
  }

  const items: CommercialLineItemRow[] = rawItems.map((it, idx) => {
    const qty = toSafeNumber(it.quantity || 1)
    const price = toSafeNumber(it.unit_price)
    const lineTotal =
      it.line_total !== undefined && it.line_total !== null
        ? toSafeNumber(it.line_total)
        : qty * price

    return {
      index: idx + 1,
      description: pickStr(it.description) || 'Service Line Item',
      qtyLabel: String(qty),
      unitRateFormatted: `${currency} ${formatNumberPlain(price)}`,
      lineTotalFormatted: `${currency} ${formatNumberPlain(lineTotal)}`,
    }
  })

  const computedItemSubtotal = items.reduce((acc, _, i) => {
    const raw = rawItems[i]
    const qty = toSafeNumber(raw?.quantity || 1)
    const price = toSafeNumber(raw?.unit_price)
    const lt =
      raw?.line_total !== undefined && raw?.line_total !== null
        ? toSafeNumber(raw.line_total)
        : qty * price
    return acc + lt
  }, 0)

  const deductionList = unwrapDeductionsRelation(
    doc.deductions || doc.deduction_items,
    toSafeNumber(doc.total_deductions),
    typeof doc.deduction_description === 'string' ? doc.deduction_description : undefined
  )

  const depositDeductionsList = Array.isArray(doc.deposit_deductions_json)
    ? (doc.deposit_deductions_json as Array<Record<string, unknown>>)
        .map((d) => ({
          charge_type: pickStr(d.charge_type) || 'damage',
          damage_description: pickStr(d.damage_description) || 'Return Charge',
          estimated_cost: Math.max(0, toSafeNumber(d.estimated_cost)),
        }))
        .filter((d) => d.estimated_cost > 0)
    : []

  const explicitDepositDeductionsTotal =
    toSafeNumber(doc.deposit_deductions_total) > 0
      ? toSafeNumber(doc.deposit_deductions_total)
      : depositDeductionsList.reduce((sum, d) => sum + d.estimated_cost, 0)

  const financials = calculateCommercialInvoiceFinancials({
    subtotal: rawItems.length > 0 && computedItemSubtotal > 0 ? computedItemSubtotal : toSafeNumber(doc.subtotal),
    discount_amount: toSafeNumber(doc.discount_amount),
    total_deductions: toSafeNumber(doc.total_deductions),
    deduction_items: deductionList,
    additional_charges: toSafeNumber(doc.additional_charges),
    tax_rate: toSafeNumber(doc.tax_rate),
    refundable_deposit: toSafeNumber(doc.refundable_deposit),
    deposit_deductions_total: explicitDepositDeductionsTotal,
    amount_paid: toSafeNumber(doc.amount_paid),
  })

  const summaryRows: CommercialSummaryRow[] = [
    {
      label: 'Subtotal',
      valueFormatted: formatMoneyAmount(financials.subtotal, currency),
      tone: 'normal',
    },
  ]

  if (financials.discountAmount > 0 || hasMeaningfulValue(doc.discount_description)) {
    const discLabel = hasMeaningfulValue(doc.discount_description)
      ? `Discount (${String(doc.discount_description)})`
      : 'Discount'
    summaryRows.push({
      label: discLabel,
      valueFormatted: `- ${formatMoneyAmount(financials.discountAmount, currency)}`,
      tone: 'discount',
    })
  }

  if (deductionList.length > 1) {
    for (const d of deductionList) {
      summaryRows.push({
        label: `Deduction (${d.description})`,
        valueFormatted: `- ${formatMoneyAmount(d.amount, currency)}`,
        tone: 'discount',
      })
    }
    summaryRows.push({
      label: 'Total Deductions',
      valueFormatted: `- ${formatMoneyAmount(financials.deductions, currency)}`,
      tone: 'discount',
    })
  } else if (financials.deductions > 0) {
    const dedLabel = hasMeaningfulValue(doc.deduction_description)
      ? `Deductions (${String(doc.deduction_description)})`
      : 'Deductions'
    summaryRows.push({
      label: dedLabel,
      valueFormatted: `- ${formatMoneyAmount(financials.deductions, currency)}`,
      tone: 'discount',
    })
  }

  if (financials.additionalCharges > 0) {
    const addLabel = hasMeaningfulValue(doc.additional_charge_description)
      ? `Add. Charges (${String(doc.additional_charge_description)})`
      : 'Additional Charges'
    summaryRows.push({
      label: addLabel,
      valueFormatted: `+ ${formatMoneyAmount(financials.additionalCharges, currency)}`,
      tone: 'addition',
    })
  }

  if (financials.taxAmount > 0) {
    summaryRows.push({
      label: `Tax (${financials.taxRate}%)`,
      valueFormatted: formatMoneyAmount(financials.taxAmount, currency),
      tone: 'normal',
    })
  }

  if (financials.refundableDeposit > 0) {
    summaryRows.push({
      label: 'Security Deposit Held',
      valueFormatted: formatMoneyAmount(financials.refundableDeposit, currency),
      tone: 'deposit',
    })
  }

  if (financials.depositDeductionsTotal > 0) {
    for (const dd of depositDeductionsList) {
      const prefix = dd.charge_type.replace('_', ' ').toUpperCase()
      summaryRows.push({
        label: `${prefix}: ${dd.damage_description}`,
        valueFormatted: formatMoneyAmount(dd.estimated_cost, currency),
        tone: 'discount',
      })
    }
    if (financials.deductedFromDeposit > 0) {
      summaryRows.push({
        label: 'Deducted from Deposit',
        valueFormatted: `- ${formatMoneyAmount(financials.deductedFromDeposit, currency)}`,
        tone: 'discount',
      })
    }
    if (financials.depositExcessDue > 0) {
      summaryRows.push({
        label: 'Excess Return Balance Due',
        valueFormatted: `+ ${formatMoneyAmount(financials.depositExcessDue, currency)}`,
        tone: 'addition',
      })
    } else {
      summaryRows.push({
        label: 'Refundable Deposit Bal.',
        valueFormatted: formatMoneyAmount(financials.depositRefundBalance, currency),
        tone: 'addition',
      })
    }
  }

  const rawSpecialNotes =
    pickStr(doc.special_notes, doc.notes, cs.default_special_notes) ||
    COMPANY_CONFIG.defaultInvoiceSpecialNotes
  const specialNotes = normalizeNewlines(rawSpecialNotes)

  const invTerms = pickStr(doc.terms_and_conditions, doc.important_message) || ''
  const csTerms = pickStr(cs.default_invoice_terms) || ''
  const rawTerms =
    invTerms && !invTerms.includes('Payment due upon receipt')
      ? invTerms
      : csTerms && !csTerms.includes('Payment due upon receipt')
      ? csTerms
      : COMPANY_CONFIG.defaultInvoiceImportantTerms
  const importantTerms = normalizeNewlines(rawTerms)

  return {
    kind: 'invoice',
    bannerTitle: 'COMMERCIAL INVOICE',
    refLabel: 'Invoice No.',
    refNumber,
    refDisplay,
    status: pickStr(doc.status),
    statusLabel: formatStatusLabel(pickStr(doc.status)),
    currency,
    partyHeading: 'INVOICE TO',
    leftRows,
    rightRows,
    tableHeaders: {
      index: '#',
      description: 'Description',
      qty: 'Qty',
      unitRate: `Unit Price (${currency})`,
      lineTotal: `Line Total (${currency})`,
    },
    items,
    summaryRows,
    grandTotalLabel: 'Net Amount',
    grandTotalFormatted: formatMoneyAmount(financials.netAmount, currency),
    amountPaidFormatted: formatMoneyAmount(financials.amountPaid, currency),
    balanceDue: financials.balanceDue,
    balanceDueFormatted: formatMoneyAmount(financials.balanceDue, currency),
    bankDetails,
    specialNotes,
    importantTerms,
    preparedBy: {
      name: preparedByName,
      designation: preparedByDesignation,
      companyName,
      signatureUrl: prepSignatureUrl,
    },
    companySealUrl,
    letterheadUrl,
  }
}
