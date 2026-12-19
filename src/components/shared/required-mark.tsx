'use client'

export function RequiredMark() {
  return (
    <span className="text-rose-500 font-bold ml-0.5" aria-hidden="true">
      *
    </span>
  )
}

export function FieldErrorMessage({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400" role="alert">
      {message}
    </p>
  )
}
