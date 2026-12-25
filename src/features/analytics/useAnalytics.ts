import { trackingNow } from '@/domain/tracking-clock'
import { useTimerStore } from '@/stores/timer-store'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { DEFAULT_MIN_SESSION_THRESHOLD_MS } from '@/domain/defaults'
import {
  aggregateRangeAnalytics,
  getDateRangeForPreset,
  shiftDateKey,
  type AnalyticsDatePreset,
  type RangeAnalyticsSummary,
} from '@/domain/analytics'
import type { Category, TimeFormat } from '@/domain/models'
import { formatLocalDateKey, isValidDateKey } from '@/domain/validation'
import { useSettingsStore } from '@/stores/settings-store'

export interface UseAnalyticsResult {
  preset: AnalyticsDatePreset
  startDateKey: string
  endDateKey: string
  customStartDateKey: string
  customEndDateKey: string
  rangeError: string | null
  summary: RangeAnalyticsSummary | null
  categoryMap: Record<string, Category>
  timeFormat: TimeFormat
  weekStartsOn: 0 | 1
  isLoading: boolean
  error: string | null
  setPreset: (preset: AnalyticsDatePreset) => void
  setCustomRange: (startDateKey: string, endDateKey: string) => void
  reload: () => Promise<void>
}

/** Loads bounded persisted records for Analytics presets and custom date ranges. */
export function useAnalytics(range?:[string,string]): UseAnalyticsResult {
  const repos = useRepositories()
  const completedFocus = useTimerStore((state) => state.lastCompletedFocusSession)
  const settings = useSettingsStore((state) => state.settings)

  const todayKey = formatLocalDateKey(trackingNow())
  const weekStartsOn = settings?.weekStartsOn ?? 1
  const minThresholdMs = settings?.minSessionThresholdMs ?? DEFAULT_MIN_SESSION_THRESHOLD_MS

  const [internalPreset, setPresetState] = useState<AnalyticsDatePreset>('last7')
  const [internalStart, setCustomStartDateKey] = useState(() => shiftDateKey(todayKey, -6))
  const [internalEnd, setCustomEndDateKey] = useState(todayKey)
  const preset = range ? "custom" : internalPreset
  const [customStartDateKey,customEndDateKey] = range ?? [internalStart,internalEnd]
  const [summary, setSummary] = useState<RangeAnalyticsSummary | null>(null)
  const [categoryMap, setCategoryMap] = useState<Record<string, Category>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const { startDateKey, endDateKey, rangeError } = useMemo(() => {
    if (preset === 'custom') {
      if (!isValidDateKey(customStartDateKey) || !isValidDateKey(customEndDateKey)) {
        return {
          startDateKey: customStartDateKey,
          endDateKey: customEndDateKey,
          rangeError: 'Please choose valid start and end dates.',
        }
      }
      if (customStartDateKey > customEndDateKey) {
        return {
          startDateKey: customStartDateKey,
          endDateKey: customEndDateKey,
          rangeError: 'Start date cannot be later than end date.',
        }
      }
      return {
        startDateKey: customStartDateKey,
        endDateKey: customEndDateKey,
        rangeError: null,
      }
    }

    const window = getDateRangeForPreset(preset, todayKey, weekStartsOn)
    return {
      startDateKey: window.startDateKey,
      endDateKey: window.endDateKey,
      rangeError: null,
    }
  }, [preset, customStartDateKey, customEndDateKey, todayKey, weekStartsOn])

  const request = useRef(0)
  const loadAnalytics = useCallback(async (silent = false) => {
    const ticket = ++request.current
    if (rangeError) {
      setIsLoading(false)
      return
    }
    if (!silent) setIsLoading(true)
    setError(null)
    try {
      const [activitiesWindow, focusWindow, categories] = await Promise.all([
        repos.activities.listByDateRange(startDateKey, endDateKey),
        repos.focusSessions.listByDateRange(startDateKey, endDateKey),
        repos.categories.getAll({ includeArchived: true }),
      ])

      if (ticket !== request.current) return
      const catMap: Record<string, Category> = {}
      for (const cat of categories) {
        catMap[cat.id] = cat
      }

      const computed = aggregateRangeAnalytics({
        startDateKey,
        endDateKey,
        activities: activitiesWindow,
        focusSessions: focusWindow,
        categories,
        minSessionThresholdMs: minThresholdMs,
        nowMs: trackingNow(),
      })

      setCategoryMap(catMap)
      setSummary(computed)
    } catch (err) {
      if (ticket !== request.current) return
      setError(err instanceof Error ? err.message : 'Failed to load analytics data.')
    } finally {
      if (ticket === request.current) setIsLoading(false)
    }
  }, [repos, startDateKey, endDateKey, minThresholdMs, rangeError])

  const previousCompletion = useRef(completedFocus)
  useEffect(() => {
    const silent = previousCompletion.current !== completedFocus
    previousCompletion.current = completedFocus
    void loadAnalytics(silent)
  }, [loadAnalytics, completedFocus])

  const setPreset = useCallback((nextPreset: AnalyticsDatePreset) => {
    setPresetState(nextPreset)
  }, [])

  const setCustomRange = useCallback((start: string, end: string) => {
    setCustomStartDateKey(start)
    setCustomEndDateKey(end)
  }, [])

  return {
    preset,
    startDateKey,
    endDateKey,
    customStartDateKey,
    customEndDateKey,
    rangeError,
    summary,
    categoryMap,
    timeFormat: settings?.timeFormat ?? '12h',
    weekStartsOn,
    isLoading,
    error,
    setPreset,
    setCustomRange,
    reload: loadAnalytics,
  }
}
