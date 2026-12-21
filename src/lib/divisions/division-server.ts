import { cookies } from 'next/headers'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ACTIVE_DIVISION_COOKIE,
  CONCRETE_DIVISION_COOKIE,
  isMissingColumnError,
  isRecordDivisionAllowed,
  normalizeBusinessDivision,
  normalizeDivisionAccess,
  resolveDivisionScope,
  runDivisionScopedQuery,
  type ActiveDivisionView,
  type BusinessDivision,
  type DivisionAccess,
} from './division-config'

export { isMissingColumnError, isRecordDivisionAllowed, runDivisionScopedQuery }

export interface ServerDivisionContext {
  divisionAccess: DivisionAccess
  activeView: ActiveDivisionView
  concreteDivision: BusinessDivision
  canSwitch: boolean
  canViewOverall: boolean
  role: string
}

async function readUserRoleAndAccess(
  supabase: SupabaseClient,
  userId?: string | null
): Promise<{ role: string; division_access: DivisionAccess }> {
  let uid = userId || null
  if (!uid) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    uid = user?.id || null
  }
  if (!uid) {
    return { role: 'viewer', division_access: 'both' }
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('role, division_access')
    .eq('id', uid)
    .maybeSingle()

  if (error && error.code === '42703') {
    const { data: legacy } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', uid)
      .maybeSingle()
    return { role: legacy?.role || 'viewer', division_access: 'both' }
  }

  return {
    role: data?.role || 'viewer',
    division_access: normalizeDivisionAccess(
      (data as { division_access?: string | null } | null)?.division_access
    ),
  }
}

export async function getServerDivisionContext(
  supabase: SupabaseClient,
  options?: { userId?: string | null; role?: string | null; divisionAccess?: string | null; allowOverall?: boolean }
): Promise<ServerDivisionContext> {
  const cookieStore = await cookies()
  const activeCookie = cookieStore.get(ACTIVE_DIVISION_COOKIE)?.value || null
  const concreteCookie = cookieStore.get(CONCRETE_DIVISION_COOKIE)?.value || null

  let role = options?.role || ''
  let divisionAccessRaw = options?.divisionAccess || null

  if (!role || !divisionAccessRaw) {
    const fetched = await readUserRoleAndAccess(supabase, options?.userId)
    role = role || fetched.role
    divisionAccessRaw = divisionAccessRaw || fetched.division_access
  }

  const resolved = resolveDivisionScope({
    divisionAccess: divisionAccessRaw,
    role,
    activeCookie,
    concreteCookie,
    allowOverall: options?.allowOverall ?? true,
  })

  return {
    ...resolved,
    role,
  }
}

/**
 * Validates and resolves the target business_division for CREATE/UPDATE mutations against user division_access.
 */
export async function resolveDivisionForMutation({
  divisionAccess,
  requestedDivision,
}: {
  divisionAccess?: string | null
  requestedDivision?: string | null
}): Promise<{ ok: true; division: BusinessDivision } | { ok: false; error: string }> {
  const access = normalizeDivisionAccess(divisionAccess)
  const cleanReq = String(requestedDivision || '')
    .trim()
    .toLowerCase()

  if (access === 'rent_a_car') {
    if (cleanReq === 'hiring') {
      return {
        ok: false,
        error: 'Access denied: your account is restricted to the Rent-a-Car division only.',
      }
    }
    return { ok: true, division: 'rent_a_car' }
  }

  if (access === 'hiring') {
    if (cleanReq === 'rent_a_car') {
      return {
        ok: false,
        error: 'Access denied: your account is restricted to the Hiring (With Driver) division only.',
      }
    }
    return { ok: true, division: 'hiring' }
  }

  if (cleanReq === 'hiring' || cleanReq === 'rent_a_car') {
    return { ok: true, division: normalizeBusinessDivision(cleanReq) }
  }

  const cookieStore = await cookies()
  const concreteCookie = cookieStore.get(CONCRETE_DIVISION_COOKIE)?.value
  const activeCookie = cookieStore.get(ACTIVE_DIVISION_COOKIE)?.value
  const fallback =
    concreteCookie === 'hiring' || activeCookie === 'hiring' ? 'hiring' : 'rent_a_car'

  return { ok: true, division: fallback }
}

export async function getUserDivisionAccess(
  supabase: SupabaseClient,
  userId?: string | null
): Promise<DivisionAccess> {
  const fetched = await readUserRoleAndAccess(supabase, userId)
  return fetched.division_access
}
