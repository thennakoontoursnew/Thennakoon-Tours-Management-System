'use client'

import { useSyncExternalStore, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Car, Layers, Loader2, Lock, UserCheck } from 'lucide-react'
import {
  ACTIVE_DIVISION_COOKIE,
  CONCRETE_DIVISION_COOKIE,
  resolveDivisionScope,
  supportsOverallViewRoute,
  type ActiveDivisionView,
} from '@/lib/divisions/division-config'

interface DivisionSwitcherProps {
  role: string
  divisionAccess?: string | null
  initialActiveView?: ActiveDivisionView
}

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null
  const prefix = `${name}=`
  const parts = document.cookie.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

function writeDivisionCookies(view: ActiveDivisionView) {
  if (typeof document === 'undefined') return
  const attrs = 'path=/; max-age=31536000; samesite=lax'
  document.cookie = `${ACTIVE_DIVISION_COOKIE}=${encodeURIComponent(view)}; ${attrs}`
  if (view === 'rent_a_car' || view === 'hiring') {
    document.cookie = `${CONCRETE_DIVISION_COOKIE}=${encodeURIComponent(view)}; ${attrs}`
  }
}

function subscribeDivisionCookie(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('tt-division-change', callback)
  return () => window.removeEventListener('tt-division-change', callback)
}

export function DivisionSwitcher({
  role,
  divisionAccess = 'both',
  initialActiveView,
}: DivisionSwitcherProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()

  const allowOverallHere = supportsOverallViewRoute(pathname)
  const fallbackActive = initialActiveView || (divisionAccess === 'hiring' ? 'hiring' : 'rent_a_car')
  const fallbackConcrete = initialActiveView === 'hiring' || divisionAccess === 'hiring' ? 'hiring' : 'rent_a_car'

  const cookieSnapshot = useSyncExternalStore(
    subscribeDivisionCookie,
    () =>
      `${readCookieValue(ACTIVE_DIVISION_COOKIE) || fallbackActive}|${
        readCookieValue(CONCRETE_DIVISION_COOKIE) || fallbackConcrete
      }`,
    () => `${fallbackActive}|${fallbackConcrete}`
  )

  const [cookieActive, cookieConcrete] = cookieSnapshot.split('|')
  const scope = resolveDivisionScope({
    divisionAccess,
    role,
    activeCookie: cookieActive,
    concreteCookie: cookieConcrete,
    allowOverall: allowOverallHere,
  })

  if (!scope.canSwitch) {
    const isHiring = scope.activeView === 'hiring'
    return (
      <div
        title={`Account locked to ${isHiring ? 'Hiring (With Driver)' : 'Rent-a-Car'}`}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold shrink-0 ${
          isHiring
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
        }`}
      >
        {isHiring ? <UserCheck size={13} /> : <Car size={13} />}
        <span>{isHiring ? 'Hiring (W/D)' : 'Rent-a-Car'}</span>
        <Lock size={11} className="opacity-70" />
      </div>
    )
  }

  const handleSelect = (nextView: ActiveDivisionView) => {
    if (nextView === scope.activeView && readCookieValue(ACTIVE_DIVISION_COOKIE) === nextView) {
      return
    }
    writeDivisionCookies(nextView)
    window.dispatchEvent(new CustomEvent('tt-division-change', { detail: { view: nextView } }))
    startTransition(() => {
      router.refresh()
    })
  }

  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
      <button
        type="button"
        onClick={() => handleSelect('rent_a_car')}
        disabled={isPending}
        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 cursor-pointer ${
          scope.activeView === 'rent_a_car'
            ? 'bg-amber-400 text-slate-950 shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <Car size={12} />
        <span>Rent-a-Car</span>
      </button>

      <button
        type="button"
        onClick={() => handleSelect('hiring')}
        disabled={isPending}
        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 cursor-pointer ${
          scope.activeView === 'hiring'
            ? 'bg-emerald-500 text-white shadow-xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        <UserCheck size={12} />
        <span>Hiring (W/D)</span>
      </button>

      {scope.canViewOverall && allowOverallHere && (
        <button
          type="button"
          onClick={() => handleSelect('overall')}
          disabled={isPending}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 cursor-pointer ${
            scope.activeView === 'overall'
              ? 'bg-slate-900 dark:bg-indigo-500 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers size={12} />
          <span>Overall</span>
        </button>
      )}

      {isPending && <Loader2 size={12} className="animate-spin text-amber-500 mx-1" />}
    </div>
  )
}
