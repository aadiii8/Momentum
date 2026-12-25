import type { ThemeMode } from '@/domain/models'

/** Enforces Momentum's minimalist dark theme on the document root. */
export function applyTheme(_theme: ThemeMode = 'dark'): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    root.classList.add('dark')
    root.style.colorScheme = 'dark'
  }
}
