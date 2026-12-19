'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  Save,
  Printer,
  Download,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Eye,
  Edit3,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Share2,
} from 'lucide-react'
import {
  upsertMonthlySocialMetricsAction,
  MonthlySocialMetricRowInput,
} from '../marketing-actions'
import {
  archiveJsPdfInBackground,
  buildPcloudPdfFilename,
} from '@/lib/storage/pcloud-client-archive'

const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn'] as const
type SocialPlatform = (typeof PLATFORMS)[number]

export interface SocialMetricRow {
  id?: string
  report_month: string
  platform: SocialPlatform
  reach_views: number
  engagements: number
  new_followers: number
  total_followers: number
  inquiries_generated: number
  ad_spend_lkr: number
  top_performing_post?: string | null
  next_month_action_plan?: string | null
}

interface SocialAccountRow {
  id: string
  platform: string
  account_name: string
  account_handle?: string | null
  data_source?: string | null
}

interface SocialClientWrapperProps {
  selectedMonth: string
  previousMonth: string
  currentRows: SocialMetricRow[]
  previousRows: SocialMetricRow[]
  accounts: SocialAccountRow[]
  companyInfo: {
    company_name: string
    address: string
    phone_primary: string
    email: string
  }
  schemaMissing?: boolean
}

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-')
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split('-')
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1))
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function calcMoM(curr: number, prev: number): { label: string; direction: 'up' | 'down' | 'flat' } {
  if (prev === 0 && curr === 0) return { label: '0.0%', direction: 'flat' }
  if (prev === 0 && curr > 0) return { label: '+100%', direction: 'up' }
  const pct = ((curr - prev) / Math.abs(prev)) * 100
  const sign = pct > 0 ? '+' : ''
  return {
    label: `${sign}${pct.toFixed(1)}%`,
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
  }
}

function MoMBadge({ curr, prev }: { curr: number; prev: number }) {
  const { label, direction } = calcMoM(curr, prev)
  if (direction === 'up') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold">
        <TrendingUp size={10} /> {label}
      </span>
    )
  }
  if (direction === 'down') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-500 text-[10px] font-mono font-bold">
        <TrendingDown size={10} /> {label}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-mono font-bold">
      <Minus size={10} /> {label}
    </span>
  )
}

export function SocialClientWrapper({
  selectedMonth,
  previousMonth,
  currentRows,
  previousRows,
  accounts,
  companyInfo,
  schemaMissing = false,
}: SocialClientWrapperProps) {
  const router = useRouter()

  const initialMatrix = useMemo<MonthlySocialMetricRowInput[]>(() => {
    return PLATFORMS.map((plat) => {
      const existing = currentRows.find((r) => r.platform === plat)
      return {
        platform: plat,
        reach_views: Number(existing?.reach_views || 0),
        engagements: Number(existing?.engagements || 0),
        new_followers: Number(existing?.new_followers || 0),
        total_followers: Number(existing?.total_followers || 0),
        inquiries_generated: Number(existing?.inquiries_generated || 0),
        ad_spend_lkr: Number(existing?.ad_spend_lkr || 0),
        top_performing_post: existing?.top_performing_post || '',
      }
    })
  }, [currentRows])

  const initialActionPlan =
    currentRows.find((r) => r.next_month_action_plan)?.next_month_action_plan || ''

  const [rows, setRows] = useState<MonthlySocialMetricRowInput[]>(initialMatrix)
  const [actionPlan, setActionPlan] = useState<string>(initialActionPlan)
  const [reportView, setReportView] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleMonthChange = (nextMonth: string) => {
    if (!nextMonth) return
    router.push(`/dashboard/marketing/social?month=${nextMonth}`)
  }

  const updateRowField = (
    platform: SocialPlatform,
    field: keyof MonthlySocialMetricRowInput,
    value: string | number
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.platform === platform ? { ...r, [field]: value } : r))
    )
  }

  const totals = useMemo(() => {
    const sumCurr = rows.reduce(
      (acc, r) => ({
        reach: acc.reach + Number(r.reach_views || 0),
        engagements: acc.engagements + Number(r.engagements || 0),
        newFollowers: acc.newFollowers + Number(r.new_followers || 0),
        totalFollowers: acc.totalFollowers + Number(r.total_followers || 0),
        inquiries: acc.inquiries + Number(r.inquiries_generated || 0),
        spend: acc.spend + Number(r.ad_spend_lkr || 0),
      }),
      { reach: 0, engagements: 0, newFollowers: 0, totalFollowers: 0, inquiries: 0, spend: 0 }
    )

    const sumPrev = previousRows.reduce(
      (acc, r) => ({
        reach: acc.reach + Number(r.reach_views || 0),
        engagements: acc.engagements + Number(r.engagements || 0),
        newFollowers: acc.newFollowers + Number(r.new_followers || 0),
        totalFollowers: acc.totalFollowers + Number(r.total_followers || 0),
        inquiries: acc.inquiries + Number(r.inquiries_generated || 0),
        spend: acc.spend + Number(r.ad_spend_lkr || 0),
      }),
      { reach: 0, engagements: 0, newFollowers: 0, totalFollowers: 0, inquiries: 0, spend: 0 }
    )

    return { sumCurr, sumPrev }
  }, [rows, previousRows])

  const handleSave = async () => {
    setSaving(true)
    setToast(null)
    try {
      const res = await upsertMonthlySocialMetricsAction({
        report_month: selectedMonth,
        rows,
        next_month_action_plan: actionPlan,
      })
      if (!res.success) {
        setToast({ type: 'error', text: res.error || 'Failed to save monthly metrics.' })
        return
      }
      setToast({
        type: 'success',
        text: `Social Media metrics for ${formatMonthLabel(selectedMonth)} saved!`,
      })
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const monthTitle = formatMonthLabel(selectedMonth)
    const prevTitle = formatMonthLabel(previousMonth)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(15, 23, 42)
    doc.text(companyInfo.company_name.toUpperCase(), 14, 18)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(71, 85, 105)
    doc.text(`${companyInfo.address} • ${companyInfo.phone_primary} • ${companyInfo.email}`, 14, 23.5)

    doc.setDrawColor(245, 158, 11)
    doc.setLineWidth(0.7)
    doc.line(14, 27, 196, 27)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(15, 23, 42)
    doc.text(`MONTHLY SOCIAL MEDIA PERFORMANCE REPORT — ${monthTitle.toUpperCase()}`, 14, 35)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(100, 116, 139)
    doc.text(`Compared against Previous Month: ${prevTitle}`, 14, 40.5)

    const { sumCurr, sumPrev } = totals
    autoTable(doc, {
      startY: 45,
      head: [['Executive Metric', monthTitle, prevTitle, 'MoM Change']],
      body: [
        ['Total Reach / Views', sumCurr.reach.toLocaleString(), sumPrev.reach.toLocaleString(), calcMoM(sumCurr.reach, sumPrev.reach).label],
        ['Total Engagements', sumCurr.engagements.toLocaleString(), sumPrev.engagements.toLocaleString(), calcMoM(sumCurr.engagements, sumPrev.engagements).label],
        ['New Followers Added', `+${sumCurr.newFollowers.toLocaleString()}`, `+${sumPrev.newFollowers.toLocaleString()}`, calcMoM(sumCurr.newFollowers, sumPrev.newFollowers).label],
        ['Total Followers', sumCurr.totalFollowers.toLocaleString(), sumPrev.totalFollowers.toLocaleString(), calcMoM(sumCurr.totalFollowers, sumPrev.totalFollowers).label],
        ['Inquiries Generated', sumCurr.inquiries.toLocaleString(), sumPrev.inquiries.toLocaleString(), calcMoM(sumCurr.inquiries, sumPrev.inquiries).label],
        ['Total Ad Spend (LKR)', `LKR ${sumCurr.spend.toLocaleString()}`, `LKR ${sumPrev.spend.toLocaleString()}`, calcMoM(sumCurr.spend, sumPrev.spend).label],
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
    })

    const tableY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 95) + 8

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(15, 23, 42)
    doc.text('Platform Breakdown', 14, tableY)

    autoTable(doc, {
      startY: tableY + 3,
      head: [['Platform', 'Reach/Views', 'Engagements', 'New Fol.', 'Total Fol.', 'Inquiries', 'Ad Spend (LKR)', 'MoM Reach']],
      body: rows.map((r) => {
        const p = previousRows.find((pr) => pr.platform === r.platform)
        return [
          r.platform,
          Number(r.reach_views || 0).toLocaleString(),
          Number(r.engagements || 0).toLocaleString(),
          Number(r.new_followers || 0).toLocaleString(),
          Number(r.total_followers || 0).toLocaleString(),
          Number(r.inquiries_generated || 0).toLocaleString(),
          Number(r.ad_spend_lkr || 0).toLocaleString(),
          calcMoM(Number(r.reach_views || 0), Number(p?.reach_views || 0)).label,
        ]
      }),
      theme: 'striped',
      headStyles: { fillColor: [245, 158, 11], textColor: [15, 23, 42], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 2.2 },
    })

    let notesY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 165) + 8
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.text('Top Performing Content Highlights', 14, notesY)
    notesY += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)

    const highlightLines = rows
      .filter((r) => r.top_performing_post?.trim())
      .map((r) => `• ${r.platform}: ${r.top_performing_post?.trim()}`)

    const hlText = highlightLines.length > 0 ? highlightLines.join('\n') : 'No top-performing content notes entered.'
    const hlSplit = doc.splitTextToSize(hlText, 180)
    doc.text(hlSplit, 14, notesY)
    notesY += hlSplit.length * 4.5 + 6

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.text('Next Month Action Plan', 14, notesY)
    notesY += 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    const planSplit = doc.splitTextToSize(actionPlan.trim() || 'No action plan notes entered.', 180)
    doc.text(planSplit, 14, notesY)

    doc.save(`Social-Media-Report-${selectedMonth}.pdf`)
    archiveJsPdfInBackground(doc, {
      filename: buildPcloudPdfFilename(
        'Report',
        `Social-Media-${selectedMonth}`,
        selectedMonth
      ),
      category: 'Reports',
      logDownload: true,
      referenceCode: `SM-${selectedMonth}`,
    })
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      <style jsx global>{`
        @media print {
          aside,
          header,
          nav,
          .no-print {
            display: none !important;
          }
          body {
            background: #ffffff !important;
          }
          main {
            padding: 0 !important;
            margin: 0 !important;
          }
        }
      `}</style>

      {schemaMissing && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2.5 no-print">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <div>
            <strong className="block">Database Migration Pending</strong>
            The <code>social_media_monthly_metrics</code> table migration needs to be applied to Supabase before saving monthly metrics.
          </div>
        </div>
      )}

      {/* Control Bar (Hidden in Print) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleMonthChange(shiftMonth(selectedMonth, -1))}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Previous Month"
          >
            <ChevronLeft size={16} />
          </button>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => handleMonthChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
          />

          <button
            type="button"
            onClick={() => handleMonthChange(shiftMonth(selectedMonth, 1))}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Next Month"
          >
            <ChevronRight size={16} />
          </button>

          <span className="text-xs text-slate-500 ml-1">
            Comparing <strong className="text-slate-900 dark:text-white">{formatMonthLabel(selectedMonth)}</strong> vs{' '}
            <span className="font-mono">{formatMonthLabel(previousMonth)}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReportView(!reportView)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            {reportView ? <Edit3 size={14} /> : <Eye size={14} />}
            <span>{reportView ? 'Edit Monthly Inputs' : 'Preview A4 Report'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print / Export PDF</span>
          </button>

          {!reportView && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Saving...' : 'Save Monthly Metrics'}</span>
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between no-print ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-500'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{toast.text}</span>
          </div>
          <button onClick={() => setToast(null)} className="underline text-[11px] font-bold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Executive KPI Summary with MoM % Growth Badges (Always visible & printable) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 no-print">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Reach / Views</span>
          <div className="font-mono font-black text-slate-900 dark:text-white text-xl">
            {totals.sumCurr.reach.toLocaleString()}
          </div>
          <MoMBadge curr={totals.sumCurr.reach} prev={totals.sumPrev.reach} />
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-bold uppercase text-blue-500 block">Total Engagements</span>
          <div className="font-mono font-black text-blue-500 text-xl">
            {totals.sumCurr.engagements.toLocaleString()}
          </div>
          <MoMBadge curr={totals.sumCurr.engagements} prev={totals.sumPrev.engagements} />
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-bold uppercase text-emerald-500 block">Followers (+New)</span>
          <div className="font-mono font-black text-emerald-500 text-xl">
            {totals.sumCurr.totalFollowers.toLocaleString()}{' '}
            <span className="text-xs">(+{totals.sumCurr.newFollowers.toLocaleString()})</span>
          </div>
          <MoMBadge curr={totals.sumCurr.totalFollowers} prev={totals.sumPrev.totalFollowers} />
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-bold uppercase text-amber-500 block">Inquiries Generated</span>
          <div className="font-mono font-black text-amber-500 text-xl">
            {totals.sumCurr.inquiries.toLocaleString()}
          </div>
          <MoMBadge curr={totals.sumCurr.inquiries} prev={totals.sumPrev.inquiries} />
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-bold uppercase text-rose-500 block">Monthly Ad Spend</span>
          <div className="font-mono font-black text-rose-500 text-lg">
            LKR {totals.sumCurr.spend.toLocaleString()}
          </div>
          <MoMBadge curr={totals.sumCurr.spend} prev={totals.sumPrev.spend} />
        </div>
      </div>

      {/* Interactive Editor View (Hidden in Report Preview & Print) */}
      {!reportView && (
        <div className="space-y-6 no-print">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Share2 size={16} className="text-amber-500" />
                <h2 className="font-bold text-slate-900 dark:text-white text-sm">
                  Platform Monthly Metrics Entry ({formatMonthLabel(selectedMonth)})
                </h2>
              </div>
              <span className="text-[11px] text-slate-400">Upserts cleanly per month &amp; platform</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-850 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-4">Platform</th>
                    <th className="py-3 px-3">Reach / Views</th>
                    <th className="py-3 px-3">Engagements</th>
                    <th className="py-3 px-3">New Followers</th>
                    <th className="py-3 px-3">Total Followers</th>
                    <th className="py-3 px-3">Inquiries</th>
                    <th className="py-3 px-3">Ad Spend (LKR)</th>
                    <th className="py-3 px-4">Top Performing Post / Reel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-850">
                  {rows.map((r) => {
                    const prev = previousRows.find((pr) => pr.platform === r.platform)
                    return (
                      <tr key={r.platform} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/30">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          <div>{r.platform}</div>
                          <div className="mt-1">
                            <MoMBadge curr={Number(r.reach_views || 0)} prev={Number(prev?.reach_views || 0)} />
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            value={r.reach_views}
                            onChange={(e) =>
                              updateRowField(r.platform, 'reach_views', Number(e.target.value))
                            }
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            value={r.engagements}
                            onChange={(e) =>
                              updateRowField(r.platform, 'engagements', Number(e.target.value))
                            }
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            value={r.new_followers}
                            onChange={(e) =>
                              updateRowField(r.platform, 'new_followers', Number(e.target.value))
                            }
                            className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            value={r.total_followers}
                            onChange={(e) =>
                              updateRowField(r.platform, 'total_followers', Number(e.target.value))
                            }
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            value={r.inquiries_generated}
                            onChange={(e) =>
                              updateRowField(r.platform, 'inquiries_generated', Number(e.target.value))
                            }
                            className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={r.ad_spend_lkr}
                            onChange={(e) =>
                              updateRowField(r.platform, 'ad_spend_lkr', Number(e.target.value))
                            }
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            value={r.top_performing_post || ''}
                            onChange={(e) =>
                              updateRowField(r.platform, 'top_performing_post', e.target.value)
                            }
                            placeholder={`Top ${r.platform} post/reel...`}
                            className="w-full min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Monthly Action Plan & Highlights Editor */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-xs">
            <h2 className="font-bold text-slate-900 dark:text-white text-sm">
              Next Month&apos;s Content &amp; Growth Action Plan
            </h2>
            <textarea
              rows={4}
              value={actionPlan}
              onChange={(e) => setActionPlan(e.target.value)}
              placeholder="Outline key campaigns, vehicle reels, ad budget adjustments, and target owner/tourist initiatives for next month..."
              className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white leading-relaxed"
            />
          </div>

          {accounts.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-xs">
              <h3 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-slate-400">
                Registered Channel Handles
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-800 text-xs"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">{acc.account_name}</div>
                    <div className="text-[10px] font-mono text-slate-400">{acc.account_handle || acc.platform}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Printable A4 Executive Report (Shown when Previewing A4 Report OR during window.print()) */}
      <div
        className={`${
          reportView ? 'block' : 'hidden print:block'
        } bg-white text-slate-900 p-8 md:p-10 rounded-2xl border border-slate-200 shadow-xl print:shadow-none print:border-0 print:rounded-none print:p-6 space-y-6`}
      >
        {/* Report Header */}
        <div className="border-b-2 border-amber-500 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-black uppercase tracking-tight text-slate-950">
              {companyInfo.company_name}
            </h2>
            <p className="text-[11px] text-slate-500">
              {companyInfo.address} • {companyInfo.phone_primary} • {companyInfo.email}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
              Monthly Social Media Report
            </span>
            <div className="font-bold text-sm text-slate-900 mt-1">{formatMonthLabel(selectedMonth)}</div>
            <div className="text-[10px] text-slate-400">MoM Comparison vs {formatMonthLabel(previousMonth)}</div>
          </div>
        </div>

        {/* Executive KPIs */}
        <div className="grid grid-cols-5 gap-3">
          {[
            { label: 'Reach / Views', val: totals.sumCurr.reach.toLocaleString(), c: totals.sumCurr.reach, p: totals.sumPrev.reach },
            { label: 'Engagements', val: totals.sumCurr.engagements.toLocaleString(), c: totals.sumCurr.engagements, p: totals.sumPrev.engagements },
            { label: 'Followers', val: totals.sumCurr.totalFollowers.toLocaleString(), c: totals.sumCurr.totalFollowers, p: totals.sumPrev.totalFollowers },
            { label: 'Inquiries', val: totals.sumCurr.inquiries.toLocaleString(), c: totals.sumCurr.inquiries, p: totals.sumPrev.inquiries },
            { label: 'Ad Spend (LKR)', val: totals.sumCurr.spend.toLocaleString(), c: totals.sumCurr.spend, p: totals.sumPrev.spend },
          ].map((k) => (
            <div key={k.label} className="p-3 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-[9px] font-bold uppercase text-slate-500">{k.label}</div>
              <div className="font-mono font-black text-base text-slate-950 mt-0.5">{k.val}</div>
              <div className="text-[10px] font-mono font-bold text-slate-600 mt-0.5">
                MoM: {calcMoM(k.c, k.p).label}
              </div>
            </div>
          ))}
        </div>

        {/* Platform Comparison Table */}
        <div>
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 mb-2">
            Platform Performance &amp; Month-over-Month Growth
          </h3>
          <table className="w-full text-left text-[11px] border-collapse border border-slate-200">
            <thead>
              <tr className="bg-slate-900 text-white uppercase text-[10px]">
                <th className="py-2 px-3">Platform</th>
                <th className="py-2 px-3 text-right">Reach / Views</th>
                <th className="py-2 px-3 text-right">Prev Reach</th>
                <th className="py-2 px-3 text-right">MoM %</th>
                <th className="py-2 px-3 text-right">Engagements</th>
                <th className="py-2 px-3 text-right">New / Total Followers</th>
                <th className="py-2 px-3 text-right">Inquiries</th>
                <th className="py-2 px-3 text-right">Ad Spend (LKR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => {
                const prev = previousRows.find((pr) => pr.platform === r.platform)
                const mom = calcMoM(Number(r.reach_views || 0), Number(prev?.reach_views || 0))
                return (
                  <tr key={r.platform}>
                    <td className="py-2 px-3 font-bold text-slate-900">{r.platform}</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(r.reach_views || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500">
                      {Number(prev?.reach_views || 0).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">{mom.label}</td>
                    <td className="py-2 px-3 text-right font-mono">{Number(r.engagements || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      +{Number(r.new_followers || 0).toLocaleString()} / {Number(r.total_followers || 0).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">
                      {Number(r.inquiries_generated || 0).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {Number(r.ad_spend_lkr || 0).toLocaleString()}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Highlights & Action Plan */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <h4 className="text-xs font-black uppercase text-slate-900">Top Performing Content Highlights</h4>
            <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
              {rows.filter((r) => r.top_performing_post?.trim()).length > 0 ? (
                rows
                  .filter((r) => r.top_performing_post?.trim())
                  .map((r) => (
                    <li key={r.platform}>
                      <strong>{r.platform}:</strong> {r.top_performing_post}
                    </li>
                  ))
              ) : (
                <li className="italic text-slate-400">No highlights recorded for this month.</li>
              )}
            </ul>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <h4 className="text-xs font-black uppercase text-slate-900">Next Month Action Plan</h4>
            <p className="text-[11px] text-slate-700 whitespace-pre-line">
              {actionPlan.trim() || 'No action plan recorded for next month.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
