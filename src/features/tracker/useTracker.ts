import { trackingNow } from '@/domain/tracking-clock'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import type { Activity, Category, FocusSession, TimeFormat } from '@/domain/models'
import {
  calculateActiveDurationForDate,
  calculateActiveDurationMs,
  doesActivityOverlapDate,
  type ValidatedManualActivity,
} from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'
import type { StartActivityTimerInput } from '@/services/activity-timer-service'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export interface TodayActivityEntry {
  activity: Activity
  durationForTodayMs: number
}

export interface UseTrackerResult {
  categories: Category[]
  categoryMap: Record<string, Category>
  activeActivity: Activity | null
  blockingFocusSession: FocusSession | null
  elapsedMs: number
  todayDateKey: string
  todayActivities: TodayActivityEntry[]
  todayTotalMs: number
  recentActivities: Activity[]
  timeFormat: TimeFormat
  isLoading: boolean
  isSubmitting: boolean
  isTransitioning: boolean
  error: string | null
  successMessage: string | null
  clearFeedback: () => void
  startTimer: (input: StartActivityTimerInput) => Promise<void>
  pauseTimer: () => Promise<void>
  resumeTimer: () => Promise<void>
  stopTimer: () => Promise<void>
  createManualActivity: (input: ValidatedManualActivity) => Promise<void>
  updateManualActivity: (existing: Activity, input: ValidatedManualActivity) => Promise<void>
  deleteActivity: (id: string) => Promise<void>
}

/** Coordinates live timer controls, reload recovery, and manual activity CRUD. */
export function useTracker(): UseTrackerResult {
  const repos = useRepositories()
  const settings = useSettingsStore((state) => state.settings)

  const activeActivity = useTimerStore((state) => state.activeActivity)
  const blockingFocusSession = useTimerStore((state) => state.activeFocusSession)
  const nowMs = useTimerStore((state) => state.nowMs)
  const isTransitioning = useTimerStore((state) => state.isTransitioning)
  const timerError = useTimerStore((state) => state.error)
  const startAction = useTimerStore((state) => state.startActivity)
  const pauseAction = useTimerStore((state) => state.pauseActivity)
  const resumeAction = useTimerStore((state) => state.resumeActivity)
  const stopAction = useTimerStore((state) => state.stopActivity)
  const clearTimerError = useTimerStore((state) => state.clearError)


  const [allCategories, setAllCategories] = useState<Category[]>([])
  const [recentRaw, setRecentRaw] = useState<Activity[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLocalError(null)
    try {
      const [cats, recent] = await Promise.all([
        repos.categories.getAll({ includeArchived: true }),
        repos.activities.listRecent(100),
      ])
      setAllCategories(cats)
      setRecentRaw(recent)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to load activity tracker data.')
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
  const todayDateKey = formatLocalDateKey(effectiveNowMs)

  const completedActivities = useMemo(
    () => recentRaw.filter((item) => item.status === 'completed'),
    [recentRaw],
  )

  const todayActivities = useMemo<TodayActivityEntry[]>(() => {
    return completedActivities
      .filter((item) => doesActivityOverlapDate(item, todayDateKey, effectiveNowMs))
      .map((activity) => ({
        activity,
        durationForTodayMs: calculateActiveDurationForDate(
          activity,
          todayDateKey,
          effectiveNowMs,
        ),
      }))
  }, [completedActivities, todayDateKey, effectiveNowMs])

  const elapsedMs = useMemo(() => {
    if (!activeActivity) {
      return 0
    }
    return calculateActiveDurationMs(activeActivity, effectiveNowMs)
  }, [activeActivity, effectiveNowMs])

  const todayTotalMs = useMemo(() => {
    const completedSum = todayActivities.reduce((sum, entry) => sum + entry.durationForTodayMs, 0)
    const activeTodayMs = activeActivity
      ? calculateActiveDurationForDate(activeActivity, todayDateKey, effectiveNowMs)
      : 0
    return completedSum + activeTodayMs
  }, [todayActivities, activeActivity, todayDateKey, effectiveNowMs])

  const clearFeedback = useCallback(() => {
    setLocalError(null)
    setSuccessMessage(null)
    clearTimerError()
  }, [clearTimerError])

  const startTimer = useCallback(
    async (input: StartActivityTimerInput) => {
      clearFeedback()
      await startAction(repos, input)
      setSuccessMessage(`Started tracking "${input.title.trim()}".`)
    },
    [clearFeedback, repos, startAction],
  )

  const pauseTimer = useCallback(async () => {
    clearFeedback()
    await pauseAction(repos)
    setSuccessMessage('Activity timer paused.')
  }, [clearFeedback, pauseAction, repos])

  const resumeTimer = useCallback(async () => {
    clearFeedback()
    await resumeAction(repos)
    setSuccessMessage('Activity timer resumed.')
  }, [clearFeedback, repos, resumeAction])

  const stopTimer = useCallback(async () => {
    clearFeedback()
    const completed = await stopAction(repos)
    await loadData()
    setSuccessMessage(`Saved "${completed.title}".`)
  }, [clearFeedback, loadData, repos, stopAction])

  const createManualActivity = useCallback(
    async (input: ValidatedManualActivity) => {
      setIsSubmitting(true)
      clearFeedback()
      try {
        await repos.activities.create({
          title: input.title,
          categoryId: input.categoryId,
          notes: input.notes,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
          pauseIntervals: [],
          durationMs: input.endedAt - input.startedAt,
          dateKey: input.dateKey,
          status: 'completed',
          entryType: 'manual',
        })
        await loadData()
        setSuccessMessage(`Logged "${input.title}".`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to log manual activity.'
        setLocalError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [clearFeedback, loadData, repos],
  )

  const updateManualActivity = useCallback(
    async (existing: Activity, input: ValidatedManualActivity) => {
      setIsSubmitting(true)
      clearFeedback()
      try {
        const timestampsChanged =
          input.startedAt !== existing.startedAt || input.endedAt !== existing.endedAt

        const nextPauseIntervals = timestampsChanged ? [] : existing.pauseIntervals
        const nextDurationMs = timestampsChanged
          ? input.endedAt - input.startedAt
          : existing.durationMs

        await repos.activities.update(existing.id, {
          title: input.title,
          categoryId: input.categoryId,
          notes: input.notes,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
          pauseIntervals: nextPauseIntervals,
          durationMs: nextDurationMs,
          dateKey: input.dateKey,
        })
        await loadData()
        setSuccessMessage(`Updated "${input.title}".`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update activity.'
        setLocalError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [clearFeedback, loadData, repos],
  )

  const deleteActivity = useCallback(
    async (id: string) => {
      setIsSubmitting(true)
      clearFeedback()
      try {
        await repos.activities.delete(id)
        await loadData()
        setSuccessMessage('Activity deleted.')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete activity.'
        setLocalError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [clearFeedback, loadData, repos],
  )

  return {
    categories: selectableCategories,
    categoryMap,
    activeActivity,
    blockingFocusSession,
    elapsedMs,
    todayDateKey,
    todayActivities,
    todayTotalMs,
    recentActivities: completedActivities,
    timeFormat: settings?.timeFormat ?? '12h',
    isLoading,
    isSubmitting,
    isTransitioning,
    error: localError ?? timerError,
    successMessage,
    clearFeedback,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    createManualActivity,
    updateManualActivity,
    deleteActivity,
  }
}
