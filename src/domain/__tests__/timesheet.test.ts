import { describe, expect, it } from 'vitest'
import type { Activity, FocusSession } from '@/domain/models'
import {
  buildDayTimelineBlocks,
  buildTimesheetData,
  buildWeekColumns,
  formatCompactDuration,
  getWeekStartDateKey,
} from '@/domain/timesheet'

describe('timesheet domain helpers', () => {
  it('computes week start for Monday and Sunday settings', () => {
    // 2026-12-19 is a Saturday
    expect(getWeekStartDateKey('2026-12-19', 1)).toBe('2026-12-14')
    expect(getWeekStartDateKey('2026-12-19', 0)).toBe('2026-12-13')
  })

  it('formats compact durations for timesheet cells', () => {
    expect(formatCompactDuration(0)).toBe('—')
    expect(formatCompactDuration(25_000)).toBe('25s')
    expect(formatCompactDuration(27 * 60_000)).toBe('27m')
    expect(formatCompactDuration(2 * 3600_000)).toBe('2h')
    expect(formatCompactDuration(95 * 60_000)).toBe('1h 35m')
  })

  it('groups activities and focus sessions accurately by day across a week', () => {
    const cols = buildWeekColumns('2026-12-14', '2026-12-19')
    const thuStart = new Date(2026, 11, 17, 10, 0, 0, 0).getTime()
    const friStart = new Date(2026, 11, 18, 9, 0, 0, 0).getTime()

    const activities: Activity[] = [
      {
        id: 'a1',
        title: 'API Design',
        notes: null,
        categoryId: 'default-coding',
        startedAt: thuStart,
        endedAt: thuStart + 30 * 60_000,
        pauseIntervals: [],
        durationMs: 30 * 60_000,
        dateKey: '2026-12-17',
        timezone: 'UTC',
        status: 'completed',
        entryType: 'timer',
        createdAt: thuStart,
        updatedAt: thuStart,
      },
      {
        id: 'a2',
        title: 'API Design',
        notes: null,
        categoryId: 'default-coding',
        startedAt: friStart,
        endedAt: friStart + 45 * 60_000,
        pauseIntervals: [],
        durationMs: 45 * 60_000,
        dateKey: '2026-12-18',
        timezone: 'UTC',
        status: 'completed',
        entryType: 'manual',
        createdAt: friStart,
        updatedAt: friStart,
      },
    ]

    const focusSessions: FocusSession[] = [
      {
        id: 'f1',
        label: 'Deep Work',
        categoryId: 'default-coding',
        mode: 'countdown',
        targetDurationMs: 25 * 60_000,
        startedAt: thuStart + 3600_000,
        endedAt: thuStart + 3600_000 + 25 * 60_000,
        pauseIntervals: [],
        activeDurationMs: 25 * 60_000,
        dateKey: '2026-12-17',
        timezone: 'UTC',
        status: 'completed',
        notes: null,
        createdAt: thuStart,
        updatedAt: thuStart,
      },
    ]

    const data = buildTimesheetData(activities, focusSessions, cols, friStart + 3600_000)
    expect(data.rows).toHaveLength(2)
    expect(data.totalsByDay['2026-12-17']).toBe(55 * 60_000)
    expect(data.totalsByDay['2026-12-18']).toBe(45 * 60_000)
    expect(data.weekTotalMs).toBe(100 * 60_000)
  })

  it('assigns non-overlapping columns to overlapping day timeline blocks', () => {
    const base = new Date(2026, 11, 19, 10, 0, 0, 0).getTime()
    const activities: Activity[] = [
      {
        id: 'a1',
        title: 'Task A',
        notes: null,
        categoryId: 'default-coding',
        startedAt: base,
        endedAt: base + 60 * 60_000,
        pauseIntervals: [],
        durationMs: 60 * 60_000,
        dateKey: '2026-12-19',
        timezone: 'UTC',
        status: 'completed',
        entryType: 'manual',
        createdAt: base,
        updatedAt: base,
      },
    ]
    const focusSessions: FocusSession[] = [
      {
        id: 'f1',
        label: 'Focus B',
        categoryId: 'default-work',
        mode: 'countdown',
        targetDurationMs: 30 * 60_000,
        startedAt: base + 15 * 60_000,
        endedAt: base + 45 * 60_000,
        pauseIntervals: [],
        activeDurationMs: 30 * 60_000,
        dateKey: '2026-12-19',
        timezone: 'UTC',
        status: 'completed',
        notes: null,
        createdAt: base,
        updatedAt: base,
      },
    ]

    const blocks = buildDayTimelineBlocks(activities, focusSessions, '2026-12-19', base + 7200_000)
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?.totalColumns).toBe(2)
    expect(blocks[1]?.totalColumns).toBe(2)
    expect(blocks[0]?.column).not.toBe(blocks[1]?.column)
  })
})
