import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { runAutomatedFleetAlertsSweep } from '@/lib/fleet/whatsapp-dispatch-service'

async function handleCronRequest(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim()
  const authHeader = request.headers.get('authorization') || ''
  const urlSecret = request.nextUrl.searchParams.get('secret') || ''

  const matchesCronSecret = Boolean(
    cronSecret && (authHeader === `Bearer ${cronSecret}` || urlSecret === cronSecret)
  )

  let actorUserId: string | null = null
  let isAuthorized = matchesCronSecret

  if (!isAuthorized) {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (user?.id) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

      if (profile?.role && ['owner', 'admin', 'manager'].includes(profile.role)) {
        isAuthorized = true
        actorUserId = user.id
      }
    }
  }

  if (!isAuthorized) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Provide CRON_SECRET or sign in as Owner/Admin/Manager.' },
      { status: 401 }
    )
  }

  const db = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : await createClient()

  try {
    const result = await runAutomatedFleetAlertsSweep(db, actorUserId)
    return NextResponse.json(result, { status: 200 })
  } catch (err) {
    console.error('[Cron fleet-alerts] Error:', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Sweep failed' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  return handleCronRequest(request)
}

export async function POST(request: NextRequest) {
  return handleCronRequest(request)
}
