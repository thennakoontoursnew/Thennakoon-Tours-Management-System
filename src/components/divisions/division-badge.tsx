import {
  DIVISION_META,
  normalizeActiveDivisionView,
  type ActiveDivisionView,
} from '@/lib/divisions/division-config'

export function DivisionBadge({
  division,
  size = 'sm',
}: {
  division?: ActiveDivisionView | string | null
  size?: 'xs' | 'sm'
}) {
  const div = normalizeActiveDivisionView(division)
  const meta = DIVISION_META[div]
  const cls =
    div === 'overall'
      ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
      : div === 'hiring'
        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
  const sizeCls = size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'

  return (
    <span className={`inline-flex items-center rounded-full border font-bold uppercase tracking-wider ${cls} ${sizeCls}`}>
      {meta.shortLabel}
    </span>
  )
}
