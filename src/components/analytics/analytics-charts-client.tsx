'use client'

import Link from 'next/link'
import { BarChart3, Car, Users, Fuel, Wrench, TrendingUp, FileCheck2 } from 'lucide-react'
import type { AnalyticsDashboardData } from '@/lib/analytics/analytics-service'

interface AnalyticsChartsClientProps {
  data: AnalyticsDashboardData
}

export function AnalyticsChartsClient({ data }: AnalyticsChartsClientProps) {
  const maxMonthlyVal = Math.max(
    1,
    ...data.monthlyTrend.flatMap((m) => [m.revenue, m.expenses])
  )
  const hasTrendActivity = data.monthlyTrend.some((m) => m.revenue > 0 || m.expenses > 0)

  return (
    <div className="space-y-6">
      {/* Row 1: Fleet Utilization & Bookings Funnel Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
            <span>Fleet Utilization</span>
            <Car size={14} className="text-amber-500" />
          </div>
          <div className="font-mono font-black text-2xl text-slate-900 dark:text-white">
            {data.fleet.utilizationPct}%
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 rounded-full transition-all"
              style={{ width: `${data.fleet.utilizationPct}%` }}
            />
          </div>
          <div className="text-[10px] text-slate-400">
            {data.fleet.currentlyOnTrip} on-trip &bull; {data.fleet.availableCount} available of {data.fleet.totalActiveFleet}
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
            <span>Active Agreements</span>
            <FileCheck2 size={14} className="text-emerald-500" />
          </div>
          <div className="font-mono font-black text-2xl text-emerald-500">{data.fleet.activeAgreementsCount}</div>
          <div className="text-[10px] text-slate-400">
            {data.bookingsFunnel.agreementsTotal} created in selected period
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
            <span>Bookings &amp; Conversion</span>
            <TrendingUp size={14} className="text-blue-500" />
          </div>
          <div className="font-mono font-black text-2xl text-blue-500">{data.bookingsFunnel.bookingsTotal}</div>
          <div className="text-[10px] text-slate-400">
            {data.bookingsFunnel.quotationsTotal} quotes ({data.bookingsFunnel.conversionRatePct}% converted)
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
            <span>Period Fuel Spend</span>
            <Fuel size={14} className="text-cyan-500" />
          </div>
          <div className="font-mono font-black text-xl text-cyan-500">
            LKR {data.fleet.totalFuelCostPeriod.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400">
            {data.fleet.totalFuelLitersPeriod.toFixed(1)} L
            {data.fleet.avgFleetKmPerLiter > 0 ? ` • ${data.fleet.avgFleetKmPerLiter} KM/L avg` : ''}
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
            <span>Customers</span>
            <Users size={14} className="text-purple-500" />
          </div>
          <div className="font-mono font-black text-2xl text-purple-500">{data.customers.totalCustomers}</div>
          <div className="text-[10px] text-slate-400">
            +{data.customers.newCustomersInPeriod} new in period
          </div>
        </div>
      </div>

      {/* Row 2: 6-Month Revenue vs Expenses Bar Chart & Expense Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 size={16} className="text-amber-500" />
                <span>6-Month Collected Revenue vs Operating Expenses</span>
              </h2>
              <p className="text-[11px] text-slate-400">Monthly cash flow performance based on completed payments and approved expenses.</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-emerald-500">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> Collected
              </span>
              <span className="flex items-center gap-1.5 text-rose-500">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> Expenses
              </span>
            </div>
          </div>

          {!hasTrendActivity ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800 text-center px-4">
              <BarChart3 size={24} className="text-slate-400 mb-2" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">No Revenue or Expense Transactions Yet</p>
              <p className="text-[11px] text-slate-400 mt-1">
                Monthly comparison bars populate automatically as customer payments and expenses are recorded.
              </p>
            </div>
          ) : (
            <div className="h-56 pt-4 flex items-end justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
              {data.monthlyTrend.map((m) => {
                const revHeight = Math.max(m.revenue > 0 ? 6 : 0, Math.round((m.revenue / maxMonthlyVal) * 100))
                const expHeight = Math.max(m.expenses > 0 ? 6 : 0, Math.round((m.expenses / maxMonthlyVal) * 100))
                return (
                  <div key={m.monthKey} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                    <div className="w-full flex items-end justify-center gap-1.5 h-44">
                      <div
                        title={`Collected Revenue (${m.label}): LKR ${m.revenue.toLocaleString()}`}
                        className="w-4 sm:w-6 bg-emerald-500 hover:bg-emerald-400 rounded-t-md transition-all"
                        style={{ height: `${revHeight}%` }}
                      />
                      <div
                        title={`Operating Expenses (${m.label}): LKR ${m.expenses.toLocaleString()}`}
                        className="w-4 sm:w-6 bg-rose-500 hover:bg-rose-400 rounded-t-md transition-all"
                        style={{ height: `${expHeight}%` }}
                      />
                    </div>
                    <div className="text-center">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">{m.label}</div>
                      <div className="text-[9px] font-mono text-slate-400">
                        Net {m.net >= 0 ? '+' : ''}
                        {Math.round(m.net / 1000)}k
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Expense Breakdown */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Expense Breakdown</h2>
            <Link href="/dashboard/expenses" className="text-[11px] font-bold text-amber-500 hover:underline">
              View All
            </Link>
          </div>

          {data.expenseBreakdown.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800 text-center px-4">
              <Wrench size={20} className="text-slate-400 mb-1.5" />
              <p className="text-xs font-semibold text-slate-500">No expenses logged in this period</p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.expenseBreakdown.slice(0, 6).map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {cat.label} <span className="text-[10px] text-slate-400">({cat.count})</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      LKR {cat.amount.toLocaleString()}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full"
                      style={{ width: `${Math.max(4, cat.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Vehicle ROI & Profitability Leaderboard + Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">Vehicle Profitability &amp; Cost Contribution</h2>
              <p className="text-[11px] text-slate-400">Rental revenue vs fuel &amp; completed maintenance per active vehicle in selected period.</p>
            </div>
            <Link href="/dashboard/vehicles" className="text-[11px] font-bold text-amber-500 hover:underline">
              Manage Fleet
            </Link>
          </div>
          {data.vehicleProfitability.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No active fleet vehicles registered yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">Vehicle</th>
                    <th className="py-2.5 px-3 text-right">Trips</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-3 text-right">Fuel</th>
                    <th className="py-2.5 px-3 text-right">Maint.</th>
                    <th className="py-2.5 px-4 text-right">Net Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.vehicleProfitability.slice(0, 10).map((row) => (
                    <tr key={row.vehicleId} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/40">
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{row.vehicleName}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {row.registrationNumber} &bull; {row.ownershipType}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{row.tripsCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        LKR {row.revenue.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                        LKR {row.fuelCost.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-500">
                        LKR {row.maintenanceCost.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-black">
                        <span className={row.netContribution >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                          LKR {row.netContribution.toLocaleString()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Customers Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Top Customers (Period)</h2>
            <Link href="/dashboard/customers" className="text-[11px] font-bold text-amber-500 hover:underline">
              Customers
            </Link>
          </div>
          {data.customers.topCustomers.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-850/50 border border-dashed border-slate-200 dark:border-slate-800 text-center px-4">
              <Users size={20} className="text-slate-400 mb-1.5" />
              <p className="text-xs font-semibold text-slate-500">No billed customer invoices in this period</p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.customers.topCustomers.map((c, idx) => (
                <div
                  key={c.customerId}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {idx + 1}. {c.fullName}
                    </div>
                    <div className="text-[10px] text-slate-400 capitalize">
                      {c.customerType} &bull; {c.invoicesCount} invoice(s)
                    </div>
                  </div>
                  <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    LKR {c.totalBilled.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
