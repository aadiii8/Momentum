import { trackingNow } from '@/domain/tracking-clock'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { DEFAULT_FOCUS_DURATION_MS } from '@/domain/defaults'
import type { Activity, Category, FocusSession, TimeFormat } from '@/domain/models'
import { calculateActiveDurationMs, calculateRemainingDurationMs } from '@/domain/timer'
import type { StartFocusSessionInput } from '@/services/focus-session-service'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export interface UseFocusResult {
  categories: Category[]
  categoryMap: Record<string, Category>
  activeFocusSession: FocusSession | null
  blockingActivity: Activity | null
  lastCompletedFocusSession: FocusSession | null
  remainingMs: number
  elapsedMs: number
  defaultFocusMinutes: number
  recentSessions: FocusSession[]
  timeFormat: TimeFormat
  isLoading: boolean
  isTransitioning: boolean
  error: string | null
  successMessage: string | null
  clearFeedback: () => void
  startSession: (input: StartFocusSessionInput) => Promise<void>
  pauseSession: () => Promise<void>
  resumeSession: () => Promise<void>
  stopSession: () => Promise<void>
}

/** Coordinates Focus Session controls and history via useTimerStore. */
export function useFocus(): UseFocusResult {
  const repos = useRepositories()
  const settings = useSettingsStore((state) => state.settings)

  const activeFocusSession = useTimerStore((state) => state.activeFocusSession)
  const blockingActivity = useTimerStore((state) => state.activeActivity)
  const lastCompletedFocusSession = useTimerStore((state) => state.lastCompletedFocusSession)
  const nowMs = useTimerStore((state) => state.nowMs)
  const isTransitioning = useTimerStore((state) => state.isTransitioning)
  const timerError = useTimerStore((state) => state.error)

  const startAction = useTimerStore((state) => state.startFocusSession)
  const pauseAction = useTimerStore((state) => state.pauseFocusSession)
  const resumeAction = useTimerStore((state) => state.resumeFocusSession)
  const stopAction = useTimerStore((state) => state.stopFocusSession)
  const clearLastCompleted = useTimerStore((state) => state.clearLastCompletedFocus)
  const clearTimerError = useTimerStore((state) => state.clearError)


  const [allCategories, setAllCategories] = useState<Category[]>([])
  const [recentRaw, setRecentRaw] = useState<FocusSession[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [localError, setLocalError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLocalError(null)
    try {
      const [cats, recent] = await Promise.all([
        repos.categories.getAll({ includeArchived: true }),
        repos.focusSessions.listRecent(100),
      ])
      setAllCategories(cats)
      setRecentRaw(recent)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to load focus sessions.')
    } finally {
      setIsLoading(false)
    }
  }, [repos])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectableCategories = useMemo(
    () => allCategories.filter((cat) => !cat.isArchived),
    [allCategories],
  )

  const categoryMap = useMemo(() => {
    const map: Record<string, Category> = {}
    for (const cat of allCategories) {
      map[cat.id] = cat
    }
    return map
  }, [allCategories])

  const effectiveNowMs = nowMs > 0 ? nowMs : trackingNow()

  const remainingMs = useMemo(() => {
    if (!activeFocusSession) {
      return 0
    }
    return calculateRemainingDurationMs(activeFocusSession, effectiveNowMs)
  }, [activeFocusSession, effectiveNowMs])

  const elapsedMs = useMemo(() => {
    if (!activeFocusSession) {
      return 0
    }
    return calculateActiveDurationMs(activeFocusSession, effectiveNowMs)
  }, [activeFocusSession, effectiveNowMs])

  useEffect(() => {
    if (lastCompletedFocusSession) {
      void loadData()
      setSuccessMessage(`Completed focus session "${lastCompletedFocusSession.label}".`)
    }
  }, [lastCompletedFocusSession, loadData])

  const recentSessions = useMemo(
    () => recentRaw.filter((s) => s.status === 'completed' || s.status === 'aborted'),
    [recentRaw],
  )

  const clearFeedback = useCallback(() => {
    setLocalError(null)
    setSuccessMessage(null)
    clearTimerError()
  }, [clearTimerError])

  const startSession = useCallback(
    async (input: StartFocusSessionInput) => {
      clearFeedback()
      clearLastCompleted()
      const started = await startAction(repos, input)
      setSuccessMessage(`Focus session "${started.label}" started.`)
    },
    [clearFeedback, clearLastCompleted, repos, startAction],
  )

  const pauseSession = useCallback(async () => {
    clearFeedback()
    await pauseAction(repos)
    setSuccessMessage('Focus session paused.')
  }, [clearFeedback, pauseAction, repos])

  const resumeSession = useCallback(async () => {
    clearFeedback()
    await resumeAction(repos)
    setSuccessMessage('Focus session resumed.')
  }, [clearFeedback, repos, resumeAction])

  const stopSession = useCallback(async () => {
    clearFeedback()
    const stopped = await stopAction(repos)
    await loadData()
    setSuccessMessage(`Stopped "${stopped.label}".`)
  }, [clearFeedback, loadData, repos, stopAction])

  const defaultFocusMinutes = Math.round(
    (settings?.defaultFocusDurationMs ?? DEFAULT_FOCUS_DURATION_MS) / 60_000,
  )

  return {
    categories: selectableCategories,
    categoryMap,
    activeFocusSession,
    blockingActivity,
    lastCompletedFocusSession,
    remainingMs,
    elapsedMs,
    defaultFocusMinutes,
    recentSessions,
    timeFormat: settings?.timeFormat ?? '12h',
    isLoading,
    isTransitioning,
    error: localError ?? timerError,
    successMessage,
    clearFeedback,
    startSession,
    pauseSession,
    resumeSession,
    stopSession,
  }
}
