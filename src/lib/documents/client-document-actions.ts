'use client'

import { createClient } from '@/lib/supabase/client'
import { generateInvoicePDF } from '@/lib/documents/invoice-pdf'
import { generateReceiptPDF } from '@/lib/documents/receipt-pdf'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'

export interface FullInvoiceItemRecord {
  id?: string
  description?: string | null
  quantity?: number | null
  unit_price?: number | null
  line_total?: number | null
  display_order?: number | null
}

export interface FullInvoiceDeductionRecord {
  id?: string
  description?: string | null
  amount?: number | null
  sort_order?: number | null
}

export interface FullInvoicePaymentRecord {
  id: string
  payment_number?: string | null
  amount?: number | null
  currency?: string | null
  payment_method?: string | null
  payment_date?: string | null
  reference_number?: string | null
  receipt?:
    | Array<{ id?: string | null; receipt_number?: string | null }>
    | { id?: string | null; receipt_number?: string | null }
    | null
}

export interface FullInvoiceBundle {
  invoice: Record<string, unknown> & {
    id: string
    invoice_number?: string | null
    invoice_date?: string | null
    due_date?: string | null
    payment_terms?: string | null
    currency?: string | null
    exchange_rate?: number | null
    subtotal?: number | null
    discount_amount?: number | null
    discount_description?: string | null
    total_deductions?: number | null
    deduction_description?: string | null
    additional_charges?: number | null
    additional_charge_description?: string | null
    tax_rate?: number | null
    tax_amount?: number | null
    refundable_deposit?: number | null
    grand_total?: number | null
    amount_paid?: number | null
    balance_due?: number | null
    status?: string | null
    notes?: string | null
    special_notes?: string | null
    terms_and_conditions?: string | null
    important_message?: string | null
    prepared_by_name_snapshot?: string | null
    prepared_by_designation_snapshot?: string | null
    customer_snapshot?: Record<string, unknown> | null
    rental_vehicle_snapshot?: Record<string, unknown> | null
    customer?: Record<string, unknown> | null
    booking?: Record<string, unknown> | null
    items: FullInvoiceItemRecord[]
    deductions: FullInvoiceDeductionRecord[]
    payments: FullInvoicePaymentRecord[]
    prepared_by_profile?: Record<string, unknown> | null
  }
  companySettings: Record<string, unknown> | null
}

function getReceiptFilename(receipt: { id: string; receipt_number?: string | null }): string {
  const raw = receipt.receipt_number ? String(receipt.receipt_number).trim().toUpperCase() : ''
  if (raw) {
    const digitsMatch = raw.match(/(\d+)/g)
    if (digitsMatch && digitsMatch.length > 0) {
      return `CR-${digitsMatch[digitsMatch.length - 1]}.pdf`
    }
    return `CR-${raw.replace(/^(RCT|RECEIPT|CR)-?/i, '')}.pdf`
  }
  return `CR-${receipt.id.slice(0, 5).toUpperCase()}.pdf`
}

/**
 * Fetches an invoice with all relational items, deductions, customer, booking/vehicle,
 * payment/receipt history, and company settings for quick preview and commercial PDF generation.
 */
export async function fetchFullInvoiceForPdf(invoiceId: string): Promise<FullInvoiceBundle> {
  const supabase = createClient()

  const { data: inv, error: invErr } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', invoiceId)
    .maybeSingle()

  if (invErr || !inv) {
    throw new Error(invErr?.message || 'Invoice record could not be loaded.')
  }

  const [customerRes, itemsRes, deductionsRes, paymentsRes, bookingRes, settingsRes, profileRes] =
    await Promise.all([
      inv.customer_id
        ? supabase.from('customers').select('*').eq('id', inv.customer_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('invoice_items')
        .select('*')
        .eq('invoice_id', invoiceId)
        .order('display_order', { ascending: true }),
      supabase
        .from('invoice_deductions')
        .select('*')
        .eq('invoice_id', invoiceId)
        .order('sort_order', { ascending: true }),
      supabase
        .from('payments')
        .select('id, payment_number, amount, currency, payment_method, payment_date, reference_number, receipt:receipts(id, receipt_number)')
        .eq('invoice_id', invoiceId)
        .eq('status', 'completed')
        .order('payment_date', { ascending: false }),
      inv.booking_id
        ? supabase
            .from('bookings')
            .select('*, booking_vehicles(vehicle:vehicles(brand, model, vehicle_name, registration_number))')
            .eq('id', inv.booking_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from('company_settings').select('*').limit(1).maybeSingle(),
      inv.prepared_by
        ? supabase.from('profiles').select('full_name, designation, signature_url').eq('id', inv.prepared_by).maybeSingle()
        : Promise.resolve({ data: null }),
    ])

  // Populate rental_vehicle_snapshot fallback from linked booking vehicle if snapshot is absent
  let rentalVehicleSnap =
    inv.rental_vehicle_snapshot && typeof inv.rental_vehicle_snapshot === 'object'
      ? (inv.rental_vehicle_snapshot as Record<string, unknown>)
      : null

  if (!rentalVehicleSnap && bookingRes.data) {
    const bk = bookingRes.data as Record<string, unknown>
    const bvList = Array.isArray(bk.booking_vehicles) ? bk.booking_vehicles : []
    const firstBv = bvList[0] as Record<string, unknown> | undefined
    const rawVehicle = firstBv?.vehicle
    const vehObj = Array.isArray(rawVehicle)
      ? (rawVehicle[0] as Record<string, unknown> | undefined)
      : (rawVehicle as Record<string, unknown> | undefined)
    const bkDest =
      typeof bk.destination === 'string' && bk.destination.trim()
        ? bk.destination.trim()
        : typeof bk.pickup_location === 'string' && bk.pickup_location.trim()
        ? bk.pickup_location.trim()
        : null
    if (vehObj || bkDest) {
      const makeModel = vehObj
        ? [vehObj.brand, vehObj.model].filter((v) => typeof v === 'string' && v.trim()).join(' ') ||
          (typeof vehObj.vehicle_name === 'string' ? vehObj.vehicle_name : '')
        : ''
      rentalVehicleSnap = {
        vehicle_name: makeModel || null,
        registration_number:
          typeof vehObj?.registration_number === 'string' ? vehObj.registration_number : null,
        rental_start_date:
          typeof bk.rental_start_at === 'string' ? bk.rental_start_at.slice(0, 10) : null,
        rental_end_date:
          typeof bk.rental_end_at === 'string' ? bk.rental_end_at.slice(0, 10) : null,
        destination: bkDest,
      }
    }
  } else if (rentalVehicleSnap && !rentalVehicleSnap.destination && bookingRes.data) {
    const bk = bookingRes.data as Record<string, unknown>
    const bkDest =
      typeof bk.destination === 'string' && bk.destination.trim()
        ? bk.destination.trim()
        : typeof bk.pickup_location === 'string' && bk.pickup_location.trim()
        ? bk.pickup_location.trim()
        : null
    if (bkDest) {
      rentalVehicleSnap = { ...rentalVehicleSnap, destination: bkDest }
    }
  }

  return {
    invoice: {
      ...(inv as Record<string, unknown>),
      id: inv.id,
      customer: (customerRes.data as Record<string, unknown> | null) || null,
      booking: (bookingRes.data as Record<string, unknown> | null) || null,
      rental_vehicle_snapshot: rentalVehicleSnap,
      items: (itemsRes.data as FullInvoiceItemRecord[]) || [],
      deductions: (deductionsRes.data as FullInvoiceDeductionRecord[]) || [],
      payments: (paymentsRes.data as FullInvoicePaymentRecord[]) || [],
      prepared_by_profile: (profileRes.data as Record<string, unknown> | null) || null,
    },
    companySettings: (settingsRes.data as Record<string, unknown> | null) || null,
  }
}

export interface FullQuotationBundle {
  quotation: Record<string, unknown> & {
    id: string
    quotation_number?: string | null
    quotation_date?: string | null
    valid_until?: string | null
    rental_start_date?: string | null
    rental_end_date?: string | null
    destination?: string | null
    currency?: string | null
    subtotal?: number | null
    discount_amount?: number | null
    refundable_deposit?: number | null
    grand_total?: number | null
    status?: string | null
    special_notes?: string | null
    important_message?: string | null
    terms_and_conditions?: string | null
    prepared_by_name_snapshot?: string | null
    prepared_by_designation_snapshot?: string | null
    company_name_snapshot?: string | null
    customer?: Record<string, unknown> | null
    items: Array<Record<string, unknown>>
    prepared_by_profile?: Record<string, unknown> | null
  }
  companySettings: Record<string, unknown> | null
}

/**
 * Fetches a quotation with relational customer, vehicle-joined line items,
 * creator profile (signature/name), and company settings for preview & PDF generation.
 */
export async function fetchFullQuotationForPdf(quotationId: string): Promise<FullQuotationBundle> {
  const supabase = createClient()

  const { data: q, error: qErr } = await supabase
    .from('quotations')
    .select('*, customer:customers(*), items:quotation_items(*, vehicle:vehicles(brand, model, vehicle_name, registration_number))')
    .eq('id', quotationId)
    .maybeSingle()

  if (qErr || !q) {
    throw new Error(qErr?.message || 'Quotation record could not be loaded.')
  }

  const [settingsRes, profileRes] = await Promise.all([
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
    q.prepared_by
      ? supabase
          .from('profiles')
          .select('full_name, designation, signature_url')
          .eq('id', q.prepared_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  return {
    quotation: {
      ...(q as Record<string, unknown>),
      id: q.id,
      customer: (q.customer as Record<string, unknown> | null) || null,
      items: Array.isArray(q.items) ? (q.items as Array<Record<string, unknown>>) : [],
      prepared_by_profile: (profileRes.data as Record<string, unknown> | null) || null,
    },
    companySettings: (settingsRes.data as Record<string, unknown> | null) || null,
  }
}

/**
 * Generates and downloads an official Commercial Invoice PDF directly from its invoice ID.
 */
export async function downloadCommercialInvoicePdfById(
  invoiceId: string,
  prefetched?: FullInvoiceBundle
): Promise<{ filename: string }> {
  const bundle = prefetched || (await fetchFullInvoiceForPdf(invoiceId))
  const cleanNum = bundle.invoice.invoice_number || `INVOICE-${invoiceId.slice(0, 8)}`
  const filename = `${cleanNum}.pdf`
  const pdfDoc = await generateInvoicePDF(bundle.invoice, bundle.companySettings || undefined)
  pdfDoc.save(filename)
  archiveJsPdfInBackground(pdfDoc, {
    filename: buildPcloudPdfFilename('Invoice', cleanNum, invoiceId),
    category: 'Invoices',
    businessDivision:
      (bundle.invoice as { business_division?: string | null }).business_division || 'rent_a_car',
    logDownload: true,
    entityId: invoiceId,
    referenceCode: cleanNum,
  })
  return { filename }
}

/**
 * Fetches full relational receipt context and immediately downloads the official Receipt PDF.
 */
export async function downloadReceiptPdfById(receiptId: string): Promise<{ filename: string }> {
  const supabase = createClient()
  const { data: r, error: rErr } = await supabase
    .from('receipts')
    .select('*')
    .eq('id', receiptId)
    .maybeSingle()

  if (rErr || !r) {
    throw new Error(rErr?.message || 'Receipt record could not be loaded.')
  }

  const [customerRes, invoiceRes, paymentRes, settingsRes] = await Promise.all([
    r.customer_id
      ? supabase.from('customers').select('*').eq('id', r.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    r.invoice_id
      ? supabase.from('invoices').select('*').eq('id', r.invoice_id).maybeSingle()
      : Promise.resolve({ data: null }),
    r.payment_id
      ? supabase.from('payments').select('*').eq('id', r.payment_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
  ])

  let booking: Record<string, unknown> | null = null
  let vehicle: { make: string; model: string; registration_number: string } | null = null
  const targetBookingId =
    r.booking_id || ((invoiceRes.data as Record<string, unknown> | null)?.booking_id as string | null) || null

  if (targetBookingId) {
    const { data: bk } = await supabase
      .from('bookings')
      .select('*, booking_vehicles(vehicle:vehicles(brand, model, vehicle_name, registration_number))')
      .eq('id', targetBookingId)
      .maybeSingle()
    booking = (bk as Record<string, unknown> | null) || null
    const bvList = Array.isArray(bk?.booking_vehicles) ? bk.booking_vehicles : []
    const rawVeh = bvList[0]?.vehicle
    const vehObj = Array.isArray(rawVeh) ? rawVeh[0] : rawVeh
    if (vehObj) {
      vehicle = {
        make: vehObj.brand || '',
        model: vehObj.model || vehObj.vehicle_name || '',
        registration_number: vehObj.registration_number || '',
      }
    }
  }

  const settings = (settingsRes.data as Record<string, unknown> | null) || null
  const payment = (paymentRes.data as Record<string, unknown> | null) || null
  const invoice = (invoiceRes.data as Record<string, unknown> | null) || null

  const fullReceiptData = {
    ...r,
    customer: customerRes.data || null,
    invoice,
    booking,
    vehicle,
    payment,
    payment_reason:
      r.payment_reason ||
      (payment?.allocation_label as string | null) ||
      r.notes ||
      undefined,
    currency:
      r.currency ||
      (payment?.currency as string | null) ||
      (invoice?.currency as string | null) ||
      'LKR',
    terms_and_conditions:
      r.terms_and_conditions ||
      (settings?.receipt_terms as string | null) ||
      '1. The Advance payment made is non-refundable, even if the vehicle is not collected.\n2. The full balance payment must be settled on the date of vehicle collection.',
  }

  const filename = getReceiptFilename({
    id: String(r.id),
    receipt_number: typeof r.receipt_number === 'string' ? r.receipt_number : null,
  })
  const pdfDoc = await generateReceiptPDF(fullReceiptData, settings || undefined)
  pdfDoc.save(filename)
  archiveJsPdfInBackground(pdfDoc, {
    filename: buildPcloudPdfFilename(
      'Receipt',
      typeof r.receipt_number === 'string' ? r.receipt_number : filename,
      receiptId
    ),
    category: 'Receipts',
    businessDivision:
      (typeof r.business_division === 'string' ? r.business_division : null) ||
      (typeof invoice?.business_division === 'string' ? invoice.business_division : null) ||
      (typeof booking?.business_division === 'string' ? booking.business_division : null) ||
      'rent_a_car',
    logDownload: true,
    entityId: receiptId,
    referenceCode: typeof r.receipt_number === 'string' ? r.receipt_number : filename,
  })
  return { filename }
}
