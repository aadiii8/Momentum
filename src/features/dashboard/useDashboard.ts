import { trackingNow } from '@/domain/tracking-clock'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { DEFAULT_MIN_SESSION_THRESHOLD_MS } from '@/domain/defaults'
import {
  aggregateRangeAnalytics,
  computeDailyGoalProgress,
  type DailyGoalProgressSummary,
  type RangeAnalyticsSummary,
} from '@/domain/analytics'
import type { Activity, Category, FocusSession, TimeFormat } from '@/domain/models'
import { calculateActiveDurationForDate, calculateRemainingDurationMs } from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export interface ActiveDashboardTimer {
  kind: 'activity' | 'focus'
  title: string
  status: 'running' | 'paused'
  liveElapsedTodayMs: number
  remainingMs: number | null
  href: '/tracker' | '/focus'
}

export interface UseDashboardResult {
  todayDateKey: string
  summary: RangeAnalyticsSummary | null
  goalProgress: DailyGoalProgressSummary | null
  recentActivities: Activity[]
  recentFocusSessions: FocusSession[]
  categoryMap: Record<string, Category>
  activeTimer: ActiveDashboardTimer | null
  timeFormat: TimeFormat
  isLoading: boolean
  error: string | null
  reload: () => Promise<void>
}

/** Loads today's persisted records, effective daily goals, and live active timer readout for Dashboard. */
export function useDashboard(): UseDashboardResult {
  const repos = useRepositories()
  const settings = useSettingsStore((state) => state.settings)
  const activeActivity = useTimerStore((state) => state.activeActivity)
  const activeFocusSession = useTimerStore((state) => state.activeFocusSession)
  const nowMs = useTimerStore((state) => state.nowMs)

  // Tick display clock in memory without issuing per-second IndexedDB queries.

  const [summary, setSummary] = useState<RangeAnalyticsSummary | null>(null)
  const [goalProgress, setGoalProgress] = useState<DailyGoalProgressSummary | null>(null)
  const [recentActivities, setRecentActivities] = useState<Activity[]>([])
  const [recentFocusSessions, setRecentFocusSessions] = useState<FocusSession[]>([])
  const [categoryMap, setCategoryMap] = useState<Record<string, Category>>({})
  const [todayDateKey, setTodayDateKey] = useState(() => formatLocalDateKey(trackingNow()))
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const minThresholdMs = settings?.minSessionThresholdMs ?? DEFAULT_MIN_SESSION_THRESHOLD_MS

  const loadDashboard = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const currentNowMs = trackingNow()
      const todayKey = formatLocalDateKey(currentNowMs)

      const [activitiesWindow, focusWindow, categories, effectiveGoal, recentActs, recentFocus] =
        await Promise.all([
          repos.activities.listByDateRange(todayKey, todayKey),
          repos.focusSessions.listByDateRange(todayKey, todayKey),
          repos.categories.getAll({ includeArchived: true }),
          repos.dailyGoals.getEffectiveForDate(todayKey),
          repos.activities.listRecent(10),
          repos.focusSessions.listRecent(10),
        ])

      const catMap: Record<string, Category> = {}
      for (const cat of categories) {
        catMap[cat.id] = cat
      }

      const todaySummary = aggregateRangeAnalytics({
        startDateKey: todayKey,
        endDateKey: todayKey,
        activities: activitiesWindow,
        focusSessions: focusWindow,
        categories,
        minSessionThresholdMs: minThresholdMs,
        nowMs: currentNowMs,
      })

      setTodayDateKey(todayKey)
      setCategoryMap(catMap)
      setSummary(todaySummary)
      setGoalProgress(
        computeDailyGoalProgress(
          effectiveGoal,
          todaySummary.productiveMs,
          todaySummary.totalFocusMs,
        ),
      )
      setRecentActivities(recentActs.filter((a) => a.status === 'completed').slice(0, 5))
      setRecentFocusSessions(
        recentFocus
          .filter((s) => s.status === 'completed' || s.status === 'aborted')
          .slice(0, 5),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.')
    } finally {
      setIsLoading(false)
    }
  }, [repos, minThresholdMs])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  // Refresh persisted totals once when an active timer stops or completes.
  const activeTimerId = activeActivity?.id ?? activeFocusSession?.id ?? null
  const prevActiveTimerIdRef = useRef<string | null>(activeTimerId)
  useEffect(() => {
    if (prevActiveTimerIdRef.current !== null && activeTimerId === null) {
      void loadDashboard()
    }
    prevActiveTimerIdRef.current = activeTimerId
  }, [activeTimerId, loadDashboard])

  const effectiveNowMs = nowMs > 0 ? nowMs : trackingNow()
  let activeTimer: ActiveDashboardTimer | null = null
  if (activeActivity && (activeActivity.status === 'running' || activeActivity.status === 'paused')) {
    activeTimer = {
      kind: 'activity',
      title: activeActivity.title,
      status: activeActivity.status,
      liveElapsedTodayMs: calculateActiveDurationForDate(activeActivity, todayDateKey, effectiveNowMs),
      remainingMs: null,
      href: '/tracker',
    }
  } else if (
    activeFocusSession &&
    (activeFocusSession.status === 'running' || activeFocusSession.status === 'paused')
  ) {
    activeTimer = {
      kind: 'focus',
      title: activeFocusSession.label,
      status: activeFocusSession.status,
      liveElapsedTodayMs: calculateActiveDurationForDate(
        activeFocusSession,
        todayDateKey,
        effectiveNowMs,
      ),
      remainingMs: calculateRemainingDurationMs(activeFocusSession, effectiveNowMs),
      href: '/focus',
    }
  }

  return {
    todayDateKey,
    summary,
    goalProgress,
    recentActivities,
    recentFocusSessions,
    categoryMap,
    activeTimer,
    timeFormat: settings?.timeFormat ?? '12h',
    isLoading,
    error,
    reload: loadDashboard,
  }
}
