import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isOwnerRole, isPrimarySystemOwner } from '@/lib/auth/owner-guard'
import type { SupabaseClient, User } from '@supabase/supabase-js'

export interface ActiveProfile {
  id: string
  email: string | null
  full_name: string | null
  role: string
  is_active: boolean
  division_access?: string | null
}

export type AuthRouteResult =
  | {
      ok: true
      supabase: SupabaseClient
      user: User
      profile: ActiveProfile
      isPrimaryOwner: boolean
      isOwner: boolean
    }
  | {
      ok: false
      response: NextResponse
    }

export function jsonOk(payload: Record<string, unknown>, status = 200) {
  return NextResponse.json({ success: true, ...payload }, { status })
}

export function jsonErr(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status })
}

/**
 * Authenticates the request against Supabase and validates active role / owner guards.
 */
export async function requireAuthenticatedUser(options?: {
  allowedRoles?: string[]
  requirePrimaryOwner?: boolean
  requireOwnerRole?: boolean
  forbiddenMessage?: string
}): Promise<AuthRouteResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      ok: false,
      response: jsonErr('Your session expired. Please sign in again.', 401),
    }
  }

  let { data: profile, error: profError } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, is_active, division_access')
    .eq('id', user.id)
    .maybeSingle()

  if (profError && profError.code === '42703') {
    const legacy = await supabase
      .from('profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', user.id)
      .maybeSingle()
    profile = legacy.data ? { ...legacy.data, division_access: 'both' } : null
    profError = legacy.error
  }

  if (profError || !profile || profile.is_active === false) {
    return {
      ok: false,
      response: jsonErr('Unauthorized or inactive user account.', 403),
    }
  }

  const isPrimaryOwner = isPrimarySystemOwner(profile, user)
  const isOwner = isOwnerRole(profile)

  if (options?.requirePrimaryOwner && !isPrimaryOwner) {
    return {
      ok: false,
      response: jsonErr(
        options.forbiddenMessage ||
          'Forbidden: only Senitha Anujaya (Primary System Owner) is authorized to perform this action.',
        403
      ),
    }
  }

  if (options?.requireOwnerRole && !isOwner) {
    return {
      ok: false,
      response: jsonErr(
        options.forbiddenMessage ||
          'Forbidden: only active Owner accounts are authorized to access this resource.',
        403
      ),
    }
  }

  if (options?.allowedRoles && options.allowedRoles.length > 0 && !options.allowedRoles.includes(profile.role)) {
    return {
      ok: false,
      response: jsonErr(
        options.forbiddenMessage || 'Forbidden: you do not have permission for this operation.',
        403
      ),
    }
  }

  return {
    ok: true,
    supabase,
    user,
    profile: profile as ActiveProfile,
    isPrimaryOwner,
    isOwner,
  }
}

export async function parseJsonBody(
  request: Request
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return { ok: false, response: jsonErr('Invalid JSON request payload.', 400) }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, response: jsonErr('Request body must be a JSON object.', 400) }
  }
  return { ok: true, body: raw as Record<string, unknown> }
}

/**
 * Returns a shallow copy of a record omitting specific keys (for schema fallback retries).
 */
export function omitKeys<T extends Record<string, unknown>>(
  record: T,
  keys: readonly string[]
): Record<string, unknown> {
  const drop = new Set(keys)
  return Object.fromEntries(Object.entries(record).filter(([k]) => !drop.has(k)))
}
