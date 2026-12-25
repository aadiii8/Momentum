import { describe, expect, it } from 'vitest'
import {
  aggregateRangeAnalytics,
  computeDailyGoalProgress,
  enumerateDateKeys,
  getDateRangeForPreset,
  shiftDateKey,
} from '@/domain/analytics'
import type { Activity, Category, DailyGoal, FocusSession } from '@/domain/models'

const BASE_CATEGORIES: Category[] = [
  {
    id: 'cat-code',
    name: 'Coding',
    nameNormalized: 'coding',
    color: '#10b981',
    classification: 'productive',
    isDefault: true,
    isArchived: false,
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: 'cat-personal',
    name: 'Personal',
    nameNormalized: 'personal',
    color: '#64748b',
    classification: 'neutral',
    isDefault: true,
    isArchived: false,
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: 'cat-break',
    name: 'Entertainment',
    nameNormalized: 'entertainment',
    color: '#f59e0b',
    classification: 'break',
    isDefault: true,
    isArchived: false,
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: 'cat-archived',
    name: 'Old Client',
    nameNormalized: 'old client',
    color: '#8b5cf6',
    classification: 'productive',
    isDefault: false,
    isArchived: true,
    createdAt: 1000,
    updatedAt: 1000,
  },
]

function makeActivity(partial: Partial<Activity> & Pick<Activity, 'id' | 'startedAt' | 'endedAt'>): Activity {
  return {
    title: 'Task',
    notes: null,
    categoryId: 'cat-code',
    pauseIntervals: [],
    durationMs: (partial.endedAt ?? partial.startedAt) - partial.startedAt,
    dateKey: '2026-12-18',
    timezone: 'UTC',
    status: 'completed',
    entryType: 'timer',
    createdAt: partial.startedAt,
    updatedAt: partial.startedAt,
    ...partial,
  }
}

function makeFocus(
  partial: Partial<FocusSession> & Pick<FocusSession, 'id' | 'startedAt' | 'endedAt'>,
): FocusSession {
  return {
    label: 'Focus Block',
    categoryId: 'cat-code',
    mode: 'countdown',
    targetDurationMs: 25 * 60_000,
    pauseIntervals: [],
    activeDurationMs: (partial.endedAt ?? partial.startedAt) - partial.startedAt,
    dateKey: '2026-12-18',
    timezone: 'UTC',
    status: 'completed',
    notes: null,
    createdAt: partial.startedAt,
    updatedAt: partial.startedAt,
    ...partial,
  }
}

describe('analytics domain calculations', () => {
  it('computes week presets respecting Monday vs Sunday weekStartsOn and enumerates ranges', () => {
    // 2026-12-18 is a Friday
    expect(getDateRangeForPreset('today', '2026-12-18', 1)).toEqual({
      startDateKey: '2026-12-18',
      endDateKey: '2026-12-18',
    })
    expect(getDateRangeForPreset('thisWeek', '2026-12-18', 1)).toEqual({
      startDateKey: '2026-12-14', // Monday
      endDateKey: '2026-12-20', // Sunday
    })
    expect(getDateRangeForPreset('thisWeek', '2026-12-18', 0)).toEqual({
      startDateKey: '2026-12-13', // Sunday
      endDateKey: '2026-12-19', // Saturday
    })
    expect(getDateRangeForPreset('last7', '2026-12-18', 1)).toEqual({
      startDateKey: '2026-12-12',
      endDateKey: '2026-12-18',
    })
    expect(getDateRangeForPreset('last30', '2026-12-18', 1)).toEqual({
      startDateKey: '2026-11-19',
      endDateKey: '2026-12-18',
    })
    expect(enumerateDateKeys('2026-12-16', '2026-12-18')).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ])
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('aggregates daily and weekly data without double-counting, excluding pauses and splitting midnight', () => {
    const day1Start = new Date(2026, 11, 17, 23, 40, 0, 0).getTime()
    const pauseStart = new Date(2026, 11, 17, 23, 50, 0, 0).getTime()
    const pauseEnd = new Date(2026, 11, 17, 23, 55, 0, 0).getTime()
    const day2End = new Date(2026, 11, 18, 0, 20, 0, 0).getTime()
    // Midnight-crossing activity: 15m active on Dec 17 (23:40-23:50 + 23:55-00:00), 20m active on Dec 18 (00:00-00:20)
    const overnightActivity = makeActivity({
      id: 'act-overnight',
      categoryId: 'cat-code',
      startedAt: day1Start,
      endedAt: day2End,
      pauseIntervals: [{ pausedAt: pauseStart, resumedAt: pauseEnd }],
      durationMs: 35 * 60_000,
      dateKey: '2026-12-17',
    })

    const breakActivity = makeActivity({
      id: 'act-break',
      categoryId: 'cat-break',
      startedAt: new Date(2026, 11, 18, 12, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 12, 15, 0, 0).getTime(),
      dateKey: '2026-12-18',
    })

    const completedFocus = makeFocus({
      id: 'fs-completed',
      categoryId: 'cat-code',
      startedAt: new Date(2026, 11, 18, 14, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 14, 25, 0, 0).getTime(),
      activeDurationMs: 25 * 60_000,
      status: 'completed',
      dateKey: '2026-12-18',
    })

    const stoppedFocus = makeFocus({
      id: 'fs-stopped',
      categoryId: 'cat-personal',
      startedAt: new Date(2026, 11, 18, 16, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 16, 10, 0, 0).getTime(),
      activeDurationMs: 10 * 60_000,
      status: 'aborted',
      dateKey: '2026-12-18',
    })

    // Running session should NOT be counted in completed/stopped analytics totals
    const runningActivity = makeActivity({
      id: 'act-running',
      startedAt: new Date(2026, 11, 18, 17, 0, 0, 0).getTime(),
      endedAt: null,
      status: 'running',
      durationMs: 0,
      dateKey: '2026-12-18',
    })

    const nowMs = new Date(2026, 11, 18, 18, 0, 0, 0).getTime()

    // Dec 18 daily aggregation
    const dec18 = aggregateRangeAnalytics({
      startDateKey: '2026-12-18',
      endDateKey: '2026-12-18',
      activities: [overnightActivity, breakActivity, runningActivity],
      focusSessions: [completedFocus, stoppedFocus],
      categories: BASE_CATEGORIES,
      minSessionThresholdMs: 10_000,
      nowMs,
    })

    // Dec 18: 20m overnight coding + 25m focus coding + 15m break + 10m neutral stopped focus = 70m
    expect(dec18.totalTrackedMs).toBe(70 * 60_000)
    expect(dec18.productiveMs).toBe(45 * 60_000)
    expect(dec18.breakMs).toBe(15 * 60_000)
    expect(dec18.neutralMs).toBe(10 * 60_000)
    expect(dec18.completedFocusCount).toBe(1)
    expect(dec18.stoppedFocusCount).toBe(1)
    expect(dec18.completedFocusMs).toBe(25 * 60_000)
    expect(dec18.stoppedFocusMs).toBe(10 * 60_000)
    expect(dec18.totalFocusMs).toBe(35 * 60_000)

    // Multi-day custom range Dec 17..18 includes Dec 17 15m + Dec 18 70m = 85m, avg = 42.5m
    const twoDay = aggregateRangeAnalytics({
      startDateKey: '2026-12-17',
      endDateKey: '2026-12-18',
      activities: [overnightActivity, breakActivity],
      focusSessions: [completedFocus, stoppedFocus],
      categories: BASE_CATEGORIES,
      minSessionThresholdMs: 10_000,
      nowMs,
    })

    expect(twoDay.dayCount).toBe(2)
    expect(twoDay.totalTrackedMs).toBe(85 * 60_000)
    expect(twoDay.averageDailyTrackedMs).toBe(42.5 * 60_000)
    expect(twoDay.dailyTrend.map((d) => d.totalTrackedMs)).toEqual([15 * 60_000, 70 * 60_000])
  })

  it('enforces minimum session threshold and handles archived, missing, and empty datasets', () => {
    const start = new Date(2026, 11, 18, 10, 0, 0, 0).getTime()
    const shortActivity = makeActivity({
      id: 'act-short',
      categoryId: 'cat-code',
      startedAt: start,
      endedAt: start + 5_000, // 5s < 10s threshold
      dateKey: '2026-12-18',
    })
    const archivedCatActivity = makeActivity({
      id: 'act-archived',
      categoryId: 'cat-archived',
      startedAt: start + 60_000,
      endedAt: start + 120_000, // 60s
      dateKey: '2026-12-18',
    })
    const missingCatFocus = makeFocus({
      id: 'fs-missing-cat',
      categoryId: 'deleted-cat-id',
      startedAt: start + 200_000,
      endedAt: start + 260_000, // 60s
      activeDurationMs: 60_000,
      dateKey: '2026-12-18',
    })

    const summary = aggregateRangeAnalytics({
      startDateKey: '2026-12-18',
      endDateKey: '2026-12-18',
      activities: [shortActivity, archivedCatActivity],
      focusSessions: [missingCatFocus],
      categories: BASE_CATEGORIES,
      minSessionThresholdMs: 10_000,
      nowMs: start + 300_000,
    })

    expect(summary.excludedBelowThresholdCount).toBe(1)
    expect(summary.totalTrackedMs).toBe(120_000)
    expect(summary.productiveMs).toBe(60_000)
    expect(summary.neutralMs).toBe(60_000)

    const archivedItem = summary.categoryBreakdown.find((c) => c.categoryId === 'cat-archived')
    expect(archivedItem).toMatchObject({ name: 'Old Client', isArchived: true, isMissing: false })

    const missingItem = summary.categoryBreakdown.find((c) => c.categoryId === 'deleted-cat-id')
    expect(missingItem).toMatchObject({
      name: 'Unknown Category',
      classification: 'neutral',
      isMissing: true,
    })

    // Empty dataset
    const empty = aggregateRangeAnalytics({
      startDateKey: '2026-12-12',
      endDateKey: '2026-12-18',
      activities: [],
      focusSessions: [],
      categories: BASE_CATEGORIES,
      minSessionThresholdMs: 10_000,
      nowMs: start,
    })

    expect(empty.totalTrackedMs).toBe(0)
    expect(empty.averageDailyTrackedMs).toBe(0)
    expect(empty.categoryBreakdown).toEqual([])
    expect(empty.dailyTrend).toHaveLength(7)
  })

  it('computes daily goal progress for template and date overrides', () => {
    const templateGoal: DailyGoal = {
      id: 'default',
      dateKey: null,
      productiveTargetMs: 120 * 60_000,
      focusTargetMs: 60 * 60_000,
      isTemplate: true,
      updatedAt: 1000,
    }

    const partial = computeDailyGoalProgress(templateGoal, 60 * 60_000, 75 * 60_000)
    expect(partial).toMatchObject({
      isDateOverride: false,
      productivity: {
        targetMs: 120 * 60_000,
        actualMs: 60 * 60_000,
        remainingMs: 60 * 60_000,
        percentage: 50,
        isMet: false,
      },
      focus: {
        targetMs: 60 * 60_000,
        actualMs: 75 * 60_000,
        remainingMs: 0,
        percentage: 100,
        isMet: true,
      },
    })

    const dateOverride: DailyGoal = {
      id: '2026-12-18',
      dateKey: '2026-12-18',
      productiveTargetMs: 90 * 60_000,
      focusTargetMs: 30 * 60_000,
      isTemplate: false,
      updatedAt: 2000,
    }
    const overrideProgress = computeDailyGoalProgress(dateOverride, 30 * 60_000, 0)
    expect(overrideProgress?.isDateOverride).toBe(true)
    expect(overrideProgress?.productivity.percentage).toBe(33)
    expect(overrideProgress?.focus.percentage).toBe(0)
    expect(computeDailyGoalProgress(null, 0, 0)).toBeNull()
  })
})
