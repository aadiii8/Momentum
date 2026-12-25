import { useCallback, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import type { AppSettings } from '@/domain/models'
import type { UpdateSettingsInput } from '@/repositories/contracts'
import { useSettingsStore } from '@/stores/settings-store'

export interface UseSettingsResult {
  settings: AppSettings | null
  isLoading: boolean
  isSaving: boolean
  error: string | null
  successMessage: string | null
  updatePreference: (patch: UpdateSettingsInput, message?: string) => Promise<void>
}

/** Coordinates application settings reads and updates through Zustand + SettingsRepository. */
export function useSettings(): UseSettingsResult {
  const { settings: settingsRepo } = useRepositories()
  const settings = useSettingsStore((state) => state.settings)
  const isLoading = useSettingsStore((state) => state.isLoading)
  const isSaving = useSettingsStore((state) => state.isSaving)
  const storeError = useSettingsStore((state) => state.error)
  const updateSettings = useSettingsStore((state) => state.updateSettings)

  const [localError, setLocalError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const updatePreference = useCallback(
    async (patch: UpdateSettingsInput, message = 'Settings saved.') => {
      setLocalError(null)
      setSuccessMessage(null)
      try {
        await updateSettings(settingsRepo, patch)
        setSuccessMessage(message)
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Failed to save settings.')
        throw err
      }
    },
    [settingsRepo, updateSettings],
  )

  return {
    settings,
    isLoading,
    isSaving,
    error: localError ?? storeError,
    successMessage,
    updatePreference,
  }
}
