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
): Promise<{
  success: boolean
  error?: string
  payment_id?: string
  payment_number?: string
  receipt_id?: string
  receipt_number?: string
}> {
  try {
    const supabase = await createClient()
    const { data: invoice } = await supabase
      .from('invoices')
      .select('id, invoice_number, customer_id, booking_id, currency, exchange_rate')
      .eq('id', invoiceId)
      .single()

    if (!invoice) {
      return { success: false, error: 'Invoice record not found.' }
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
      return { success: false, error: result.error || 'Failed to record invoice payment.' }
    }

    return {
      success: true,
      payment_id: result.paymentId ?? undefined,
      payment_number: result.paymentNumber ?? undefined,
      receipt_id: result.receiptId ?? undefined,
      receipt_number: result.receiptNumber ?? undefined,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record invoice payment.',
    }
  }
}

export async function updateDraftInvoiceNumberAction(invoiceId: string, newInvoiceNumber: string) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const trimmedNum = newInvoiceNumber.trim().toUpperCase()
    if (!trimmedNum) {
      return { success: false, error: 'Invoice number cannot be empty.' }
    }

    const { data: inv } = await supabase.from('invoices').select('status, invoice_number').eq('id', invoiceId).single()
    if (!inv) return { success: false, error: 'Invoice not found.' }

    if (inv.status !== 'draft') {
      return { success: false, error: 'Only DRAFT invoices allow manual invoice number editing.' }
    }

    const { data: existing } = await supabase
      .from('invoices')
      .select('id')
      .eq('invoice_number', trimmedNum)
      .neq('id', invoiceId)
      .maybeSingle()

    if (existing) {
      return {
        success: false,
        error: `Invoice number [${trimmedNum}] is already in use by another invoice. Duplicate invoice numbers are not allowed.`,
      }
    }

    const { error: updErr } = await supabase
      .from('invoices')
      .update({ invoice_number: trimmedNum })
      .eq('id', invoiceId)

    if (updErr) {
      return { success: false, error: `Failed to update draft invoice number: ${updErr.message}` }
    }

    await supabase.from('document_activity_logs').insert({
      document_type: 'invoice',
      document_id: invoiceId,
      action: 'INVOICE_NUMBER_EDITED',
      change_summary: `Updated draft invoice number from ${inv.invoice_number} to ${trimmedNum}`,
      user_id: user.id,
    })

    revalidatePath(`/dashboard/invoices/${invoiceId}`)
    revalidatePath('/dashboard/invoices')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update draft invoice number.',
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createExpenseAction(expenseData: Record<string, any>) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const numericAmount = Number(expenseData.amount)
    if (!expenseData.description?.trim() || !Number.isFinite(numericAmount)) {
      return { success: false, error: 'Description and valid numeric amount are required.' }
    }

    const resolvedDate = expenseData.expense_date || new Date().toISOString().slice(0, 10)
    const resolvedBillingMonth = expenseData.billing_month || String(resolvedDate).slice(0, 7)
    const rawRespParty = String(expenseData.responsible_party || 'company').trim().toLowerCase()
    const resolvedResponsibleParty = ['company', 'owner', 'customer'].includes(rawRespParty)
      ? rawRespParty
      : 'company'
    const { getServerDivisionContext, resolveDivisionForMutation } = await import('@/lib/divisions/division-server')
    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision: typeof expenseData.business_division === 'string' ? expenseData.business_division : null,
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const validPayMethods = ['cash', 'bank_transfer', 'card', 'online', 'cheque', 'other']
    const rawPayMethod = String(expenseData.payment_method || 'cash').trim().toLowerCase()
    const resolvedPaymentMethod = validPayMethods.includes(rawPayMethod) ? rawPayMethod : 'cash'
    const settledIds: string[] = Array.isArray(expenseData.settled_deduction_expense_ids)
      ? expenseData.settled_deduction_expense_ids.map(String).filter(Boolean)
      : []

    const customVoucher = typeof expenseData.voucher_number === 'string' && expenseData.voucher_number.trim() ? expenseData.voucher_number.trim() : null

    const insertExpensePayload = {
      business_division: divRes.division,
      expense_date: resolvedDate,
      billing_month: resolvedBillingMonth,
      category: String(expenseData.category || '').trim() || 'other',
      responsible_party: resolvedResponsibleParty,
      description: String(expenseData.description).trim(),
      amount: numericAmount,
      payment_method: resolvedPaymentMethod,
      supplier_name: expenseData.supplier_name || null,
      reference_number: expenseData.reference_number || null,
      vehicle_id: expenseData.vehicle_id || null,
      driver_id: expenseData.driver_id || null,
      booking_id: expenseData.booking_id || null,
      receipt_url: expenseData.receipt_url || null,
      voucher_number: customVoucher,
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
      net_balance:
        expenseData.net_balance !== undefined && expenseData.net_balance !== null
          ? Number(expenseData.net_balance)
          : numericAmount,
      remark: expenseData.remark || null,
      special_notice: expenseData.special_notice || null,
      prepared_by: expenseData.prepared_by || null,
      approved_by: expenseData.approved_by || null,
      status: expenseData.approved_by && expenseData.approved_by !== 'Pending Approval' ? 'approved' : 'pending',
      created_by: user.id,
    }

    let { data: expense, error } = await supabase
      .from('expenses')
      .insert(insertExpensePayload)
      .select()
      .single()

    if (error && /business_division|42703|schema cache/i.test(error.message || '')) {
      const { business_division: _omit, ...legacyInsertPayload } = insertExpensePayload
      void _omit
      const retry = await supabase.from('expenses').insert(legacyInsertPayload).select().single()
      expense = retry.data
      error = retry.error
    }

    if (error || !expense) {
      return { success: false, error: `Failed to record expense: ${error?.message || 'Unknown error'}` }
    }

    if (
      ['owner_statement', 'owner_payout'].includes(String(expenseData.category)) &&
      settledIds.length > 0
    ) {
      await supabase
        .from('expenses')
        .update({ settled_in_voucher_id: expense.id })
        .in('id', settledIds)
    }

    const assignedExpenseNum = String(expense.expense_number || expense.voucher_number || expense.id)
    await supabase.rpc('log_audit_action_internal', {
      p_action: 'EXPENSE_CREATED',
      p_entity_type: 'expense',
      p_entity_id: expense.id,
      p_description: `Recorded expense ${assignedExpenseNum} (LKR ${numericAmount.toLocaleString()}) - ${expenseData.category}`,
      p_metadata: { expense_number: assignedExpenseNum, amount: numericAmount, category: expenseData.category },
    })

    revalidatePath('/dashboard/expenses')
    revalidatePath('/dashboard/reports/earnings')
    return { success: true, data: expense }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record expense.',
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function updateExpenseAction(expenseId: string, expenseData: Record<string, any>) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const numericAmount = Number(expenseData.amount)
    if (!expenseData.description?.trim() || !Number.isFinite(numericAmount)) {
      return { success: false, error: 'Description and valid numeric amount are required.' }
    }

    const resolvedDate = expenseData.expense_date || new Date().toISOString().slice(0, 10)
    const resolvedBillingMonth = expenseData.billing_month || String(resolvedDate).slice(0, 7)
    const rawRespParty = String(expenseData.responsible_party || 'company').trim().toLowerCase()
    const resolvedResponsibleParty = ['company', 'owner', 'customer'].includes(rawRespParty)
      ? rawRespParty
      : 'company'
    const {
      getServerDivisionContext,
      isRecordDivisionAllowed,
      resolveDivisionForMutation,
    } = await import('@/lib/divisions/division-server')
    const divCtx = await getServerDivisionContext(supabase, { userId: user.id, allowOverall: false })
    const { data: existingExp } = await supabase
      .from('expenses')
      .select('id, business_division')
      .eq('id', expenseId)
      .maybeSingle()
    if (existingExp && !isRecordDivisionAllowed(divCtx.divisionAccess, (existingExp as { business_division?: string | null }).business_division)) {
      return { success: false, error: 'Access denied: this expense belongs to another business division.' }
    }
    const divRes = await resolveDivisionForMutation({
      divisionAccess: divCtx.divisionAccess,
      requestedDivision:
        typeof expenseData.business_division === 'string'
          ? expenseData.business_division
          : ((existingExp as { business_division?: string | null } | null)?.business_division ?? null),
    })
    if (!divRes.ok) {
      return { success: false, error: divRes.error }
    }
    const validPayMethods = ['cash', 'bank_transfer', 'card', 'online', 'cheque', 'other']
    const rawPayMethod = String(expenseData.payment_method || 'cash').trim().toLowerCase()
    const resolvedPaymentMethod = validPayMethods.includes(rawPayMethod) ? rawPayMethod : 'cash'
    const settledIds: string[] = Array.isArray(expenseData.settled_deduction_expense_ids)
      ? expenseData.settled_deduction_expense_ids.map(String).filter(Boolean)
      : []

    const updateExpensePayload = {
      business_division: divRes.division,
      expense_date: resolvedDate,
      billing_month: resolvedBillingMonth,
      category: String(expenseData.category || '').trim() || 'other',
      responsible_party: resolvedResponsibleParty,
      description: String(expenseData.description).trim(),
      amount: numericAmount,
      payment_method: resolvedPaymentMethod,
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
      net_balance:
        expenseData.net_balance !== undefined && expenseData.net_balance !== null
          ? Number(expenseData.net_balance)
          : numericAmount,
      remark: expenseData.remark || null,
      special_notice: expenseData.special_notice || null,
      prepared_by: expenseData.prepared_by || null,
      approved_by: expenseData.approved_by || null,
      status: expenseData.approved_by && expenseData.approved_by !== 'Pending Approval' ? 'approved' : 'pending',
    }

    let { data: expense, error } = await supabase
      .from('expenses')
      .update(updateExpensePayload)
      .eq('id', expenseId)
      .select()
      .single()

    if (error && /business_division|42703|schema cache/i.test(error.message || '')) {
      const { business_division: _omit, ...legacyUpdatePayload } = updateExpensePayload
      void _omit
      const retry = await supabase
        .from('expenses')
        .update(legacyUpdatePayload)
        .eq('id', expenseId)
        .select()
        .single()
      expense = retry.data
      error = retry.error
    }

    if (error || !expense) {
      return { success: false, error: `Failed to update expense: ${error?.message || 'Unknown error'}` }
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

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'EXPENSE_UPDATED',
      p_entity_type: 'expense',
      p_entity_id: expenseId,
      p_description: `Updated expense ${expenseData.voucher_number || expenseId} (LKR ${numericAmount.toLocaleString()}) - ${expenseData.category}`,
      p_metadata: { amount: numericAmount, category: expenseData.category },
    })

    revalidatePath('/dashboard/expenses')
    revalidatePath('/dashboard/reports/earnings')
    return { success: true, data: expense }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update expense.',
    }
  }
}

export async function approveExpenseVoucherAction(expenseId: string) {
  try {
    const supabase = await createClient()
    const profileInfo = await getCurrentUserProfilePreparedByAction()
    const authorizer = profileInfo.formatted

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { error } = await supabase
      .from('expenses')
      .update({
        approved_by: authorizer,
        status: 'approved',
      })
      .eq('id', expenseId)

    if (error) {
      return { success: false, error: `Failed to approve expense voucher: ${error.message}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'EXPENSE_APPROVED',
      p_entity_type: 'expense',
      p_entity_id: expenseId,
      p_description: `Approved expense voucher by ${authorizer}`,
      p_metadata: { approved_by: authorizer },
    })

    revalidatePath('/dashboard/expenses')
    revalidatePath('/dashboard/reports/earnings')
    return { success: true, authorizer }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to approve expense voucher.',
    }
  }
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
      'id, vehicle_code, vehicle_name, brand, model, fuel_type, transmission, registration_number, vehicle_owner_id, owner_monthly_rate_self, owner_daily_rate_self, agreed_payout_rate, owner:vehicle_owners(id, full_name, mobile, address, bank_name, bank_branch, bank_account_name, account_holder_name, bank_account_number, account_number, agreements:owner_agreements(agreement_start_date, agreement_end_date, status, fixed_monthly_amount, flat_rate_per_day, revenue_share_pct))'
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


