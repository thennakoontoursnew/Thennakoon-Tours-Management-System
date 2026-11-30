import { createClient } from '@/lib/supabase/server'
import { PlannerClientWrapper } from './planner-client-wrapper'

export const metadata = {
  title: 'Content Planner — Thennakoon Tours',
}

export default async function ContentPlannerPage() {
  const supabase = await createClient()

  const [contentRes, campaignsRes, vehiclesRes] = await Promise.all([
    supabase
      .from('marketing_content')
      .select('*, campaign:marketing_campaigns(id, name)')
      .eq('is_archived', false)
      .order('planned_publish_at', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('marketing_campaigns')
      .select('id, name')
      .order('created_at', { ascending: false }),
    supabase
      .from('vehicles')
      .select('id, vehicle_name, registration_number')
      .eq('is_archived', false)
      .order('vehicle_name', { ascending: true }),
  ])

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">Marketing Content Planner</h1>
        <p className="text-slate-500 text-xs mt-1">
          Schedule and track social posts, vehicle reels, and campaign creatives across Facebook, Instagram, TikTok, and YouTube.
        </p>
      </div>

      <PlannerClientWrapper
        contentItems={contentRes.data || []}
        campaigns={campaignsRes.data || []}
        vehicles={vehiclesRes.data || []}
      />
    </div>
  )
}
