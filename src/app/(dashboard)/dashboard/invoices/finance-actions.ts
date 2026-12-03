'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { recordPaymentAction } from '../payments/payment-actions'

export async function recordInvoicePaymentAction(
  invoiceId: string,
  amount: number,
  paymentMethod: string,
  referenceNumber?: string,
  notes?: string
) {
  const supabase = await createClient()
  const { data: invoice } = await supabase
    .from('invoices')
    .select('id, invoice_number, customer_id, booking_id, currency, exchange_rate')
    .eq('id', invoiceId)
    .single()

  if (!invoice) {
    throw new Error('Invoice record not found.')
  }

  const validMethods = ['cash', 'bank_transfer', 'card', 'online', 'cheque', 'other'] as const
  const method = validMethods.includes(paymentMethod as (typeof validMethods)[number])
    ? (paymentMethod as (typeof validMethods)[number])
    : 'other'

  const result = await recordPaymentAction({
    invoice_id: invoiceId,
    booking_id: invoice.booking_id || null,
    customer_id: invoice.customer_id,
    payment_for: 'invoice',
    allocation_label: `Invoice ${invoice.invoice_number}`,
    payment_date: new Date().toISOString().slice(0, 10),
    amount,
    currency: invoice.currency || 'LKR',
    exchange_rate: Number(invoice.exchange_rate || 1.0) || 1.0,
    payment_method: method,
    reference_number: referenceNumber || null,
    notes: notes || null,
    status: 'completed',
  })

  if (!result.success) {
    throw new Error(result.error || 'Failed to record invoice payment.')
  }

  return {
    success: true,
    payment_id: result.paymentId,
    payment_number: result.paymentNumber,
    receipt_id: result.receiptId,
    receipt_number: result.receiptNumber,
  }
}

export async function updateDraftInvoiceNumberAction(invoiceId: string, newInvoiceNumber: string) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const trimmedNum = newInvoiceNumber.trim().toUpperCase()

  // Fetch invoice to verify draft status
  const { data: inv } = await supabase.from('invoices').select('status, invoice_number').eq('id', invoiceId).single()
  if (!inv) throw new Error('Invoice not found.')

  if (inv.status !== 'draft') {
    throw new Error('Only DRAFT invoices allow manual invoice number editing.')
  }

  // Check collision
  const { data: existing } = await supabase.from('invoices').select('id').eq('invoice_number', trimmedNum).neq('id', invoiceId).maybeSingle()
  if (existing) {
    throw new Error(`Invoice number [${trimmedNum}] is already in use by another invoice. Duplicate invoice numbers are not allowed.`)
  }

  // Update
  await supabase.from('invoices').update({ invoice_number: trimmedNum }).eq('id', invoiceId)

  // Audit log
  await supabase.from('document_activity_logs').insert({
    document_type: 'invoice',
    document_id: invoiceId,
    action: 'INVOICE_NUMBER_EDITED',
    change_summary: `Updated draft invoice number from ${inv.invoice_number} to ${trimmedNum}`,
    user_id: user?.id || null,
  })

  revalidatePath(`/dashboard/invoices/${invoiceId}`)
  revalidatePath('/dashboard/invoices')
  return { success: true }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createExpenseAction(expenseData: Record<string, any>) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const expenseNum = `EXP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`

  const { data: expense, error } = await supabase
    .from('expenses')
    .insert({
      expense_number: expenseNum,
      expense_date: expenseData.expense_date || new Date().toISOString().slice(0, 10),
      category: expenseData.category,
      description: expenseData.description,
      amount: expenseData.amount,
      payment_method: expenseData.payment_method || 'cash',
      supplier_name: expenseData.supplier_name || null,
      reference_number: expenseData.reference_number || null,
      vehicle_id: expenseData.vehicle_id || null,
      driver_id: expenseData.driver_id || null,
      booking_id: expenseData.booking_id || null,
      receipt_url: expenseData.receipt_url || null,
      voucher_number: expenseData.voucher_number || expenseNum,
      bill_name: expenseData.bill_name || null,
      customer_name: expenseData.customer_name || null,
      customer_phone: expenseData.customer_phone || null,
      owner_address: expenseData.owner_address || null,
      account_name: expenseData.account_name || null,
      account_number: expenseData.account_number || null,
      bank_name: expenseData.bank_name || null,
      branch_name: expenseData.branch_name || null,
      rental_period: expenseData.rental_period || null,
      add_payments_breakdown: expenseData.add_payments_breakdown || null,
      deduction_breakdown: expenseData.deduction_breakdown || null,
      net_balance: expenseData.net_balance !== undefined && expenseData.net_balance !== null ? Number(expenseData.net_balance) : Number(expenseData.amount),
      remark: expenseData.remark || null,
      special_notice: expenseData.special_notice || null,
      prepared_by: expenseData.prepared_by || null,
      approved_by: expenseData.approved_by || null,
      status: expenseData.approved_by ? 'approved' : 'pending',
      created_by: user?.id || null,
    })
    .select()
    .single()

  if (error) {
    throw new Error(`Failed to record expense: ${error.message}`)
  }

  // Audit log
  await supabase.from('document_activity_logs').insert({
    document_type: 'expense',
    document_id: expense.id,
    action: 'EXPENSE_CREATED',
    change_summary: `Recorded expense ${expenseNum} (LKR ${expenseData.amount.toLocaleString()}) - ${expenseData.category}`,
    user_id: user?.id || null,
  })

  revalidatePath('/dashboard/expenses')
  revalidatePath('/dashboard/reports/earnings')
  return { success: true, data: expense }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function updateExpenseAction(expenseId: string, expenseData: Record<string, any>) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data: expense, error } = await supabase
    .from('expenses')
    .update({
      expense_date: expenseData.expense_date || new Date().toISOString().slice(0, 10),
      category: expenseData.category,
      description: expenseData.description,
      amount: expenseData.amount,
      payment_method: expenseData.payment_method || 'cash',
      supplier_name: expenseData.supplier_name || null,
      reference_number: expenseData.reference_number || null,
      vehicle_id: expenseData.vehicle_id || null,
      driver_id: expenseData.driver_id || null,
      booking_id: expenseData.booking_id || null,
      receipt_url: expenseData.receipt_url || null,
      voucher_number: expenseData.voucher_number || undefined,
      bill_name: expenseData.bill_name || null,
      customer_name: expenseData.customer_name || null,
      customer_phone: expenseData.customer_phone || null,
      owner_address: expenseData.owner_address || null,
      account_name: expenseData.account_name || null,
      account_number: expenseData.account_number || null,
      bank_name: expenseData.bank_name || null,
      branch_name: expenseData.branch_name || null,
      rental_period: expenseData.rental_period || null,
      add_payments_breakdown: expenseData.add_payments_breakdown || null,
      deduction_breakdown: expenseData.deduction_breakdown || null,
      net_balance: expenseData.net_balance !== undefined && expenseData.net_balance !== null ? Number(expenseData.net_balance) : Number(expenseData.amount),
      remark: expenseData.remark || null,
      special_notice: expenseData.special_notice || null,
      prepared_by: expenseData.prepared_by || null,
      approved_by: expenseData.approved_by || null,
      status: expenseData.approved_by ? 'approved' : 'pending',
    })
    .eq('id', expenseId)
    .select()
    .single()

  if (error) {
    throw new Error(`Failed to update expense: ${error.message}`)
  }

  // Audit log
  await supabase.from('document_activity_logs').insert({
    document_type: 'expense',
    document_id: expenseId,
    action: 'EXPENSE_UPDATED',
    change_summary: `Updated expense ${expenseData.voucher_number || expenseId} (LKR ${expenseData.amount.toLocaleString()}) - ${expenseData.category}`,
    user_id: user?.id || null,
  })

  revalidatePath('/dashboard/expenses')
  revalidatePath('/dashboard/reports/earnings')
  return { success: true, data: expense }
}

export async function approveExpenseVoucherAction(expenseId: string) {
  const supabase = await createClient()

  const profileInfo = await getCurrentUserProfilePreparedByAction()
  const authorizer = profileInfo.formatted

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('expenses')
    .update({
      approved_by: authorizer,
      status: 'approved',
    })
    .eq('id', expenseId)

  if (error) {
    throw new Error(`Failed to approve expense voucher: ${error.message}`)
  }

  // Audit log
  await supabase.from('document_activity_logs').insert({
    document_type: 'expense',
    document_id: expenseId,
    action: 'EXPENSE_APPROVED',
    change_summary: `Approved expense voucher by ${authorizer}`,
    user_id: user?.id || null,
  })

  revalidatePath('/dashboard/expenses')
  revalidatePath('/dashboard/reports/earnings')
  return { success: true, authorizer }
}

export async function getCompanySettingsAction() {
  const supabase = await createClient()
  const { data } = await supabase.from('company_settings').select('*').limit(1).single()
  return data || null
}

export async function getNextVoucherNumberAction(): Promise<string> {
  const supabase = await createClient()

  const { data: expenses } = await supabase
    .from('expenses')
    .select('voucher_number')
    .ilike('voucher_number', 'VN-%')
    .order('created_at', { ascending: false })
    .limit(20)

  let maxNum = 10000

  if (expenses && expenses.length > 0) {
    expenses.forEach((e) => {
      if (e.voucher_number) {
        const match = e.voucher_number.match(/VN-(\d+)/i)
        if (match && match[1]) {
          const num = parseInt(match[1], 10)
          if (!isNaN(num) && num > maxNum) {
            maxNum = num
          }
        }
      }
    })
  }

  return `VN-${maxNum + 1}`
}

export async function getCurrentUserProfilePreparedByAction(): Promise<{ fullName: string; role: string; formatted: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { fullName: 'Finance Officer', role: 'Staff', formatted: 'Finance Officer' }
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', user.id)
    .maybeSingle()

  const fullName = profile?.full_name || user.user_metadata?.full_name || 'Authorized Officer'
  const rawRole = profile?.role || 'Staff'
  const roleDisplay = rawRole.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
  const formatted = `${fullName} (${roleDisplay})`

  return { fullName, role: roleDisplay, formatted }
}

export async function getVehiclesWithOwnerAction() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, vehicle_name, registration_number, vehicle_owner_id, owner:vehicle_owners(id, full_name, mobile, address, bank_name, bank_branch, bank_account_number, agreements:owner_agreements(agreement_start_date, agreement_end_date, status))')
    .order('registration_number', { ascending: true })

  if (error) {
    console.error('Failed to fetch vehicles with owners:', error)
    return []
  }
  return data || []
}


