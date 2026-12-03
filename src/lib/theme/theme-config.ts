export type AppTheme = 'light' | 'medium' | 'dark'

export const THEME_STORAGE_KEY = 'thennakoon_theme'
export const DEFAULT_APP_THEME: AppTheme = 'light'

export function normalizeAppTheme(value: string | null | undefined): AppTheme {
  if (value === 'medium' || value === 'dark' || value === 'light') {
    return value
  }
  return DEFAULT_APP_THEME
}

/**
 * Synchronous pre-hydration script placed in RootLayout <head> so
 * the persisted theme applies before first paint without FOUC.
 */
export const THEME_INIT_SCRIPT = `
(function() {
  try {
    var stored = window.localStorage.getItem('${THEME_STORAGE_KEY}');
    var theme = (stored === 'light' || stored === 'medium' || stored === 'dark') ? stored : '${DEFAULT_APP_THEME}';
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
`.trim()
