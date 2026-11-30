'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

export async function createContentItemAction(contentData: {
  title: string
  description?: string | null
  content_type?: string
  platforms?: string[]
  campaign_id?: string | null
  offer_id?: string | null
  status?: string
  priority?: string
  content_pillar?: string | null
  planned_publish_at?: string | null
  caption?: string | null
  hashtags?: string | null
  script?: string | null
  cta?: string | null
  notes?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const cntNum = `CNT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`

  const { error } = await supabase.from('marketing_content').insert({
    content_number: cntNum,
    title: contentData.title.trim(),
    description: contentData.description?.trim() || null,
    content_type: contentData.content_type || 'Facebook Post',
    platforms: contentData.platforms && contentData.platforms.length > 0 ? contentData.platforms : ['Facebook'],
    campaign_id: contentData.campaign_id || null,
    offer_id: contentData.offer_id || null,
    status: contentData.status || 'idea',
    priority: contentData.priority || 'normal',
    content_pillar: contentData.content_pillar?.trim() || 'Vehicle Showcase',
    planned_publish_at: contentData.planned_publish_at || null,
    caption: contentData.caption?.trim() || null,
    hashtags: contentData.hashtags?.trim() || null,
    script: contentData.script?.trim() || null,
    cta: contentData.cta?.trim() || null,
    notes: contentData.notes?.trim() || null,
    created_by: user?.id || null,
  })

  if (error) {
    throw new Error(`Failed to create content item: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/planner')
  revalidatePath('/dashboard/marketing/calendar')
  return { success: true }
}

export async function updateContentItemAction(
  contentId: string,
  contentData: {
    title: string
    content_type?: string
    platforms?: string[]
    campaign_id?: string | null
    content_pillar?: string | null
    planned_publish_at?: string | null
    status?: string
    caption?: string | null
    notes?: string | null
  }
) {
  const supabase = await createClient()

  const payload: Record<string, unknown> = {
    title: contentData.title.trim(),
    content_type: contentData.content_type || 'Facebook Post',
    platforms: contentData.platforms && contentData.platforms.length > 0 ? contentData.platforms : ['Facebook'],
    campaign_id: contentData.campaign_id || null,
    content_pillar: contentData.content_pillar?.trim() || 'Vehicle Showcase',
    planned_publish_at: contentData.planned_publish_at || null,
    status: contentData.status || 'idea',
    caption: contentData.caption?.trim() || null,
    notes: contentData.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  }

  if (contentData.status === 'published') {
    payload.actual_publish_at = new Date().toISOString()
  }

  const { error } = await supabase.from('marketing_content').update(payload).eq('id', contentId)
  if (error) {
    throw new Error(`Failed to update content item: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/planner')
  revalidatePath('/dashboard/marketing/calendar')
  return { success: true }
}

export async function changeContentStatusAction(contentId: string, status: string) {
  const supabase = await createClient()

  const updatePayload: Record<string, unknown> = { status, updated_at: new Date().toISOString() }
  if (status === 'published') {
    updatePayload.actual_publish_at = new Date().toISOString()
  }

  const { error } = await supabase.from('marketing_content').update(updatePayload).eq('id', contentId)
  if (error) {
    throw new Error(`Failed to update content status: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/planner')
  revalidatePath('/dashboard/marketing/calendar')
  return { success: true }
}

export async function archiveContentItemAction(contentId: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('marketing_content')
    .update({ is_archived: true, updated_at: new Date().toISOString() })
    .eq('id', contentId)

  if (error) {
    throw new Error(`Failed to delete content item: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/planner')
  revalidatePath('/dashboard/marketing/calendar')
  return { success: true }
}

export async function createCampaignAction(campaignData: {
  name: string
  description?: string | null
  objective?: string
  status?: string
  start_date?: string
  end_date?: string
  budget?: number
  actual_spend?: number
  platforms?: string[]
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const cmpNum = `CMP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`

  const { error } = await supabase.from('marketing_campaigns').insert({
    campaign_number: cmpNum,
    name: campaignData.name,
    description: campaignData.description || null,
    objective: campaignData.objective || 'Lead Generation',
    status: campaignData.status || 'draft',
    start_date: campaignData.start_date,
    end_date: campaignData.end_date,
    budget: campaignData.budget || 0,
    actual_spend: campaignData.actual_spend || 0,
    platforms: campaignData.platforms || ['facebook'],
    created_by: user?.id || null,
  })

  if (error) {
    throw new Error(`Failed to create campaign: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/campaigns')
  return { success: true }
}

export async function createOfferAction(offerData: {
  name: string
  description?: string | null
  offer_type?: string
  status?: string
  start_at?: string | null
  end_at?: string | null
  discount_type?: string
  discount_value?: number
  promo_code?: string | null
  terms?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const offNum = `OFF-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`

  const { error } = await supabase.from('marketing_offers').insert({
    offer_number: offNum,
    name: offerData.name.trim(),
    description: offerData.description?.trim() || null,
    offer_type: offerData.offer_type || 'Rental Offer',
    status: offerData.status || 'active',
    start_at: offerData.start_at || new Date().toISOString(),
    end_at: offerData.end_at || new Date(Date.now() + 30 * 86400000).toISOString(),
    discount_type: offerData.discount_type || 'percentage',
    discount_value: Number(offerData.discount_value || 0),
    promo_code: offerData.promo_code?.trim()?.toUpperCase() || null,
    terms: offerData.terms?.trim() || null,
    created_by: user?.id || null,
  })

  if (error) {
    throw new Error(`Failed to create offer: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/offers')
  return { success: true }
}

export async function updateOfferAction(
  offerId: string,
  offerData: {
    name: string
    description?: string | null
    offer_type?: string
    status?: string
    start_at?: string | null
    end_at?: string | null
    discount_type?: string
    discount_value?: number
    promo_code?: string | null
    terms?: string | null
  }
) {
  const supabase = await createClient()

  const { error } = await supabase
    .from('marketing_offers')
    .update({
      name: offerData.name.trim(),
      description: offerData.description?.trim() || null,
      offer_type: offerData.offer_type || 'Rental Offer',
      status: offerData.status || 'active',
      start_at: offerData.start_at || null,
      end_at: offerData.end_at || null,
      discount_type: offerData.discount_type || 'percentage',
      discount_value: Number(offerData.discount_value || 0),
      promo_code: offerData.promo_code?.trim()?.toUpperCase() || null,
      terms: offerData.terms?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', offerId)

  if (error) {
    throw new Error(`Failed to update offer: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/offers')
  return { success: true }
}

export async function toggleOfferStatusAction(offerId: string, nextStatus: 'active' | 'paused') {
  const supabase = await createClient()
  const { error } = await supabase
    .from('marketing_offers')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', offerId)

  if (error) {
    throw new Error(`Failed to update offer status: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/offers')
  return { success: true }
}

export async function deleteOfferAction(offerId: string) {
  const supabase = await createClient()
  const { error } = await supabase.from('marketing_offers').delete().eq('id', offerId)

  if (error) {
    throw new Error(`Failed to delete offer: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/offers')
  return { success: true }
}

export interface MonthlySocialMetricRowInput {
  platform: 'Facebook' | 'Instagram' | 'TikTok' | 'YouTube' | 'LinkedIn'
  reach_views: number
  engagements: number
  new_followers: number
  total_followers: number
  inquiries_generated: number
  ad_spend_lkr: number
  top_performing_post?: string | null
}

export async function upsertMonthlySocialMetricsAction(input: {
  report_month: string
  rows: MonthlySocialMetricRowInput[]
  next_month_action_plan?: string | null
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return { success: false, error: 'Unauthorized' }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.report_month)) {
    return { success: false, error: 'Invalid month format (expected YYYY-MM).' }
  }

  const nowIso = new Date().toISOString()
  const payload = input.rows.map((r) => ({
    report_month: input.report_month,
    platform: r.platform,
    reach_views: Math.max(0, Math.round(Number(r.reach_views || 0))),
    engagements: Math.max(0, Math.round(Number(r.engagements || 0))),
    new_followers: Math.round(Number(r.new_followers || 0)),
    total_followers: Math.max(0, Math.round(Number(r.total_followers || 0))),
    inquiries_generated: Math.max(0, Math.round(Number(r.inquiries_generated || 0))),
    ad_spend_lkr: Math.max(0, Number(r.ad_spend_lkr || 0)),
    top_performing_post: r.top_performing_post?.trim() || null,
    next_month_action_plan: input.next_month_action_plan?.trim() || null,
    created_by: user.id,
    updated_at: nowIso,
  }))

  const { error } = await supabase
    .from('social_media_monthly_metrics')
    .upsert(payload, { onConflict: 'report_month,platform' })

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/dashboard/marketing/social')
  revalidatePath('/dashboard/marketing/analytics')
  return { success: true }
}

export async function recordManualSocialSnapshotAction(metricData: {
  social_account_id: string
  metric_date?: string
  followers?: number
  reach?: number
  impressions?: number
  views?: number
  engagements?: number
}) {
  const supabase = await createClient()

  const { error } = await supabase.from('social_metric_snapshots').upsert(
    {
      social_account_id: metricData.social_account_id,
      metric_date: metricData.metric_date || new Date().toISOString().slice(0, 10),
      followers: metricData.followers || 0,
      reach: metricData.reach || 0,
      impressions: metricData.impressions || 0,
      views: metricData.views || 0,
      engagements: metricData.engagements || 0,
      source: 'manual',
    },
    { onConflict: 'social_account_id, metric_date' }
  )

  if (error) {
    throw new Error(`Failed to record social metric: ${error.message}`)
  }

  revalidatePath('/dashboard/marketing/social')
  revalidatePath('/dashboard/marketing/analytics')
  return { success: true }
}
