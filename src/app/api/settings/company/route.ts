import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { saveCompanySettings } from '@/app/(dashboard)/dashboard/settings/settings-actions'

const ALLOWED_ROLES = new Set(['owner', 'admin'])

/** Authenticates an active owner/admin user and persists company settings via JSON. */
export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: please sign in again.' },
        { status: 401 }
      )
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .maybeSingle()

    if (profileError || !profile || profile.is_active === false) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized account.' },
        { status: 403 }
      )
    }

    if (!profile.role || !ALLOWED_ROLES.has(profile.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: only an owner or admin can update company settings.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body.' },
        { status: 400 }
      )
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: 'Settings payload must be a JSON object.' },
        { status: 400 }
      )
    }

    const result = await saveCompanySettings(body as Record<string, unknown>)

    if (!result?.success) {
      return NextResponse.json(
        { success: false, error: result?.error || 'Failed to save company settings.' },
        { status: 400 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred while saving settings.'
    console.error('[POST /api/settings/company] Unexpected error:', err)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
