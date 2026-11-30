import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface MarketingKPIs {
  activeCampaigns: number
  contentDueToday: number
  scheduledContent: number
  publishedThisMonth: number
  activeOffers: number
  attributedRevenue: number
  totalSpend: number
  roas: string
}

export interface LeadSourceBreakdown {
  sourceKey: string
  label: string
  totalLeads: number
  convertedLeads: number
  conversionRate: number
  sharePct: number
}

export interface MonthlySocialTrendPoint {
  report_month: string
  reach_views: number
  engagements: number
  new_followers: number
  total_followers: number
  inquiries_generated: number
  ad_spend_lkr: number
}

export interface MarketingAnalyticsBundle {
  summary: MarketingKPIs
  totalLeads: number
  convertedLeads: number
  leadConversionRate: number
  totalBookings: number
  leadSourceBreakdown: LeadSourceBreakdown[]
  monthlyTrends: MonthlySocialTrendPoint[]
  platformTotals: Array<{
    platform: string
    reach_views: number
    engagements: number
    total_followers: number
    inquiries_generated: number
    ad_spend_lkr: number
  }>
}

export async function getMarketingOverviewSummary(supabase: SupabaseClient): Promise<MarketingKPIs> {
  const todayStr = getColomboTodayString()

  const [
    { count: activeCampaigns },
    { count: scheduledContent },
    { count: activeOffers },
    { data: contentItems },
    { data: campaigns },
    { data: payments },
  ] = await Promise.all([
    supabase.from('marketing_campaigns').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('marketing_content').select('id', { count: 'exact', head: true }).eq('status', 'scheduled'),
    supabase.from('marketing_offers').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('marketing_content').select('id, status, planned_publish_at, actual_publish_at'),
    supabase.from('marketing_campaigns').select('id, actual_spend'),
    supabase.from('payments').select('amount, status').eq('status', 'completed'),
  ])

  let contentDueToday = 0
  let publishedThisMonth = 0

  if (contentItems) {
    contentItems.forEach((item) => {
      const planDay = item.planned_publish_at ? item.planned_publish_at.slice(0, 10) : ''
      const pubDay = item.actual_publish_at ? item.actual_publish_at.slice(0, 10) : ''

      if (planDay === todayStr && item.status !== 'published') contentDueToday++
      if (item.status === 'published' && pubDay.slice(0, 7) === todayStr.slice(0, 7)) publishedThisMonth++
    })
  }

  const totalSpend = campaigns
    ? campaigns.reduce((acc, c) => acc + Number(c.actual_spend || 0), 0)
    : 0

  const attributedRevenue = payments
    ? payments.reduce((acc, p) => acc + Number(p.amount || 0), 0)
    : 0

  const roas = totalSpend > 0 ? (attributedRevenue / totalSpend).toFixed(2) + 'x' : 'N/A'

  return {
    activeCampaigns: activeCampaigns || 0,
    contentDueToday,
    scheduledContent: scheduledContent || 0,
    publishedThisMonth,
    activeOffers: activeOffers || 0,
    attributedRevenue,
    totalSpend,
    roas,
  }
}

function mapLeadSourceBucket(source: string | null | undefined): { key: string; label: string } {
  const s = (source || 'other').toLowerCase()
  if (s === 'facebook') return { key: 'facebook', label: 'Facebook' }
  if (s === 'tiktok') return { key: 'tiktok', label: 'TikTok' }
  if (s === 'instagram') return { key: 'instagram', label: 'Instagram' }
  if (s === 'whatsapp') return { key: 'whatsapp', label: 'WhatsApp' }
  if (s === 'referral' || s === 'existing_customer') return { key: 'referral', label: 'Referral / Repeat' }
  if (s === 'walk_in' || s === 'phone_call' || s === 'website' || s === 'google') {
    return { key: 'direct', label: 'Direct / Web / Walk-in' }
  }
  return { key: 'other', label: 'Other Channels' }
}

export async function getMarketingAnalyticsData(
  supabase: SupabaseClient
): Promise<MarketingAnalyticsBundle> {
  const [summary, leadsRes, bookingsCountRes, socialMonthlyRes] = await Promise.all([
    getMarketingOverviewSummary(supabase),
    supabase.from('crm_leads').select('id, source, status, customer_id'),
    supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .neq('status', 'cancelled'),
    supabase
      .from('social_media_monthly_metrics')
      .select('*')
      .order('report_month', { ascending: true }),
  ])

  const leads = leadsRes.data || []
  const totalLeads = leads.length

  const isLeadConverted = (lead: { status?: string | null; customer_id?: string | null }) =>
    lead.status === 'won' || lead.status === 'qualified' || Boolean(lead.customer_id)

  const convertedLeads = leads.filter(isLeadConverted).length
  const leadConversionRate = totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0

  const buckets = new Map<string, { label: string; total: number; converted: number }>()
  const baseBuckets: Array<[string, string]> = [
    ['facebook', 'Facebook'],
    ['tiktok', 'TikTok'],
    ['instagram', 'Instagram'],
    ['whatsapp', 'WhatsApp'],
    ['direct', 'Direct / Web / Walk-in'],
    ['referral', 'Referral / Repeat'],
  ]
  baseBuckets.forEach(([key, label]) => buckets.set(key, { label, total: 0, converted: 0 }))

  leads.forEach((l) => {
    const { key, label } = mapLeadSourceBucket(l.source)
    const entry = buckets.get(key) || { label, total: 0, converted: 0 }
    entry.total += 1
    if (isLeadConverted(l)) entry.converted += 1
    buckets.set(key, entry)
  })

  const leadSourceBreakdown: LeadSourceBreakdown[] = Array.from(buckets.entries())
    .map(([sourceKey, val]) => ({
      sourceKey,
      label: val.label,
      totalLeads: val.total,
      convertedLeads: val.converted,
      conversionRate: val.total > 0 ? Number(((val.converted / val.total) * 100).toFixed(1)) : 0,
      sharePct: totalLeads > 0 ? Number(((val.total / totalLeads) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.totalLeads - a.totalLeads)

  const socialRows = (socialMonthlyRes.error ? [] : socialMonthlyRes.data || []) as Array<{
    report_month?: string | null
    platform?: string | null
    reach_views?: number | null
    engagements?: number | null
    new_followers?: number | null
    total_followers?: number | null
    inquiries_generated?: number | null
    ad_spend_lkr?: number | null
  }>
  const monthMap = new Map<string, MonthlySocialTrendPoint>()
  const platformMap = new Map<
    string,
    {
      platform: string
      reach_views: number
      engagements: number
      total_followers: number
      inquiries_generated: number
      ad_spend_lkr: number
    }
  >()

  socialRows.forEach((row) => {
    const mKey = String(row.report_month || '')
    if (!mKey) return

    const mEntry = monthMap.get(mKey) || {
      report_month: mKey,
      reach_views: 0,
      engagements: 0,
      new_followers: 0,
      total_followers: 0,
      inquiries_generated: 0,
      ad_spend_lkr: 0,
    }
    mEntry.reach_views += Number(row.reach_views || 0)
    mEntry.engagements += Number(row.engagements || 0)
    mEntry.new_followers += Number(row.new_followers || 0)
    mEntry.total_followers += Number(row.total_followers || 0)
    mEntry.inquiries_generated += Number(row.inquiries_generated || 0)
    mEntry.ad_spend_lkr += Number(row.ad_spend_lkr || 0)
    monthMap.set(mKey, mEntry)

    const pKey = String(row.platform || 'Other')
    const pEntry = platformMap.get(pKey) || {
      platform: pKey,
      reach_views: 0,
      engagements: 0,
      total_followers: 0,
      inquiries_generated: 0,
      ad_spend_lkr: 0,
    }
    pEntry.reach_views += Number(row.reach_views || 0)
    pEntry.engagements += Number(row.engagements || 0)
    pEntry.total_followers = Math.max(pEntry.total_followers, Number(row.total_followers || 0))
    pEntry.inquiries_generated += Number(row.inquiries_generated || 0)
    pEntry.ad_spend_lkr += Number(row.ad_spend_lkr || 0)
    platformMap.set(pKey, pEntry)
  })

  return {
    summary,
    totalLeads,
    convertedLeads,
    leadConversionRate,
    totalBookings: bookingsCountRes.count || 0,
    leadSourceBreakdown,
    monthlyTrends: Array.from(monthMap.values()),
    platformTotals: Array.from(platformMap.values()),
  }
}
