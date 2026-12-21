'use client'

import { useState, useEffect, useCallback } from 'react'
import { Plus, X, Trash2, FileText, ChevronDown, ChevronUp, AlertCircle, RefreshCw } from 'lucide-react'
import { DocumentPdfPreviewModal } from '@/components/shared/document-pdf-preview-modal'
import { SearchableVehicleCombobox } from '@/components/shared/searchable-vehicle-combobox'
import { usePdfPreview } from '@/hooks/use-pdf-preview'
import { generateExpenseVoucherPDF } from '@/lib/documents/expense-voucher-pdf'
import {
  buildExpenseVoucherPreviewPayload,
  fetchClientCompanySettingsCached,
} from '@/lib/documents/preview-snapshot-builders'

import {
  getNextVoucherNumberAction,
  getCurrentUserProfilePreparedByAction,
  getVehiclesWithOwnerAction,
  getUnsettledOwnerDeductionsAction,
} from '@/app/(dashboard)/dashboard/invoices/finance-actions'
import { toast } from '@/components/ui/app-toast'
import { DIVISION_META, type BusinessDivision, type DivisionAccess } from '@/lib/divisions/division-config'

export interface ExpenseBreakdownRow {
  description: string
  amount: number
  source_expense_id?: string | null
}

export interface NewExpenseModalProps {
  isOpen: boolean
  onClose: () => void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSubmit: (expenseData: any) => Promise<{ success?: boolean; error?: string } | void>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initialData?: any | null
  activeDivision?: BusinessDivision
  divisionAccess?: DivisionAccess
}

export function NewExpenseModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  activeDivision = 'rent_a_car',
  divisionAccess = 'both',
}: NewExpenseModalProps) {
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [businessDivision, setBusinessDivision] = useState<BusinessDivision>(
    divisionAccess === 'rent_a_car' || divisionAccess === 'hiring' ? divisionAccess : activeDivision
  )
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10))
  const [category, setCategory] = useState('fuel')
  const [responsibleParty, setResponsibleParty] = useState<'company' | 'owner' | 'customer'>('company')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [supplierName, setSupplierName] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [pullingDeductions, setPullingDeductions] = useState(false)

  // Vehicle & Owner Auto-Populate State
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [vehicles, setVehicles] = useState<any[]>([])
  const [vehicleId, setVehicleId] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [ownerAddress, setOwnerAddress] = useState('')
  const [accountName, setAccountName] = useState('')
  const [rentalPeriod, setRentalPeriod] = useState('')
  const [rentalStartDate, setRentalStartDate] = useState('')
  const [rentalEndDate, setRentalEndDate] = useState('')

  // Structured Voucher & Owner Statement fields
  const [isVoucherMode, setIsVoucherMode] = useState(false)
  const [voucherNumber, setVoucherNumber] = useState('')
  const [billName, setBillName] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [bankName, setBankName] = useState('')
  const [branchName, setBranchName] = useState('')
  
  const [additions, setAdditions] = useState<ExpenseBreakdownRow[]>([])
  const [deductions, setDeductions] = useState<ExpenseBreakdownRow[]>([])
  
  const [remark, setRemark] = useState('')
  const [specialNotice, setSpecialNotice] = useState('')
  const [preparedBy, setPreparedBy] = useState('Finance Officer')
  const [approvedBy, setApprovedBy] = useState('K. Thennakoon (Managing Director)')
  const [isAuthorized, setIsAuthorized] = useState(true)
  const pdfPreview = usePdfPreview()

  // Load vehicles list on modal open
  useEffect(() => {
    if (isOpen) {
      getVehiclesWithOwnerAction()
        .then((data) => setVehicles(data || []))
        .catch(() => {})
    }
  }, [isOpen])

  // Load initialData when editing or reset to defaults when creating
  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        const initDiv =
          divisionAccess === 'rent_a_car' || divisionAccess === 'hiring'
            ? divisionAccess
            : initialData.business_division === 'hiring'
              ? 'hiring'
              : initialData.business_division === 'rent_a_car'
                ? 'rent_a_car'
                : activeDivision
        setBusinessDivision(initDiv)
        setExpenseDate(initialData.expense_date || new Date().toISOString().slice(0, 10))
        setCategory(initialData.category || 'fuel')
        setResponsibleParty(
          ['company', 'owner', 'customer'].includes(String(initialData.responsible_party))
            ? (initialData.responsible_party as 'company' | 'owner' | 'customer')
            : 'company'
        )
        setDescription(initialData.description || '')
        setAmount(initialData.amount ? String(initialData.amount) : '')
        setPaymentMethod(initialData.payment_method || 'cash')
        setSupplierName(initialData.supplier_name || '')
        setReferenceNumber(initialData.reference_number || '')
        setVehicleId(initialData.vehicle_id || '')
        setCustomerPhone(initialData.customer_phone || initialData.vehicle?.owner?.mobile || '')
        setOwnerAddress(initialData.owner_address || initialData.vehicle?.owner?.address || '')
        setAccountName(initialData.account_name || initialData.customer_name || '')
        
        const rawPeriod = initialData.rental_period || ''
        const { startIso, endIso } = parseRangeToIso(rawPeriod, initialData.expense_date)
        setRentalStartDate(startIso)
        setRentalEndDate(endIso)
        setRentalPeriod(rawPeriod || formatRangeFromIso(startIso, endIso))

        setVoucherNumber(initialData.voucher_number || '')
        setBillName(initialData.bill_name || '')
        setCustomerName(initialData.customer_name || '')
        setAccountNumber(initialData.account_number || '')
        setBankName(initialData.bank_name || '')
        setBranchName(initialData.branch_name || '')
        setAdditions(initialData.add_payments_breakdown || [])
        setDeductions(initialData.deduction_breakdown || [])
        setRemark(initialData.remark || '')
        setSpecialNotice(initialData.special_notice || '')
        setPreparedBy(initialData.prepared_by || 'Finance Officer')
        
        const hasAuth = initialData.id
          ? Boolean(initialData.approved_by && initialData.approved_by !== 'Pending Approval')
          : true
        setIsAuthorized(hasAuth)
        setApprovedBy(hasAuth ? (initialData.approved_by || 'K. Thennakoon (Managing Director)') : 'K. Thennakoon (Managing Director)')
        
        const isVoucher = Boolean(
          initialData.voucher_number ||
          initialData.bill_name ||
          (initialData.add_payments_breakdown && initialData.add_payments_breakdown.length > 0) ||
          (initialData.deduction_breakdown && initialData.deduction_breakdown.length > 0) ||
          initialData.category === 'owner_statement'
        )
        setIsVoucherMode(isVoucher)

        if (!initialData.voucher_number) {
          getNextVoucherNumberAction()
            .then((vNum) => setVoucherNumber(vNum))
            .catch(() => setVoucherNumber('VN-10001'))
        }
        if (!initialData.prepared_by) {
          getCurrentUserProfilePreparedByAction()
            .then((prof) => {
              if (prof.formatted) setPreparedBy(prof.formatted)
            })
            .catch(() => {})
        }
      } else {
        // Reset defaults for Create mode
        setBusinessDivision(
          divisionAccess === 'rent_a_car' || divisionAccess === 'hiring'
            ? divisionAccess
            : activeDivision
        )
        const defaultExpDate = new Date().toISOString().slice(0, 10)
        setExpenseDate(defaultExpDate)
        setCategory('fuel')
        setResponsibleParty('company')
        setDescription('')
        setAmount('')
        setPaymentMethod('cash')
        setSupplierName('')
        setReferenceNumber('')
        setVehicleId('')
        setCustomerPhone('')
        setOwnerAddress('')
        setAccountName('')
        
        const { startIso, endIso } = parseRangeToIso('', defaultExpDate)
        setRentalStartDate(startIso)
        setRentalEndDate(endIso)
        setRentalPeriod(formatRangeFromIso(startIso, endIso))

        setBillName('')
        setCustomerName('')
        setAccountNumber('')
        setBankName('')
        setBranchName('')
        setAdditions([])
        setDeductions([])
        setRemark('')
        setSpecialNotice('')
        setIsAuthorized(true)

        getNextVoucherNumberAction()
          .then((vNum) => setVoucherNumber(vNum))
          .catch(() => setVoucherNumber('VN-10001'))

        getCurrentUserProfilePreparedByAction()
          .then((prof) => {
            if (prof.formatted) setPreparedBy(prof.formatted)
          })
          .catch(() => {})
      }
    }
  }, [isOpen, initialData, activeDivision, divisionAccess])

function toIsoDateString(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatOrdinalMonthYear(d: Date): string {
  const day = d.getDate()
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const month = monthNames[d.getMonth()]
  const year = d.getFullYear()
  return `${day} ${month} ${year}`
}

function parseDateLocal(dateStr?: string | null): Date | null {
  if (!dateStr) return null
  const parts = String(dateStr).split('T')[0].split('-')
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10)
    const m = parseInt(parts[1], 10) - 1
    const d = parseInt(parts[2], 10)
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m, d)
    }
  }
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? null : d
}

function parseRangeToIso(rangeStr?: string | null, fallbackRefDateStr?: string): { startIso: string; endIso: string } {
  const ref = fallbackRefDateStr ? parseDateLocal(fallbackRefDateStr) : new Date()
  const defaultEnd = ref || new Date()
  const defaultStart = new Date(defaultEnd)
  defaultStart.setMonth(defaultStart.getMonth() - 1)

  let startIso = toIsoDateString(defaultStart)
  let endIso = toIsoDateString(defaultEnd)

  if (rangeStr && typeof rangeStr === 'string' && rangeStr.trim()) {
    const parts = rangeStr.split(/\s+[-—to]+\s+/i)
    if (parts.length >= 2) {
      const sDate = parseDateLocal(parts[0].trim())
      const eDate = parseDateLocal(parts[1].trim())
      if (sDate && eDate) {
        startIso = toIsoDateString(sDate)
        endIso = toIsoDateString(eDate)
      }
    }
  }

  return { startIso, endIso }
}

function formatRangeFromIso(startIso: string, endIso: string): string {
  const sDate = parseDateLocal(startIso)
  const eDate = parseDateLocal(endIso)
  if (sDate && eDate) {
    return `${formatOrdinalMonthYear(sDate)} - ${formatOrdinalMonthYear(eDate)}`
  }
  return ''
}

  const pullUnsettledOwnerDeductions = useCallback(
    async (targetVehId: string, pStart?: string, pEnd?: string, bDate?: string) => {
      if (!targetVehId) return
      setPullingDeductions(true)
      try {
        const res = await getUnsettledOwnerDeductionsAction({
          vehicleId: targetVehId,
          periodStart: pStart || rentalStartDate || null,
          periodEnd: pEnd || rentalEndDate || null,
          billingMonth: (bDate || expenseDate || '').slice(0, 7) || null,
          currentVoucherId: initialData?.id ? String(initialData.id) : null,
        })
        if (res.items.length > 0) {
          setDeductions((prev) => {
            const existingIds = new Set(prev.map((p) => p.source_expense_id).filter(Boolean))
            const added = res.items
              .filter((it) => !existingIds.has(it.source_expense_id))
              .map((it) => ({
                description: it.description,
                amount: it.amount,
                source_expense_id: it.source_expense_id,
              }))
            return added.length > 0 ? [...prev, ...added] : prev
          })
          toast.success(`Pulled ${res.items.length} unsettled owner-responsible expense(s).`)
        }
      } catch {
        // Ignore silent fetch issue
      } finally {
        setPullingDeductions(false)
      }
    },
    [rentalStartDate, rentalEndDate, expenseDate, initialData?.id]
  )

  const handleVehicleChange = (vId: string) => {
    setVehicleId(vId)
    if (!vId) return
    const found = vehicles.find((v) => v.id === vId)
    if (found) {
      let resolvedStartIso = ''
      let resolvedEndIso = ''
      if (found.owner) {
        const o = found.owner
        if (o.full_name) setCustomerName(o.full_name)
        if (o.mobile) setCustomerPhone(o.mobile)

        // 1. Owner Address Auto-Fill
        const addr = o.address || o.registered_address || o.owner_address || ''
        if (addr) setOwnerAddress(addr)

        if (o.bank_name) setBankName(o.bank_name)
        if (o.bank_branch) setBranchName(o.bank_branch)
        const ownerAccNo = o.account_number || o.bank_account_number || ''
        if (ownerAccNo) setAccountNumber(ownerAccNo)
        const ownerAccHolder = o.account_holder_name || o.bank_account_name || o.full_name || ''
        if (ownerAccHolder) setAccountName(ownerAccHolder)

        // 2. Rental Period Auto-Fill (Smart Date Generation)
        let startIso = ''
        let endIso = ''
        const rawAgreements = Array.isArray(o.agreements) ? o.agreements : []
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const activeAg = rawAgreements.find((a: any) => a.status === 'active' || a.status === 'signed') || rawAgreements[0]

        if (activeAg && activeAg.agreement_start_date && activeAg.agreement_end_date) {
          const s = parseDateLocal(activeAg.agreement_start_date)
          const e = parseDateLocal(activeAg.agreement_end_date)
          if (s && e) {
            startIso = toIsoDateString(s)
            endIso = toIsoDateString(e)
          }
        }

        if (!startIso || !endIso) {
          const fallbackIso = parseRangeToIso('', expenseDate)
          startIso = fallbackIso.startIso
          endIso = fallbackIso.endIso
        }

        resolvedStartIso = startIso
        resolvedEndIso = endIso
        setRentalStartDate(startIso)
        setRentalEndDate(endIso)
        setRentalPeriod(formatRangeFromIso(startIso, endIso))

        // Suggest Gross Monthly Rental Share line item if Owner Statement and additions blank
        const suggestedGross =
          Number(activeAg?.fixed_monthly_amount || 0) ||
          Number(found.owner_monthly_rate_self || 0) ||
          Number(found.agreed_payout_rate || 0)
        if (
          (category === 'owner_statement' || category === 'owner_payout') &&
          additions.length === 0 &&
          suggestedGross > 0
        ) {
          setAdditions([
            {
              description: `Gross Monthly Rental Share (${found.registration_number || found.vehicle_name || 'Vehicle'})`,
              amount: suggestedGross,
            },
          ])
        }
      } else {
        const fallbackIso = parseRangeToIso('', expenseDate)
        resolvedStartIso = fallbackIso.startIso
        resolvedEndIso = fallbackIso.endIso
        setRentalStartDate(fallbackIso.startIso)
        setRentalEndDate(fallbackIso.endIso)
        setRentalPeriod(formatRangeFromIso(fallbackIso.startIso, fallbackIso.endIso))
      }

      setIsVoucherMode(true)
      if (category === 'owner_statement' || category === 'owner_payout') {
        void pullUnsettledOwnerDeductions(vId, resolvedStartIso, resolvedEndIso, expenseDate)
      }
    }
  }

  // Auto-populate vehicle/owner details if vehicleId is pre-set via initialData
  useEffect(() => {
    if (isOpen && vehicleId && vehicles.length > 0 && !customerName) {
      handleVehicleChange(vehicleId)
    }
  }, [isOpen, vehicleId, vehicles, customerName])

  // Calculate Net Balance dynamically when additions or deductions change
  const totalAdditions = additions.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const totalDeductions = deductions.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const calculatedNet = totalAdditions - totalDeductions

  if (!isOpen) return null

  const handleAddAddition = () => {
    setAdditions([...additions, { description: '', amount: 0 }])
  }

  const handleRemoveAddition = (index: number) => {
    setAdditions(additions.filter((_, i) => i !== index))
  }

  const handleUpdateAddition = (index: number, field: 'description' | 'amount', value: string | number) => {
    const next = [...additions]
    next[index] = { ...next[index], [field]: value }
    setAdditions(next)
  }

  const handleAddDeduction = () => {
    setDeductions([...deductions, { description: '', amount: 0 }])
  }

  const handleRemoveDeduction = (index: number) => {
    setDeductions(deductions.filter((_, i) => i !== index))
  }

  const handleUpdateDeduction = (index: number, field: 'description' | 'amount', value: string | number) => {
    const next = [...deductions]
    next[index] = { ...next[index], [field]: value }
    setDeductions(next)
  }

  const handlePreviewVoucherPdf = () => {
    const cleanAdditions = additions.map((it) => ({
      description: String(it.description || '').trim() || 'Gross Earning Line Item',
      amount: Number.isFinite(Number(it.amount)) ? Number(it.amount) : 0,
    }))
    const cleanDeductions = deductions.map((it) => ({
      description: String(it.description || '').trim() || 'Deduction Line Item',
      amount: Number.isFinite(Number(it.amount)) ? Number(it.amount) : 0,
    }))
    const selectedVeh = vehicleId ? vehicles.find((v) => v.id === vehicleId) : null
    const numAmount =
      cleanAdditions.length > 0 || cleanDeductions.length > 0
        ? calculatedNet
        : Number(amount || 0)

    setErrorMsg(null)
    void pdfPreview.openPreview({
      title: `Voucher PDF Preview (${voucherNumber || 'DRAFT'})`,
      subtitle: `${customerName || supplierName || 'Beneficiary'} • Net Payout LKR ${numAmount.toLocaleString()}`,
      badgeText: 'DRAFT PREVIEW — NOT SAVED',
      filename: `${voucherNumber || 'Voucher-Preview'}.pdf`,
      generate: async () => {
        const cs = await fetchClientCompanySettingsCached()
        const previewData = buildExpenseVoucherPreviewPayload({
          voucher_number: voucherNumber || undefined,
          expense_date: expenseDate,
          category,
          description: description || billName || 'Owner Payout & Statement Voucher',
          payment_method: paymentMethod,
          supplier_name: supplierName,
          reference_number: referenceNumber,
          bill_name: billName,
          customer_name: customerName,
          customer_phone: customerPhone,
          owner_address: ownerAddress,
          account_name: accountName,
          account_number: accountNumber,
          bank_name: bankName,
          branch_name: branchName,
          vehicle_name: selectedVeh?.vehicle_name || undefined,
          vehicle_reg_no: selectedVeh?.registration_number || undefined,
          rental_period: rentalPeriod,
          additions: cleanAdditions,
          deductions: cleanDeductions,
          amount: numAmount,
          net_balance: numAmount,
          remark,
          special_notice: specialNotice,
          prepared_by: preparedBy,
          approved_by: isAuthorized ? (approvedBy || 'K. Thennakoon (Managing Director)') : 'Pending Approval',
        })
        return generateExpenseVoucherPDF(previewData, cs || undefined)
      },
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setErrorMsg(null)

    const cleanAdditions = additions.map((it) => ({
      description: String(it.description || '').trim(),
      amount: Number.isFinite(Number(it.amount)) ? Number(it.amount) : 0,
    }))
    const cleanDeductions = deductions.map((it) => ({
      description: String(it.description || '').trim(),
      amount: Number.isFinite(Number(it.amount)) ? Number(it.amount) : 0,
      ...(it.source_expense_id ? { source_expense_id: it.source_expense_id } : {}),
    }))
    const settledDeductionIds = cleanDeductions
      .map((d) => d.source_expense_id)
      .filter((id): id is string => Boolean(id))

    const numAmount =
      isVoucherMode && (cleanAdditions.length > 0 || cleanDeductions.length > 0)
        ? calculatedNet
        : Number(amount)

    if (!Number.isFinite(numAmount) || !description.trim()) {
      const msg = 'Please fill in a valid description and numeric amount.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    try {
      const res = await onSubmit({
        business_division: businessDivision,
        expense_date: expenseDate,
        billing_month: expenseDate.slice(0, 7),
        category,
        responsible_party: responsibleParty,
        description: description.trim(),
        amount: numAmount,
        payment_method: paymentMethod,
        supplier_name: supplierName.trim() || customerName.trim() || undefined,
        reference_number: referenceNumber.trim() || undefined,
        vehicle_id: vehicleId || undefined,
        voucher_number: isVoucherMode ? (voucherNumber.trim() || undefined) : undefined,
        bill_name: isVoucherMode ? (billName.trim() || undefined) : undefined,
        customer_name: isVoucherMode ? (customerName.trim() || undefined) : undefined,
        customer_phone: customerPhone.trim() || undefined,
        owner_address: ownerAddress.trim() || undefined,
        account_name: accountName.trim() || undefined,
        account_number: isVoucherMode ? (accountNumber.trim() || undefined) : undefined,
        bank_name: isVoucherMode ? (bankName.trim() || undefined) : undefined,
        branch_name: isVoucherMode ? (branchName.trim() || undefined) : undefined,
        rental_period: rentalPeriod.trim() || undefined,
        add_payments_breakdown: isVoucherMode && cleanAdditions.length > 0 ? cleanAdditions : undefined,
        deduction_breakdown: isVoucherMode && cleanDeductions.length > 0 ? cleanDeductions : undefined,
        settled_deduction_expense_ids: settledDeductionIds,
        net_balance: isVoucherMode ? numAmount : undefined,
        remark: isVoucherMode ? (remark.trim() || undefined) : undefined,
        special_notice: isVoucherMode ? (specialNotice.trim() || undefined) : undefined,
        prepared_by: preparedBy.trim() || undefined,
        approved_by: isAuthorized ? (approvedBy.trim() || 'K. Thennakoon (Managing Director)') : 'Pending Approval',
      })
      if (res && res.success === false) {
        const msg = res.error || 'Failed to record expense.'
        setErrorMsg(msg)
        toast.error(msg)
        return
      }
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to record expense.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full my-8 overflow-hidden shadow-2xl space-y-0">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
              <Plus size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                {initialData ? 'Edit Operating Expense / Owner Statement' : 'Record Operating Expense / Owner Statement'}
              </h2>
              <p className="text-[11px] text-slate-400">Log fuel, maintenance, owner payout statements, or administrative costs</p>
            </div>
          </div>
          <button type="button" onClick={() => { setErrorMsg(null); onClose() }} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-850 px-3 py-2">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Business Division Account
              </span>
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {DIVISION_META[businessDivision].label}
              </span>
            </div>
            {divisionAccess === 'both' ? (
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Expense Date <span className="text-rose-500">*</span></label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Category <span className="text-rose-500">*</span></label>
              <select
                value={category}
                onChange={(e) => {
                  const val = e.target.value
                  setCategory(val)
                  if (val === 'owner_advance') {
                    setResponsibleParty('owner')
                  }
                  if (val === 'owner_statement' || val === 'owner_payout') {
                    setIsVoucherMode(true)
                    setResponsibleParty('company')
                    if (!billName) setBillName('Owner Statement & Monthly Settlement')
                    let sIso = rentalStartDate
                    let eIso = rentalEndDate
                    if (!rentalPeriod || !sIso || !eIso) {
                      const range = parseRangeToIso(rentalPeriod, expenseDate)
                      sIso = range.startIso
                      eIso = range.endIso
                      setRentalStartDate(sIso)
                      setRentalEndDate(eIso)
                      setRentalPeriod(formatRangeFromIso(sIso, eIso))
                    }
                    if (vehicleId) {
                      void pullUnsettledOwnerDeductions(vehicleId, sIso, eIso, expenseDate)
                    }
                  }
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="fuel">Fuel / Petrol / Diesel</option>
                <option value="maintenance">Routine Vehicle Service</option>
                <option value="repair">Emergency Vehicle Repair</option>
                <option value="insurance">Insurance / Licensing</option>
                <option value="owner_advance">Owner Cash Advance (Deduct from Payout)</option>
                <option value="owner_statement">Owner Statement / Monthly Payout (Voucher)</option>
                <option value="owner_payout">Owner Payout Disbursement</option>
                <option value="driver_allowance">Driver Allowance / Food</option>
                <option value="accommodation">Accommodation / Hotel</option>
                <option value="toll_parking">Highway Toll / Parking</option>
                <option value="office">Office Supplies / Admin</option>
                <option value="marketing">Marketing / Advertising</option>
                <option value="utilities">Utilities / Telecom</option>
                <option value="other">Other Expense</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Responsible Party <span className="text-rose-500">*</span>
              </label>
              <select
                value={responsibleParty}
                onChange={(e) => setResponsibleParty(e.target.value as 'company' | 'owner' | 'customer')}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="company">Company Expense</option>
                <option value="owner">Vehicle Owner (Auto-Deduct on Payout)</option>
                <option value="customer">Customer Recoverable</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Amount (LKR) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 15000"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white"
                required={!isVoucherMode || (additions.length === 0 && deductions.length === 0)}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold"
              >
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Company Card</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Description / Particulars <span className="text-rose-500">*</span></label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Diesel fuel refill for Toyota KDH WP-6542 or Monthly Owner Payout"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              required
            />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Vehicle (Auto-Fills Owner &amp; Bank Details)
              </label>
              <SearchableVehicleCombobox
                vehicles={vehicles}
                value={vehicleId}
                onChange={(vid) => handleVehicleChange(vid)}
                availableOnly={false}
                placeholder="Search vehicle by Reg No, Model, or Code..."
                triggerPlaceholder="-- Optional: Select Vehicle (Auto-Fills Owner) --"
                emptyOptionLabel="-- No Vehicle / General Expense --"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Supplier / Payee</label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g. Ceypetco Station"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">Bill / Receipt Ref</label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. REC-8877"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Toggle for Structured Voucher Details */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setIsVoucherMode(!isVoucherMode)}
              className="w-full p-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/20 text-amber-600 dark:text-amber-400 font-bold flex items-center justify-between cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2">
                <FileText size={16} />
                <span>Detailed Payment Voucher & Banking Breakdown</span>
              </div>
              {isVoucherMode ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </div>

          {/* Expanded Voucher Breakdown Section */}
          {isVoucherMode && (
            <div className="p-4 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-750 rounded-2xl space-y-4 animate-in fade-in duration-200">
              <h3 className="font-bold text-slate-800 dark:text-slate-200 text-xs border-b border-slate-200 dark:border-slate-700 pb-2">
                Structured Voucher & Owner Statement Details
              </h3>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Voucher No</label>
                  <input
                    type="text"
                    value={voucherNumber}
                    onChange={(e) => setVoucherNumber(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Bill Name</label>
                  <input
                    type="text"
                    value={billName}
                    onChange={(e) => setBillName(e.target.value)}
                    placeholder="e.g. Owner Statement Settlement"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Customer / Payee Name</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. K. A. Perera"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  />
                </div>
              </div>

              {/* Owner / Beneficiary Contact & Address */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Mobile / Phone</label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. 0771234567"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Owner Address</label>
                  <input
                    type="text"
                    value={ownerAddress}
                    onChange={(e) => setOwnerAddress(e.target.value)}
                    placeholder="e.g. No. 45, High Level Rd, Colombo"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Dual Interactive Date Pickers for Rental Period */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Rental Period: From</label>
                  <input
                    type="date"
                    value={rentalStartDate}
                    onChange={(e) => {
                      const val = e.target.value
                      setRentalStartDate(val)
                      if (val && rentalEndDate) {
                        setRentalPeriod(formatRangeFromIso(val, rentalEndDate))
                      }
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Rental Period: To</label>
                  <input
                    type="date"
                    value={rentalEndDate}
                    onChange={(e) => {
                      const val = e.target.value
                      setRentalEndDate(val)
                      if (rentalStartDate && val) {
                        setRentalPeriod(formatRangeFromIso(rentalStartDate, val))
                      }
                    }}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-medium"
                  />
                </div>
              </div>

              {/* Bank Account Info */}
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Account Name</label>
                  <input
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="K. A. Perera"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Commercial Bank"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Branch Name</label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Kohuwala Branch"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Account Number</label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="8004556100"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {/* Add Payments (+ Line Items) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Add Payments / Earnings (+)</span>
                  <button
                    type="button"
                    onClick={handleAddAddition}
                    className="text-[10px] font-bold px-2 py-1 bg-emerald-500/10 text-emerald-600 rounded-lg hover:bg-emerald-500/20 cursor-pointer"
                  >
                    + Add Item
                  </button>
                </div>
                {additions.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Item Description (e.g. Base Hire Rate)"
                      value={item.description}
                      onChange={(e) => handleUpdateAddition(idx, 'description', e.target.value)}
                      className="flex-1 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Amount"
                      value={item.amount || ''}
                      onChange={(e) => handleUpdateAddition(idx, 'amount', Number(e.target.value))}
                      className="w-28 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-right"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveAddition(idx)}
                      className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Deductions (- Line Items) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    Deductions (− Maintenance, Repairs, Renewals &amp; Advances)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {vehicleId && (
                      <button
                        type="button"
                        disabled={pullingDeductions}
                        onClick={() => void pullUnsettledOwnerDeductions(vehicleId)}
                        className="text-[10px] font-bold px-2.5 py-1 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-lg hover:bg-amber-500/25 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={11} className={pullingDeductions ? 'animate-spin' : ''} />
                        <span>{pullingDeductions ? 'Pulling...' : 'Pull Unsettled Owner Expenses'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddDeduction}
                      className="text-[10px] font-bold px-2 py-1 bg-rose-500/10 text-rose-600 rounded-lg hover:bg-rose-500/20 cursor-pointer"
                    >
                      + Add Deduction
                    </button>
                  </div>
                </div>
                {deductions.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Deduction Description (e.g. Repair Deduction)"
                      value={item.description}
                      onChange={(e) => handleUpdateDeduction(idx, 'description', e.target.value)}
                      className="flex-1 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                    {item.source_expense_id && (
                      <span className="px-1.5 py-1 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[9px] font-bold uppercase whitespace-nowrap">
                        Auto-Pulled
                      </span>
                    )}
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Amount"
                      value={item.amount || ''}
                      onChange={(e) => handleUpdateDeduction(idx, 'amount', Number(e.target.value))}
                      className="w-28 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-right text-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveDeduction(idx)}
                      className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Net Owner Payout Live Calculation Bar */}
              <div className="p-3.5 rounded-xl bg-slate-900 text-white grid grid-cols-3 gap-3 text-center">
                <div>
                  <span className="text-[10px] uppercase text-slate-400 font-bold block">Gross Earnings (+)</span>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    LKR {totalAdditions.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 font-bold block">Deductions (−)</span>
                  <span className="font-mono font-bold text-rose-400 text-sm">
                    - LKR {totalDeductions.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-amber-400 font-bold block">Net Owner Payout</span>
                  <span className="font-mono font-black text-amber-400 text-sm">
                    LKR {calculatedNet.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Remarks & Signatures */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="General remarks or notes"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Special Notice</label>
                  <textarea
                    rows={2}
                    value={specialNotice}
                    onChange={(e) => setSpecialNotice(e.target.value)}
                    placeholder="Special terms or notice to beneficiary"
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-rose-500 font-medium"
                  />
                </div>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700 dark:text-slate-300 text-xs">
                  <input
                    type="checkbox"
                    checked={isAuthorized}
                    onChange={(e) => setIsAuthorized(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Authorize & Approve Voucher (Disbursement Authorized)</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Prepared By</label>
                  <input
                    type="text"
                    value={preparedBy}
                    onChange={(e) => setPreparedBy(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Approved By</label>
                  <input
                    type="text"
                    disabled={!isAuthorized}
                    value={isAuthorized ? approvedBy : 'Pending Approval'}
                    onChange={(e) => setApprovedBy(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs disabled:opacity-60 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            {(isVoucherMode || category === 'owner_payout' || category === 'owner_statement') && (
              <button
                type="button"
                onClick={handlePreviewVoucherPdf}
                disabled={loading}
                className="px-4 py-2 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs hover:bg-amber-500/20 flex items-center gap-1.5 cursor-pointer"
              >
                <FileText size={14} />
                <span>Preview Voucher PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => { setErrorMsg(null); onClose() }}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-xl text-xs shadow-xs transition-all cursor-pointer"
            >
              {loading ? 'Saving...' : initialData ? 'Update Expense' : 'Record Expense'}
            </button>
          </div>
        </form>
      </div>
      <DocumentPdfPreviewModal
        isOpen={pdfPreview.isOpen}
        onClose={pdfPreview.closePreview}
        title={pdfPreview.title}
        subtitle={pdfPreview.subtitle}
        badgeText={pdfPreview.badgeText}
        blobUrl={pdfPreview.blobUrl}
        filename={pdfPreview.filename}
        isGenerating={pdfPreview.isGenerating}
        error={pdfPreview.error}
        saveNowLabel={initialData ? 'Update Voucher Now' : 'Record Payout Voucher'}
        isSaving={loading}
        onSaveNow={() => {
          pdfPreview.closePreview()
          void handleSubmit({ preventDefault: () => {} } as React.FormEvent)
        }}
      />
    </div>
  )
}
