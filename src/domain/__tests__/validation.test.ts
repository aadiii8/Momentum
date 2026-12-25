import { describe, expect, it } from 'vitest'
import { MomentumDataError } from '@/domain/errors'
import type { Activity, FocusSession } from '@/domain/models'
import {
  formatLocalDateKey,
  isValidDateKey,
  normalizeCategoryName,
  validateActivityRecord,
  validateFocusSessionRecord,
} from '@/domain/validation'

describe('domain validation utilities', () => {
  it('normalizes category names and validates calendar date keys', () => {
    expect(normalizeCategoryName('  Deep Work  ')).toBe('deep work')
    expect(isValidDateKey('2026-12-18')).toBe(true)
    expect(isValidDateKey('2026-02-30')).toBe(false)
    expect(isValidDateKey('18-12-2026')).toBe(false)

    const sampleMs = new Date(2026, 11, 18, 14, 30, 0).getTime()
    expect(formatLocalDateKey(sampleMs)).toBe('2026-12-18')
  })

  it('rejects completed activities where endedAt precedes startedAt or pauses are unclosed', () => {
    const baseActivity: Activity = {
      id: 'act-1',
      title: 'Architecture Review',
      notes: null,
      categoryId: 'default-work',
      startedAt: 2_000,
      endedAt: 1_000,
      pauseIntervals: [],
      durationMs: 0,
      dateKey: '2026-12-18',
      timezone: 'UTC',
      status: 'completed',
      entryType: 'manual',
      createdAt: 2_000,
      updatedAt: 2_000,
    }

    expect(() => validateActivityRecord(baseActivity)).toThrow(MomentumDataError)

    const unclosedPause: Activity = {
      ...baseActivity,
      endedAt: 5_000,
      pauseIntervals: [{ pausedAt: 3_000, resumedAt: null }],
    }
    expect(() => validateActivityRecord(unclosedPause)).toThrow(MomentumDataError)
  })

  it('rejects countdown focus sessions without a positive targetDurationMs', () => {
    const invalidSession: FocusSession = {
      id: 'fs-1',
      label: 'Deep Coding',
      categoryId: 'default-coding',
      mode: 'countdown',
      targetDurationMs: 0,
      startedAt: 1_000,
      endedAt: null,
      pauseIntervals: [],
      activeDurationMs: 0,
      dateKey: '2026-12-18',
      timezone: 'UTC',
      status: 'running',
      notes: null,
      createdAt: 1_000,
      updatedAt: 1_000,
    }

    expect(() => validateFocusSessionRecord(invalidSession)).toThrow(MomentumDataError)
  })
})
