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
  const resolvedDate = expenseData.expense_date || new Date().toISOString().slice(0, 10)
  const resolvedBillingMonth = expenseData.billing_month || String(resolvedDate).slice(0, 7)
  const resolvedResponsibleParty = ['company', 'owner', 'customer'].includes(String(expenseData.responsible_party))
    ? String(expenseData.responsible_party)
    : 'company'
  const settledIds: string[] = Array.isArray(expenseData.settled_deduction_expense_ids)
    ? expenseData.settled_deduction_expense_ids.map(String).filter(Boolean)
    : []

  const { data: expense, error } = await supabase
    .from('expenses')
    .insert({
      expense_number: expenseNum,
      expense_date: resolvedDate,
      billing_month: resolvedBillingMonth,
      category: expenseData.category,
      responsible_party: resolvedResponsibleParty,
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
      settled_deduction_expense_ids: settledIds,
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

  if (
    expense &&
    ['owner_statement', 'owner_payout'].includes(String(expenseData.category)) &&
    settledIds.length > 0
  ) {
    await supabase
      .from('expenses')
      .update({ settled_in_voucher_id: expense.id })
      .in('id', settledIds)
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

  const resolvedDate = expenseData.expense_date || new Date().toISOString().slice(0, 10)
  const resolvedBillingMonth = expenseData.billing_month || String(resolvedDate).slice(0, 7)
  const resolvedResponsibleParty = ['company', 'owner', 'customer'].includes(String(expenseData.responsible_party))
    ? String(expenseData.responsible_party)
    : 'company'
  const settledIds: string[] = Array.isArray(expenseData.settled_deduction_expense_ids)
    ? expenseData.settled_deduction_expense_ids.map(String).filter(Boolean)
    : []

  const { data: expense, error } = await supabase
    .from('expenses')
    .update({
      expense_date: resolvedDate,
      billing_month: resolvedBillingMonth,
      category: expenseData.category,
      responsible_party: resolvedResponsibleParty,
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
      settled_deduction_expense_ids: settledIds,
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

  if (['owner_statement', 'owner_payout'].includes(String(expenseData.category))) {
    await supabase
      .from('expenses')
      .update({ settled_in_voucher_id: null })
      .eq('settled_in_voucher_id', expenseId)

    if (settledIds.length > 0) {
      await supabase
        .from('expenses')
        .update({ settled_in_voucher_id: expenseId })
        .in('id', settledIds)
    }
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
    .select(
      'id, vehicle_name, registration_number, vehicle_owner_id, owner_monthly_rate_self, owner_daily_rate_self, agreed_payout_rate, owner:vehicle_owners(id, full_name, mobile, address, bank_name, bank_branch, bank_account_number, agreements:owner_agreements(agreement_start_date, agreement_end_date, status, fixed_monthly_amount, flat_rate_per_day, revenue_share_pct))'
    )
    .order('registration_number', { ascending: true })

  if (error) {
    console.error('Failed to fetch vehicles with owners:', error)
    return []
  }
  return data || []
}

export interface UnsettledOwnerDeductionItem {
  source_expense_id: string
  expense_number: string
  expense_date: string
  category: string
  description: string
  amount: number
}

export async function getUnsettledOwnerDeductionsAction(params: {
  vehicleId: string
  periodStart?: string | null
  periodEnd?: string | null
  billingMonth?: string | null
  currentVoucherId?: string | null
}): Promise<{ items: UnsettledOwnerDeductionItem[]; totalDeductions: number }> {
  if (!params.vehicleId) {
    return { items: [], totalDeductions: 0 }
  }

  const supabase = await createClient()

  let query = supabase
    .from('expenses')
    .select('id, expense_number, expense_date, billing_month, category, description, amount, settled_in_voucher_id')
    .eq('vehicle_id', params.vehicleId)
    .eq('responsible_party', 'owner')
    .not('category', 'in', '("owner_statement","owner_payout")')
    .order('expense_date', { ascending: true })

  if (params.periodStart && params.periodEnd) {
    query = query.gte('expense_date', params.periodStart).lte('expense_date', params.periodEnd)
  } else if (params.billingMonth && /^\d{4}-\d{2}$/.test(params.billingMonth)) {
    query = query.eq('billing_month', params.billingMonth)
  }

  const { data, error } = await query
  if (error) {
    console.error('Failed to fetch unsettled owner deductions:', error)
    return { items: [], totalDeductions: 0 }
  }

  const filtered = (data || []).filter(
    (row) =>
      row.settled_in_voucher_id === null ||
      (params.currentVoucherId && row.settled_in_voucher_id === params.currentVoucherId)
  )

  const items: UnsettledOwnerDeductionItem[] = filtered.map((row) => {
    const catLabel = String(row.category || 'expense').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    return {
      source_expense_id: row.id,
      expense_number: String(row.expense_number || row.id.slice(0, 8)),
      expense_date: String(row.expense_date || ''),
      category: String(row.category || 'other'),
      description: `[${catLabel} · ${String(row.expense_date || '').slice(0, 10)}] ${String(row.description || 'Owner Expense')}`,
      amount: Math.max(0, Number(row.amount || 0)),
    }
  })

  const totalDeductions = items.reduce((sum, it) => sum + it.amount, 0)
  return { items, totalDeductions }
}


