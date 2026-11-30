import { createClient } from '@/lib/supabase/server'
import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { SocialClientWrapper } from './social-client-wrapper'

export const metadata = {
  title: 'Social Media Monthly Report — Thennakoon Tours',
}

function getPreviousMonth(ym: string): string {
  const [yStr, mStr] = ym.split('-')
  const y = Number(yStr)
  const m = Number(mStr)
  if (!y || !m) return ym
  const d = new Date(Date.UTC(y, m - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

interface PageProps {
  searchParams: Promise<{ month?: string }>
}

export default async function SocialMediaPage({ searchParams }: PageProps) {
  const { month } = await searchParams
  const currentMonth = getColomboTodayString().slice(0, 7)
  const selectedMonth = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : currentMonth
  const previousMonth = getPreviousMonth(selectedMonth)

  const supabase = await createClient()

  const [metricsRes, accountsRes, csRes] = await Promise.all([
    supabase
      .from('social_media_monthly_metrics')
      .select('*')
      .in('report_month', [selectedMonth, previousMonth])
      .order('platform', { ascending: true }),
    supabase.from('social_accounts').select('*').order('created_at', { ascending: true }),
    supabase
      .from('company_settings')
      .select('company_name, address, phone_primary, email, website')
      .limit(1)
      .maybeSingle(),
  ])

  const schemaMissing = Boolean(metricsRes.error)
  const allRows = metricsRes.error ? [] : metricsRes.data || []

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 print:max-w-none print:pb-0">
      <div className="print:hidden">
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Social Media Monthly Tracker &amp; Report
        </h1>
        <p className="text-slate-500 text-xs mt-1">
          Log monthly reach, engagement, followers, inquiries, and ad spend per platform with automated Month-over-Month (MoM %) comparisons and 1-click PDF reporting.
        </p>
      </div>

      <SocialClientWrapper
        selectedMonth={selectedMonth}
        previousMonth={previousMonth}
        currentRows={allRows.filter((r) => r.report_month === selectedMonth)}
        previousRows={allRows.filter((r) => r.report_month === previousMonth)}
        accounts={accountsRes.data || []}
        companyInfo={{
          company_name: csRes.data?.company_name || 'Thennakoon Tours (Pvt) Ltd',
          address: csRes.data?.address || 'No. 146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka.',
          phone_primary: csRes.data?.phone_primary || '+94 112 823 723',
          email: csRes.data?.email || 'info@thennakoontours.com',
        }}
        schemaMissing={schemaMissing}
      />
    </div>
  )
}
