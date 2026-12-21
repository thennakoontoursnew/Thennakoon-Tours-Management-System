import { createClient } from '@/lib/supabase/server'
import { FileBarChart } from 'lucide-react'
import { getServerDivisionContext } from '@/lib/divisions/division-server'
import {
  getDivisionScopedAgingReport,
  getDivisionScopedCustomerStatement,
  getDivisionScopedFinanceSummary,
  getDivisionScopedPaymentMethods,
  getDualDivisionFinanceComparison,
} from '@/lib/finance/division-finance-service'
import { OverallDivisionSummaryCard } from '@/components/finance/overall-division-summary-card'
import { DivisionBadge } from '@/components/divisions/division-badge'
import { FinanceReportsClient } from './reports-client'

interface PageProps {
  searchParams: Promise<{ period?: string; customer_id?: string }>
}

export default async function FinanceReportsPage({ searchParams }: PageProps) {
  const { period = 'this_month', customer_id } = await searchParams
  const supabase = await createClient()

  // Fetch Customers for Statement dropdown
  const { data: customersList } = await supabase
    .from('customers')
    .select('id, full_name, company_name, mobile')
    .eq('is_archived', false)
    .order('full_name', { ascending: true })

  const customers = customersList || []
  const targetCustomerId = customer_id || (customers[0]?.id ?? '')
  const divCtx = await getServerDivisionContext(supabase, { allowOverall: true })

  const [kpis, paymentMethods, agingReport, customerStatement, divisionComparison] = await Promise.all([
    getDivisionScopedFinanceSummary(supabase, period, divCtx.activeView),
    getDivisionScopedPaymentMethods(supabase, period, divCtx.activeView),
    getDivisionScopedAgingReport(supabase, divCtx.activeView),
    targetCustomerId
      ? getDivisionScopedCustomerStatement(supabase, targetCustomerId, divCtx.activeView)
      : Promise.resolve(undefined),
    divCtx.activeView === 'overall'
      ? getDualDivisionFinanceComparison(supabase, period)
      : Promise.resolve(null),
  ])

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <div className="flex items-center gap-2">
        {divCtx.activeView === 'overall' ? (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
            Overall Consolidated Financial Reports
          </span>
        ) : (
          <DivisionBadge division={divCtx.activeView} />
        )}
      </div>

      {divisionComparison && (
        <OverallDivisionSummaryCard
          comparison={divisionComparison}
          periodLabel={period.replace(/_/g, ' ')}
        />
      )}

      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-400/10 text-amber-500 dark:text-amber-400">
            <FileBarChart size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">Finance Reports & Statements</h1>
            <p className="text-xs text-slate-500 mt-0.5">Financial overview, collection analysis, customer ledger statements & AR aging report.</p>
          </div>
        </div>
      </div>

      <FinanceReportsClient
        initialKPIs={kpis}
        paymentMethods={paymentMethods}
        agingReport={agingReport}
        customers={customers}
        initialStatement={customerStatement}
        currentPeriod={period}
        currentCustomerId={targetCustomerId}
        activeDivision={divCtx.activeView}
      />
    </div>
  )
}
