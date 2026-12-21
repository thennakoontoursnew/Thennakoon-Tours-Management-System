export type BusinessDivision = 'rent_a_car' | 'hiring'
export type DivisionAccess = 'rent_a_car' | 'hiring' | 'both'
export type ActiveDivisionView = BusinessDivision | 'overall'

export const ACTIVE_DIVISION_COOKIE = 'tt_active_division'
export const CONCRETE_DIVISION_COOKIE = 'tt_concrete_division'

export const DIVISION_META: Record<
  ActiveDivisionView,
  {
    label: string
    shortLabel: string
    description: string
    badgeClasses: string
  }
> = {
  rent_a_car: {
    label: 'Rent-a-Car',
    shortLabel: 'Rent-a-Car',
    description: 'Self-drive & standard fleet rentals',
    badgeClasses:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  hiring: {
    label: 'Hiring (W/D)',
    shortLabel: 'Hiring (W/D)',
    description: 'With driver, fuel & chauffeur tours',
    badgeClasses:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  overall: {
    label: 'Overall (Combined)',
    shortLabel: 'Overall',
    description: 'Combined Rent-a-Car + Hiring accounts',
    badgeClasses:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
}

export function normalizeBusinessDivision(
  value?: string | null,
  fallback: BusinessDivision = 'rent_a_car'
): BusinessDivision {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
  if (clean === 'hiring' || clean === 'with_driver' || clean === 'wd' || clean === 'w/d') {
    return 'hiring'
  }
  if (clean === 'rent_a_car' || clean === 'self_drive' || clean === 'rental') {
    return 'rent_a_car'
  }
  return fallback
}

export function normalizeDivisionAccess(value?: string | null): DivisionAccess {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
  if (clean === 'rent_a_car') return 'rent_a_car'
  if (clean === 'hiring') return 'hiring'
  return 'both'
}

export function normalizeActiveDivisionView(value?: string | null): ActiveDivisionView {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
  if (clean === 'overall' || clean === 'combined' || clean === 'all') return 'overall'
  if (clean === 'hiring' || clean === 'with_driver') return 'hiring'
  return 'rent_a_car'
}

/**
 * Only Owner, Accountant/Finance Staff, and Admin roles can inspect the Combined Overall view.
 */
export function canViewOverallDivision(role?: string | null): boolean {
  const clean = String(role || '')
    .trim()
    .toLowerCase()
  return ['owner', 'admin', 'accountant', 'finance_staff'].includes(clean)
}

/**
 * Overall Combined pill is surfaced on Dashboard, Analytics, and Finance / Billing pages.
 */
export function supportsOverallViewRoute(pathname?: string | null): boolean {
  const path = String(pathname || '').trim()
  if (!path) return false
  if (path === '/dashboard') return true
  return (
    path.startsWith('/dashboard/analytics') ||
    path.startsWith('/dashboard/finance') ||
    path.startsWith('/dashboard/reports') ||
    path.startsWith('/dashboard/invoices') ||
    path.startsWith('/dashboard/payments') ||
    path.startsWith('/dashboard/receipts') ||
    path.startsWith('/dashboard/expenses')
  )
}

export function getDivisionLabel(division?: string | null): string {
  const clean = String(division || '')
    .trim()
    .toLowerCase()
  if (clean === 'overall') return DIVISION_META.overall.label
  if (clean === 'hiring') return DIVISION_META.hiring.label
  return DIVISION_META.rent_a_car.label
}

export function resolveDivisionScope({
  divisionAccess,
  role,
  activeCookie,
  concreteCookie,
  allowOverall = true,
}: {
  divisionAccess?: string | null
  role?: string | null
  activeCookie?: string | null
  concreteCookie?: string | null
  allowOverall?: boolean
}): {
  divisionAccess: DivisionAccess
  activeView: ActiveDivisionView
  concreteDivision: BusinessDivision
  canSwitch: boolean
  canViewOverall: boolean
} {
  const access = normalizeDivisionAccess(divisionAccess)
  if (access === 'rent_a_car') {
    return {
      divisionAccess: 'rent_a_car',
      activeView: 'rent_a_car',
      concreteDivision: 'rent_a_car',
      canSwitch: false,
      canViewOverall: false,
    }
  }
  if (access === 'hiring') {
    return {
      divisionAccess: 'hiring',
      activeView: 'hiring',
      concreteDivision: 'hiring',
      canSwitch: false,
      canViewOverall: false,
    }
  }

  const canOverall = canViewOverallDivision(role)
  const parsedActive = normalizeActiveDivisionView(activeCookie)
  const parsedConcrete = normalizeBusinessDivision(
    parsedActive === 'overall' ? concreteCookie : parsedActive,
    'rent_a_car'
  )

  if (parsedActive === 'overall' && allowOverall && canOverall) {
    return {
      divisionAccess: 'both',
      activeView: 'overall',
      concreteDivision: parsedConcrete,
      canSwitch: true,
      canViewOverall: true,
    }
  }

  return {
    divisionAccess: 'both',
    activeView: parsedConcrete,
    concreteDivision: parsedConcrete,
    canSwitch: true,
    canViewOverall: canOverall,
  }
}

export function isRecordDivisionAllowed(
  userDivisionAccess: string | null | undefined,
  recordDivision: string | null | undefined
): boolean {
  const access = normalizeDivisionAccess(userDivisionAccess)
  if (access === 'both') return true
  return normalizeBusinessDivision(recordDivision) === access
}

export function isMissingColumnError(
  err: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!err) return false
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /column .* does not exist|schema cache|business_division|division_access/i.test(
      err.message || ''
    )
  )
}

/**
 * Executes a Supabase query with optional division filtering and falls back gracefully
 * to unfiltered results only if the live DB has not yet added the `business_division` column.
 */
export async function runDivisionScopedQuery<T>(
  runner: (applyDivisionFilter: boolean) => Promise<{
    data: T | null
    error: { code?: string | null; message?: string | null } | null
  }>
): Promise<{ data: T | null; error: { code?: string | null; message?: string | null } | null }> {
  const primary = await runner(true)
  if (primary.error && isMissingColumnError(primary.error)) {
    return runner(false)
  }
  return primary
}
