import { MomentumDataError } from '@/domain/errors'
import type {
  Activity,
  Category,
  CategoryClassification,
  DailyGoal,
  FocusSession,
  WeekStartDay,
} from '@/domain/models'
import {
  calculateActiveDurationForDate,
  calculateActiveDurationMs,
  doesActivityOverlapDate,
  getLocalDayWindow,
} from '@/domain/timer'
import { isValidDateKey } from '@/domain/validation'

export type AnalyticsDatePreset = 'today' | 'thisWeek' | 'last7' | 'last30' | 'custom'

export interface DateRangeWindow {
  startDateKey: string
  endDateKey: string
}

export interface DailyAnalyticsBucket {
  dateKey: string
  totalTrackedMs: number
  productiveMs: number
  neutralMs: number
  breakMs: number
  focusMs: number
}

export interface CategoryBreakdownItem {
  categoryId: string
  name: string
  color: string
  classification: CategoryClassification
  isArchived: boolean
  isMissing: boolean
  durationMs: number
  percentage: number
}

export interface RangeAnalyticsSummary {
  startDateKey: string
  endDateKey: string
  dayCount: number
  totalTrackedMs: number
  productiveMs: number
  neutralMs: number
  breakMs: number
  averageDailyTrackedMs: number
  totalFocusMs: number
  completedFocusMs: number
  stoppedFocusMs: number
  completedFocusCount: number
  stoppedFocusCount: number
  excludedBelowThresholdCount: number
  dailyTrend: DailyAnalyticsBucket[]
  categoryBreakdown: CategoryBreakdownItem[]
  activitiesInRange: Activity[]
  focusSessionsInRange: FocusSession[]
}

export interface GoalMetricProgress {
  targetMs: number
  actualMs: number
  remainingMs: number
  percentage: number
  isMet: boolean
}

export interface DailyGoalProgressSummary {
  isDateOverride: boolean
  dateKey: string | null
  productivity: GoalMetricProgress
  focus: GoalMetricProgress
}

function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } {
  if (!isValidDateKey(dateKey)) {
    throw new MomentumDataError('VALIDATION_ERROR', `Invalid dateKey "${dateKey}".`)
  }
  const parts = dateKey.split('-')
  return {
    year: Number(parts[0]),
    month: Number(parts[1]) - 1,
    day: Number(parts[2]),
  }
}

function formatDateParts(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Shifts a YYYY-MM-DD local calendar date by deltaDays. */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKeyParts(dateKey)
  const shifted = new Date(year, month, day + deltaDays, 12, 0, 0, 0)
  return formatDateParts(shifted)
}

/** Enumerates inclusive YYYY-MM-DD keys from startDateKey through endDateKey. */
export function enumerateDateKeys(startDateKey: string, endDateKey: string): string[] {
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
    throw new MomentumDataError('VALIDATION_ERROR', 'Invalid date range bounds.')
  }
  if (startDateKey > endDateKey) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Start date cannot be later than end date.',
    )
  }

  const keys: string[] = []
  let cursor = startDateKey
  while (cursor <= endDateKey) {
    keys.push(cursor)
    cursor = shiftDateKey(cursor, 1)
  }
  return keys
}

/** Computes start and end YYYY-MM-DD bounds for a built-in analytics preset. */
export function getDateRangeForPreset(
  preset: Exclude<AnalyticsDatePreset, 'custom'>,
  todayDateKey: string,
  weekStartsOn: WeekStartDay,
): DateRangeWindow {
  if (!isValidDateKey(todayDateKey)) {
    throw new MomentumDataError('VALIDATION_ERROR', `Invalid dateKey "${todayDateKey}".`)
  }

  if (preset === 'today') {
    return { startDateKey: todayDateKey, endDateKey: todayDateKey }
  }

  if (preset === 'last7') {
    return { startDateKey: shiftDateKey(todayDateKey, -6), endDateKey: todayDateKey }
  }

  if (preset === 'last30') {
    return { startDateKey: shiftDateKey(todayDateKey, -29), endDateKey: todayDateKey }
  }

  const { year, month, day } = parseDateKeyParts(todayDateKey)
  const currentDayOfWeek = new Date(year, month, day, 12, 0, 0, 0).getDay()
  const offsetFromWeekStart = (currentDayOfWeek - weekStartsOn + 7) % 7
  const startDateKey = shiftDateKey(todayDateKey, -offsetFromWeekStart)
  const endDateKey = shiftDateKey(startDateKey, 6)
  return { startDateKey, endDateKey }
}

interface ResolvedCategory {
  id: string
  name: string
  color: string
  classification: CategoryClassification
  isArchived: boolean
  isMissing: boolean
}

function resolveCategory(
  categoryId: string,
  categoryMap: ReadonlyMap<string, Category>,
): ResolvedCategory {
  const found = categoryMap.get(categoryId)
  if (!found) {
    return {
      id: categoryId,
      name: 'Unknown Category',
      color: '#64748b',
      classification: 'neutral',
      isArchived: false,
      isMissing: true,
    }
  }
  return {
    id: found.id,
    name: found.name,
    color: found.color,
    classification: found.classification,
    isArchived: found.isArchived,
    isMissing: false,
  }
}

function overlapsRange(
  startedAt: number,
  endedAt: number | null,
  status: 'running' | 'paused' | 'completed' | 'aborted',
  rangeStartMs: number,
  rangeEndMs: number,
  nowMs: number,
): boolean {
  const isFinished = status === 'completed' || status === 'aborted'
  const effectiveEnd = isFinished && endedAt !== null ? endedAt : nowMs
  if (effectiveEnd === startedAt) {
    return startedAt >= rangeStartMs && startedAt < rangeEndMs
  }
  return startedAt < rangeEndMs && effectiveEnd > rangeStartMs
}

export interface AggregateAnalyticsInput {
  startDateKey: string
  endDateKey: string
  activities: readonly Activity[]
  focusSessions: readonly FocusSession[]
  categories: readonly Category[]
  minSessionThresholdMs: number
  nowMs: number
}

/**
 * Pure deterministic analytics aggregation across activities and focus sessions.
 * Splits midnight-crossing records per local day, excludes pauses, enforces minimum
 * session threshold, and avoids double-counting across record types.
 */
export function aggregateRangeAnalytics(input: AggregateAnalyticsInput): RangeAnalyticsSummary {
  const dateKeys = enumerateDateKeys(input.startDateKey, input.endDateKey)
  const { startMs: rangeStartMs } = getLocalDayWindow(input.startDateKey)
  const { endMs: rangeEndMs } = getLocalDayWindow(input.endDateKey)

  const categoryMap = new Map<string, Category>()
  for (const cat of input.categories) {
    categoryMap.set(cat.id, cat)
  }

  const thresholdMs = Math.max(0, input.minSessionThresholdMs)
  let excludedBelowThresholdCount = 0

  const qualifyingActivities: Activity[] = []
  for (const activity of input.activities) {
    if (activity.status !== 'completed') {
      continue
    }
    if (!overlapsRange(activity.startedAt, activity.endedAt, activity.status, rangeStartMs, rangeEndMs, input.nowMs)) {
      continue
    }
    const totalActiveMs = calculateActiveDurationMs(activity, input.nowMs)
    if (totalActiveMs < thresholdMs || totalActiveMs <= 0) {
      excludedBelowThresholdCount += 1
      continue
    }
    qualifyingActivities.push(activity)
  }

  const qualifyingFocusSessions: FocusSession[] = []
  let completedFocusCount = 0
  let stoppedFocusCount = 0

  for (const session of input.focusSessions) {
    if (session.status !== 'completed' && session.status !== 'aborted') {
      continue
    }
    if (!overlapsRange(session.startedAt, session.endedAt, session.status, rangeStartMs, rangeEndMs, input.nowMs)) {
      continue
    }
    const totalActiveMs = calculateActiveDurationMs(session, input.nowMs)
    if (totalActiveMs < thresholdMs || totalActiveMs <= 0) {
      excludedBelowThresholdCount += 1
      continue
    }
    qualifyingFocusSessions.push(session)
    if (session.status === 'completed') {
      completedFocusCount += 1
    } else {
      stoppedFocusCount += 1
    }
  }

  const categoryTotals = new Map<string, { meta: ResolvedCategory; durationMs: number }>()
  const dailyTrend: DailyAnalyticsBucket[] = []

  let totalTrackedMs = 0
  let productiveMs = 0
  let neutralMs = 0
  let breakMs = 0
  let completedFocusMs = 0
  let stoppedFocusMs = 0

  const addCategorySlice = (categoryId: string, sliceMs: number, bucket: DailyAnalyticsBucket) => {
    const meta = resolveCategory(categoryId, categoryMap)
    bucket.totalTrackedMs += sliceMs
    if (meta.classification === 'productive') {
      bucket.productiveMs += sliceMs
    } else if (meta.classification === 'break') {
      bucket.breakMs += sliceMs
    } else {
      bucket.neutralMs += sliceMs
    }

    const existing = categoryTotals.get(categoryId)
    if (existing) {
      existing.durationMs += sliceMs
    } else {
      categoryTotals.set(categoryId, { meta, durationMs: sliceMs })
    }
  }

  for (const dateKey of dateKeys) {
    const bucket: DailyAnalyticsBucket = {
      dateKey,
      totalTrackedMs: 0,
      productiveMs: 0,
      neutralMs: 0,
      breakMs: 0,
      focusMs: 0,
    }

    for (const activity of qualifyingActivities) {
      if (!doesActivityOverlapDate(activity, dateKey, input.nowMs)) {
        continue
      }
      const sliceMs = calculateActiveDurationForDate(activity, dateKey, input.nowMs)
      if (sliceMs > 0) {
        addCategorySlice(activity.categoryId, sliceMs, bucket)
      }
    }

    for (const session of qualifyingFocusSessions) {
      if (!doesActivityOverlapDate(session, dateKey, input.nowMs)) {
        continue
      }
      const sliceMs = calculateActiveDurationForDate(session, dateKey, input.nowMs)
      if (sliceMs > 0) {
        bucket.focusMs += sliceMs
        if (session.status === 'completed') {
          completedFocusMs += sliceMs
        } else {
          stoppedFocusMs += sliceMs
        }
        addCategorySlice(session.categoryId, sliceMs, bucket)
      }
    }

    totalTrackedMs += bucket.totalTrackedMs
    productiveMs += bucket.productiveMs
    neutralMs += bucket.neutralMs
    breakMs += bucket.breakMs
    dailyTrend.push(bucket)
  }

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryTotals.values())
    .map(({ meta, durationMs }) => ({
      categoryId: meta.id,
      name: meta.name,
      color: meta.color,
      classification: meta.classification,
      isArchived: meta.isArchived,
      isMissing: meta.isMissing,
      durationMs,
      percentage: totalTrackedMs > 0 ? Math.round((durationMs / totalTrackedMs) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.durationMs - a.durationMs || a.name.localeCompare(b.name))

  const activitiesInRange = [...qualifyingActivities].sort((a, b) => b.startedAt - a.startedAt)
  const focusSessionsInRange = [...qualifyingFocusSessions].sort((a, b) => b.startedAt - a.startedAt)

  const dayCount = dateKeys.length
  return {
    startDateKey: input.startDateKey,
    endDateKey: input.endDateKey,
    dayCount,
    totalTrackedMs,
    productiveMs,
    neutralMs,
    breakMs,
    averageDailyTrackedMs: dayCount > 0 ? Math.round(totalTrackedMs / dayCount) : 0,
    totalFocusMs: completedFocusMs + stoppedFocusMs,
    completedFocusMs,
    stoppedFocusMs,
    completedFocusCount,
    stoppedFocusCount,
    excludedBelowThresholdCount,
    dailyTrend,
    categoryBreakdown,
    activitiesInRange,
    focusSessionsInRange,
  }
}

function buildGoalMetric(targetMs: number, actualMs: number): GoalMetricProgress {
  const safeTarget = Math.max(0, targetMs)
  const safeActual = Math.max(0, actualMs)
  const remainingMs = Math.max(0, safeTarget - safeActual)
  const percentage =
    safeTarget > 0 ? Math.min(100, Math.round((safeActual / safeTarget) * 100)) : 0
  return {
    targetMs: safeTarget,
    actualMs: safeActual,
    remainingMs,
    percentage,
    isMet: safeTarget > 0 && safeActual >= safeTarget,
  }
}

/** Computes daily productivity and focus goal progress against a DailyGoal snapshot or template. */
export function computeDailyGoalProgress(
  goal: DailyGoal | null,
  productiveMs: number,
  focusMs: number,
): DailyGoalProgressSummary | null {
  if (!goal) {
    return null
  }
  return {
    isDateOverride: !goal.isTemplate,
    dateKey: goal.dateKey,
    productivity: buildGoalMetric(goal.productiveTargetMs, productiveMs),
    focus: buildGoalMetric(goal.focusTargetMs, focusMs),
  }
}
