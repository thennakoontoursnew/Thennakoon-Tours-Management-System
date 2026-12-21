import { Building2, Car, CheckCircle2, Layers } from 'lucide-react'

export interface DivisionAccountTotals {
  invoiced: number
  collected: number
  expenses: number
  netProfit: number
  balanceDue: number
  invoicesCount?: number
  bookingsCount?: number
}

export interface DualDivisionComparisonData {
  rentACar: DivisionAccountTotals
  hiring: DivisionAccountTotals
  combined: DivisionAccountTotals
}

function fmtLkr(val: number): string {
  const safe = Number.isFinite(val) ? val : 0
  return `LKR ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function OverallDivisionSummaryCard({
  comparison,
  periodLabel = 'Selected Period',
}: {
  comparison: DualDivisionComparisonData
  periodLabel?: string
}) {
  const cols = [
    {
      key: 'rent_a_car',
      title: 'Rent-a-Car Account',
      subtitle: 'Self-Drive Division',
      icon: Car,
      data: comparison.rentACar,
      cardCls:
        'border-amber-300/80 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/15',
      titleCls: 'text-amber-700 dark:text-amber-400',
      badgeCls: 'bg-amber-400 text-slate-950',
    },
    {
      key: 'hiring',
      title: 'Hiring (W/D) Account',
      subtitle: 'With Driver & Tours Division',
      icon: Building2,
      data: comparison.hiring,
      cardCls:
        'border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/15',
      titleCls: 'text-emerald-700 dark:text-emerald-400',
      badgeCls: 'bg-emerald-600 text-white',
    },
    {
      key: 'combined',
      title: 'Combined Company Total',
      subtitle: 'Overall Company Consolidation',
      icon: Layers,
      data: comparison.combined,
      cardCls:
        'border-indigo-300/80 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/20',
      titleCls: 'text-indigo-700 dark:text-indigo-400',
      badgeCls: 'bg-indigo-600 text-white',
    },
  ] as const

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={16} className="text-indigo-500" />
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
              Overall Dual-Division Account Summary ({periodLabel})
            </h2>
            <p className="text-[11px] text-slate-500">
              Isolated division ledgers (Rent-a-Car vs. Hiring W/D) with consolidated company totals.
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
          Owner &amp; Accounts View
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cols.map((col) => {
          const Icon = col.icon
          const d = col.data
          return (
            <div key={col.key} className={`rounded-xl border p-4 space-y-3 ${col.cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className={`text-xs font-black uppercase tracking-wide ${col.titleCls}`}>
                    {col.title}
                  </h3>
                  <p className="text-[10px] text-slate-500">{col.subtitle}</p>
                </div>
                <span className={`p-1.5 rounded-lg ${col.badgeCls}`}>
                  <Icon size={14} />
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Income / Collected</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {fmtLkr(d.collected)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Total Invoiced</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {fmtLkr(d.invoiced)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Expenses</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    - {fmtLkr(d.expenses)}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">Net Profit</span>
                  <span
                    className={`font-mono font-black ${
                      d.netProfit >= 0
                        ? 'text-slate-900 dark:text-white'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {fmtLkr(d.netProfit)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    Balance Due / AR
                  </span>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                    {fmtLkr(d.balanceDue)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
