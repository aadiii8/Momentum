import { isTauri } from '@tauri-apps/api/core'
import { create } from 'zustand'
import type { AppSettings } from '@/domain/models'
import { applyTheme } from '@/lib/theme'
import type { SettingsRepository, UpdateSettingsInput } from '@/repositories/contracts'

interface SettingsState {
  settings: AppSettings | null
  isLoading: boolean
  isSaving: boolean
  error: string | null
  hydrate: (repo: SettingsRepository) => Promise<void>
  updateSettings: (repo: SettingsRepository, patch: UpdateSettingsInput) => Promise<AppSettings>
  reset: () => void
}

const INITIAL_STATE = {
  settings: null,
  isLoading: false,
  isSaving: false,
  error: null,
}

export const useSettingsStore = create<SettingsState>((set) => ({
  ...INITIAL_STATE,

  hydrate: async (repo) => {
    set({ isLoading: true, error: null })
    try {
      let loaded = await repo.get()
      // Apply the desktop clock change once. Later choices and restores take precedence.
      if (loaded && isTauri() && !localStorage.getItem('momentum.clock.v1')) {
        if (loaded.timeFormat !== '12h') loaded = await repo.update({ timeFormat: '12h' })
        localStorage.setItem('momentum.clock.v1', '1')
      }
      if (!loaded) {
        set({
          settings: null,
          isLoading: false,
          error: 'Application settings could not be loaded.',
        })
        return
      }
      applyTheme(loaded.theme)
      set({ settings: loaded, isLoading: false, error: null })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load settings.'
      set({ isLoading: false, error: message })
    }
  },

  updateSettings: async (repo, patch) => {
    set({ isSaving: true, error: null })
    try {
      const updated = await repo.update(patch)
      applyTheme(updated.theme)
      set({ settings: updated, isSaving: false, error: null })
      return updated
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to update settings.'
      set({ isSaving: false, error: message })
      throw error
    }
  },

  reset: () => {
    set(INITIAL_STATE)
  },
}))
