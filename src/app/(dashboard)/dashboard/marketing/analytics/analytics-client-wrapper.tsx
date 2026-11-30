'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BarChart3, TrendingUp, Users, ArrowUpRight } from 'lucide-react'
import type { MarketingAnalyticsBundle } from '@/lib/marketing/marketing-service'

interface AnalyticsClientWrapperProps {
  data: MarketingAnalyticsBundle
}

type TrendMetricKey =
  | 'reach_views'
  | 'engagements'
  | 'total_followers'
  | 'inquiries_generated'
  | 'ad_spend_lkr'

const TREND_METRICS: Array<{ key: TrendMetricKey; label: string; color: string }> = [
  { key: 'reach_views', label: 'Reach / Views', color: 'bg-amber-400' },
  { key: 'engagements', label: 'Engagements', color: 'bg-blue-500' },
  { key: 'total_followers', label: 'Total Followers', color: 'bg-emerald-500' },
  { key: 'inquiries_generated', label: 'Inquiries', color: 'bg-violet-500' },
  { key: 'ad_spend_lkr', label: 'Ad Spend (LKR)', color: 'bg-rose-500' },
]

export function AnalyticsClientWrapper({ data }: AnalyticsClientWrapperProps) {
  const [selectedMetric, setSelectedMetric] = useState<TrendMetricKey>('reach_views')

  const { summary, totalLeads, convertedLeads, leadConversionRate, leadSourceBreakdown, monthlyTrends, platformTotals } =
    data

  const metricMeta = TREND_METRICS.find((m) => m.key === selectedMetric) || TREND_METRICS[0]
  const maxTrendVal = Math.max(
    1,
    ...monthlyTrends.map((t) => Number(t[selectedMetric] || 0))
  )

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-amber-500">Total CRM Leads</span>
          <div className="font-mono font-black text-slate-900 dark:text-white text-2xl">{totalLeads}</div>
          <span className="text-[10px] text-slate-400 block">{convertedLeads} converted to client / won</span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-blue-500">Lead Conversion Rate</span>
          <div className="font-mono font-black text-blue-500 text-2xl">{leadConversionRate}%</div>
          <span className="text-[10px] text-slate-400 block">Leads Converted / Total Leads</span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-emerald-500">Attributed Revenue</span>
          <div className="font-mono font-black text-slate-900 dark:text-white text-xl">
            LKR {summary.attributedRevenue.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400 block">Completed Incoming Payments</span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-rose-500">Campaign Spend</span>
          <div className="font-mono font-black text-rose-500 text-xl">
            LKR {summary.totalSpend.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400 block">{summary.activeCampaigns} active campaigns</span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-violet-500">ROAS</span>
          <div className="font-mono font-black text-violet-500 text-2xl">{summary.roas}</div>
          <span className="text-[10px] text-slate-400 block">Revenue / Campaign Spend</span>
        </div>
      </div>

      {/* Lead Source Breakdown + Multi-Month Social Media Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Live Lead Source Breakdown */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Users size={16} className="text-amber-500" />
              <span>Lead Source Breakdown &amp; Conversion</span>
            </h2>
            <Link
              href="/dashboard/leads"
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
            >
              View Leads <ArrowUpRight size={13} />
            </Link>
          </div>

          <div className="space-y-3">
            {leadSourceBreakdown.map((item) => (
              <div key={item.sourceKey} className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{item.label}</span>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="font-bold text-slate-900 dark:text-white">{item.totalLeads} leads</span>
                    <span className="text-slate-400">({item.sharePct}%)</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                      {item.conversionRate}% conv.
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all"
                    style={{ width: `${Math.max(item.totalLeads > 0 ? 4 : 0, item.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Multi-Month Social Media Growth Trends */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <TrendingUp size={16} className="text-emerald-500" />
              <span>Multi-Month Social Media Growth</span>
            </h2>
            <Link
              href="/dashboard/marketing/social"
              className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
            >
              Update Metrics <ArrowUpRight size={13} />
            </Link>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TREND_METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMetric(m.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                  selectedMetric === m.key
                    ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {monthlyTrends.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 italic">
              No monthly social media metrics recorded yet. Add numbers inside the Social Media tab to visualize multi-month trends.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-end gap-3 h-44 pt-4 px-2 border-b border-slate-200 dark:border-slate-800">
                {monthlyTrends.map((pt) => {
                  const val = Number(pt[selectedMetric] || 0)
                  const heightPct = Math.max(8, Math.round((val / maxTrendVal) * 100))
                  return (
                    <div key={pt.report_month} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
                      <span className="text-[10px] font-mono font-bold text-slate-700 dark:text-slate-300">
                        {val.toLocaleString()}
                      </span>
                      <div
                        className={`w-full max-w-[44px] rounded-t-lg transition-all ${metricMeta.color}`}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] font-mono text-slate-500">{pt.report_month}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Platform Performance Rollup */}
      {platformTotals.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <BarChart3 size={16} className="text-blue-500" />
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              Cumulative Platform Rollup
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase text-[10px]">
                  <th className="py-2.5 px-4">Platform</th>
                  <th className="py-2.5 px-4 text-right">Total Reach / Views</th>
                  <th className="py-2.5 px-4 text-right">Engagements</th>
                  <th className="py-2.5 px-4 text-right">Latest Followers</th>
                  <th className="py-2.5 px-4 text-right">Inquiries</th>
                  <th className="py-2.5 px-4 text-right">Ad Spend (LKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                {platformTotals.map((p) => (
                  <tr key={p.platform}>
                    <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">{p.platform}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{p.reach_views.toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{p.engagements.toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{p.total_followers.toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-amber-500">
                      {p.inquiries_generated.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {p.ad_spend_lkr.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
