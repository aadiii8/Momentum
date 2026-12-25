import { useCallback, useEffect, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import type { BackupPreview, MomentumBackupEnvelope } from '@/domain/backup'
import type { DataStoreSummary } from '@/repositories/contracts'
import {
  exportMomentumBackup,
  inspectMomentumBackup,
  resetMomentumData,
  restoreMomentumBackup,
  triggerJsonDownload,
} from '@/services/backup-service'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export interface PendingImport {
  filename: string
  backup: MomentumBackupEnvelope
  preview: BackupPreview
}

export interface UseDataManagementResult {
  summary: DataStoreSummary | null
  isLoadingSummary: boolean
  isBusy: boolean
  pendingImport: PendingImport | null
  error: string | null
  successMessage: string | null
  clearFeedback: () => void
  reloadSummary: () => Promise<void>
  exportBackup: () => Promise<void>
  inspectImportFile: (file: File) => Promise<void>
  cancelPendingImport: () => void
  confirmRestore: () => Promise<void>
  resetAllData: () => Promise<void>
}

/** Coordinates local JSON backup export, Zod-validated import, and atomic data reset. */
export function useDataManagement(): UseDataManagementResult {
  const repos = useRepositories()
  const hydrateSettings = useSettingsStore((state) => state.hydrate)
  const hydrateTimer = useTimerStore((state) => state.hydrate)

  const [summary, setSummary] = useState<DataStoreSummary | null>(null)
  const [isLoadingSummary, setIsLoadingSummary] = useState(true)
  const [isBusy, setIsBusy] = useState(false)
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const reloadSummary = useCallback(async () => {
    setIsLoadingSummary(true)
    try {
      const next = await repos.dataManagement.getSummary()
      setSummary(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read local database summary.')
    } finally {
      setIsLoadingSummary(false)
    }
  }, [repos])

  useEffect(() => {
    void reloadSummary()
  }, [reloadSummary])

  const clearFeedback = useCallback(() => {
    setError(null)
    setSuccessMessage(null)
  }, [])

  const exportBackup = useCallback(async () => {
    setIsBusy(true)
    setError(null)
    setSuccessMessage(null)
    try {
      const result = await exportMomentumBackup(repos.dataManagement)
      triggerJsonDownload(result.filename, result.json)
      setSuccessMessage('Backup saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save backup.')
    } finally {
      setIsBusy(false)
    }
  }, [repos])

  const inspectImportFile = useCallback(async (file: File) => {
    setError(null)
    setSuccessMessage(null)
    try {
      const text = await file.text()
      const result = inspectMomentumBackup(text)
      if (!result.ok) {
        setPendingImport(null)
        setError(result.error)
        return
      }
      setPendingImport({
        filename: file.name,
        backup: result.backup,
        preview: result.preview,
      })
    } catch (err) {
      setPendingImport(null)
      setError(err instanceof Error ? err.message : 'Failed to read the selected backup file.')
    }
  }, [])

  const cancelPendingImport = useCallback(() => {
    setPendingImport(null)
  }, [])

  const confirmRestore = useCallback(async () => {
    if (!pendingImport) {
      return
    }
    setIsBusy(true)
    setError(null)
    setSuccessMessage(null)
    try {
      await restoreMomentumBackup(repos.dataManagement, pendingImport.backup)
      await Promise.all([hydrateSettings(repos.settings), hydrateTimer(repos)])
      await reloadSummary()
      setSuccessMessage(
        `Backup restored from ${pendingImport.filename} (${pendingImport.preview.activitiesCount} activities, ${pendingImport.preview.focusSessionsCount} focus sessions).`,
      )
      setPendingImport(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore backup.')
    } finally {
      setIsBusy(false)
    }
  }, [pendingImport, repos, hydrateSettings, hydrateTimer, reloadSummary])

  const resetAllData = useCallback(async () => {
    setIsBusy(true)
    setError(null)
    setSuccessMessage(null)
    try {
      await resetMomentumData(repos.dataManagement)
      await Promise.all([hydrateSettings(repos.settings), hydrateTimer(repos)])
      await reloadSummary()
      setSuccessMessage('Application data reset to default baseline.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset application data.')
    } finally {
      setIsBusy(false)
    }
  }, [repos, hydrateSettings, hydrateTimer, reloadSummary])

  return {
    summary,
    isLoadingSummary,
    isBusy,
    pendingImport,
    error,
    successMessage,
    clearFeedback,
    reloadSummary,
    exportBackup,
    inspectImportFile,
    cancelPendingImport,
    confirmRestore,
    resetAllData,
  }
}
