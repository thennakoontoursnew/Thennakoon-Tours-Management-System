'use client'

import { useSyncExternalStore } from 'react'
import { Sun, Contrast, Moon } from 'lucide-react'
import {
  DEFAULT_APP_THEME,
  THEME_STORAGE_KEY,
  normalizeAppTheme,
  type AppTheme,
} from '@/lib/theme/theme-config'

const THEME_CHANGE_EVENT = 'thennakoon-theme-change'

function applyThemeToDocument(theme: AppTheme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  if (theme === 'dark') {
    root.classList.add('dark')
    root.style.colorScheme = 'dark'
  } else {
    root.classList.remove('dark')
    root.style.colorScheme = 'light'
  }
}

function readThemeSnapshot(): AppTheme {
  if (typeof window === 'undefined') return DEFAULT_APP_THEME
  const attr = document.documentElement.getAttribute('data-theme')
  if (attr === 'light' || attr === 'medium' || attr === 'dark') {
    return attr
  }
  try {
    return normalizeAppTheme(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return DEFAULT_APP_THEME
  }
}

function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const handleStorage = (e: StorageEvent) => {
    if (!e.key || e.key === THEME_STORAGE_KEY) {
      applyThemeToDocument(normalizeAppTheme(e.newValue))
      onStoreChange()
    }
  }
  const handleCustom = () => onStoreChange()

  window.addEventListener('storage', handleStorage)
  window.addEventListener(THEME_CHANGE_EVENT, handleCustom)
  return () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(THEME_CHANGE_EVENT, handleCustom)
  }
}

const THEME_OPTIONS: Array<{
  id: AppTheme
  label: string
  title: string
  Icon: typeof Sun
}> = [
  { id: 'light', label: 'Light', title: 'Light Mode (Crisp White)', Icon: Sun },
  { id: 'medium', label: 'Medium', title: 'Medium Mode (Soft Eye-Comfort Slate)', Icon: Contrast },
  { id: 'dark', label: 'Dark', title: 'Dark Mode (Deep Slate)', Icon: Moon },
]

export function ThemeSwitcher() {
  const activeTheme = useSyncExternalStore(
    subscribeTheme,
    readThemeSnapshot,
    () => DEFAULT_APP_THEME
  )

  const handleSelectTheme = (nextTheme: AppTheme) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
    } catch {
      // Ignore storage quota / private mode failures
    }
    applyThemeToDocument(nextTheme)
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }

  return (
    <div
      role="radiogroup"
      aria-label="Color theme mode"
      className="theme-switcher-group inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 shadow-2xs"
    >
      {THEME_OPTIONS.map(({ id, label, title, Icon }) => {
        const isActive = activeTheme === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={`${label} theme`}
            title={title}
            onClick={() => handleSelectTheme(id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
              isActive
                ? 'bg-amber-400 text-slate-950 font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon size={13} className="shrink-0" />
            <span className="hidden lg:inline">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
