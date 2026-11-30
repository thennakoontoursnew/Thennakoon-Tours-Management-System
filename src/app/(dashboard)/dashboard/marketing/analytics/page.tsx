import { createClient } from '@/lib/supabase/server'
import { getMarketingAnalyticsData } from '@/lib/marketing/marketing-service'
import { AnalyticsClientWrapper } from './analytics-client-wrapper'

export const metadata = {
  title: 'Marketing Analytics — Thennakoon Tours',
}

export default async function MarketingAnalyticsPage() {
  const supabase = await createClient()
  const bundle = await getMarketingAnalyticsData(supabase)

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Marketing Analytics &amp; Growth Intelligence
        </h1>
        <p className="text-slate-500 text-xs mt-1">
          Live CRM lead source attribution, lead-to-booking conversion rates, ROAS, and multi-month social growth trends.
        </p>
      </div>

      <AnalyticsClientWrapper data={bundle} />
    </div>
  )
}
