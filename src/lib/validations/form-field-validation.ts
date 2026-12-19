export interface RequiredFieldRule {
  key: string
  label: string
  valid: boolean
  message?: string
  elementId?: string
}

export interface RequiredValidationResult {
  valid: boolean
  errors: Record<string, string>
  missingLabels: string[]
  firstKey: string | null
  firstElementId: string | null
  summary: string
}

/**
 * Evaluates ordered mandatory field rules and builds field-level errors plus a concise user summary.
 */
export function validateRequiredRules(rules: RequiredFieldRule[]): RequiredValidationResult {
  const errors: Record<string, string> = {}
  const missingLabels: string[] = []
  let firstKey: string | null = null
  let firstElementId: string | null = null

  for (const rule of rules) {
    if (!rule.valid) {
      errors[rule.key] = rule.message || 'This field is required'
      missingLabels.push(rule.label)
      if (!firstKey) {
        firstKey = rule.key
        firstElementId = rule.elementId || rule.key
      }
    }
  }

  const valid = missingLabels.length === 0
  const preview = missingLabels.slice(0, 3).join(', ')
  const extraCount = missingLabels.length > 3 ? ` (+${missingLabels.length - 3} more)` : ''
  const summary = valid
    ? ''
    : `Please complete required field${missingLabels.length > 1 ? 's' : ''}: ${preview}${extraCount}.`

  return {
    valid,
    errors,
    missingLabels,
    firstKey,
    firstElementId,
    summary,
  }
}

/**
 * Smoothly scrolls the viewport to an invalid field container and focuses its interactive control.
 */
export function scrollAndFocusField(elementId?: string | null): void {
  if (typeof document === 'undefined' || !elementId) return
  window.requestAnimationFrame(() => {
    const target = document.getElementById(elementId)
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const focusable =
      target.matches('input, select, textarea, button')
        ? (target as HTMLElement)
        : (target.querySelector('input, select, textarea, button') as HTMLElement | null)
    focusable?.focus({ preventScroll: true })
  })
}

/**
 * Appends visible red border & ring styling when a field has a validation error.
 */
export function getFieldValidationClass(
  baseClass: string,
  hasError: boolean,
  defaultBorderClass: string = 'border-slate-200 dark:border-slate-700'
): string {
  return hasError
    ? `${baseClass} border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500 focus:ring-rose-500/30`
    : `${baseClass} ${defaultBorderClass}`
}
