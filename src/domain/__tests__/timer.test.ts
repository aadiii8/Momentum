import { describe, expect, it } from 'vitest'
import { MomentumDataError } from '@/domain/errors'
import type { Activity, FocusSession } from '@/domain/models'
import {
  assertValidTimerTransition,
  buildFocusCompleteTransition,
  buildFocusStopTransition,
  buildPauseTransition,
  buildResumeTransition,
  buildStopTransition,
  calculateActiveDurationForDate,
  calculateActiveDurationMs,
  calculateRemainingDurationMs,
  doesActivityOverlapDate,
  formatClockTime,
  formatCountdown,
  formatDurationHms,
  validateFocusDurationMinutes,
  validateManualActivityInput,
} from '@/domain/timer'

function makeRunningActivity(startedAt: number): Activity {
  return {
    id: 'act-1',
    title: 'Implement timer',
    notes: null,
    categoryId: 'default-coding',
    startedAt,
    endedAt: null,
    pauseIntervals: [],
    durationMs: 0,
    dateKey: '2026-12-18',
    timezone: 'UTC',
    status: 'running',
    entryType: 'timer',
    createdAt: startedAt,
    updatedAt: startedAt,
  }
}

describe('pure timer engine & state machine', () => {
  it('validates allowed and disallowed state machine transitions', () => {
    expect(() => assertValidTimerTransition('idle', 'start')).not.toThrow()
    expect(() => assertValidTimerTransition('running', 'pause')).not.toThrow()
    expect(() => assertValidTimerTransition('running', 'stop')).not.toThrow()
    expect(() => assertValidTimerTransition('paused', 'resume')).not.toThrow()
    expect(() => assertValidTimerTransition('paused', 'stop')).not.toThrow()

    expect(() => assertValidTimerTransition('idle', 'pause')).toThrow(MomentumDataError)
    expect(() => assertValidTimerTransition('idle', 'stop')).toThrow(MomentumDataError)
    expect(() => assertValidTimerTransition('running', 'resume')).toThrow(MomentumDataError)
    expect(() => assertValidTimerTransition('paused', 'pause')).toThrow(MomentumDataError)
    expect(() => assertValidTimerTransition('completed', 'stop')).toThrow(MomentumDataError)
    expect(() => assertValidTimerTransition('completed', 'resume')).toThrow(MomentumDataError)
  })

  it('calculates active duration accurately across multiple pause/resume cycles and laptop sleep', () => {
    const t0 = 1_700_000_000_000
    let activity = makeRunningActivity(t0)

    // Run 10m (0..10m), pause 5m (10..15m)
    const p1 = buildPauseTransition(activity, t0 + 10 * 60_000)
    activity = { ...activity, ...p1 }
    // While paused, advancing wall clock by 8h (laptop sleep) must NOT add active time
    expect(calculateActiveDurationMs(activity, t0 + 8 * 3_600_000)).toBe(10 * 60_000)

    // Resume at +15m
    const r1 = buildResumeTransition(activity, t0 + 15 * 60_000)
    activity = { ...activity, ...r1 }

    // Run 20m (+15..+35m), pause 10m (+35..+45m), resume at +45m
    activity = { ...activity, ...buildPauseTransition(activity, t0 + 35 * 60_000) }
    activity = { ...activity, ...buildResumeTransition(activity, t0 + 45 * 60_000) }

    // Simulate 2h suspension while running (+45m -> +165m), then stop
    const stopped = buildStopTransition(activity, t0 + 165 * 60_000)
    // Active = 10m + 20m + 120m = 150m
    expect(stopped.durationMs).toBe(150 * 60_000)
    expect(formatDurationHms(stopped.durationMs)).toBe('02:30:00')
  })

  it('closes an open pause cleanly when stopped directly from paused state', () => {
    const t0 = 1_700_000_000_000
    const running = makeRunningActivity(t0)
    const paused = { ...running, ...buildPauseTransition(running, t0 + 120_000) }

    // Stop 30 minutes later while still paused
    const stopped = buildStopTransition(paused, t0 + 30 * 60_000)
    expect(stopped.status).toBe('completed')
    expect(stopped.durationMs).toBe(120_000)
    expect(stopped.pauseIntervals[0]?.resumedAt).toBe(t0 + 30 * 60_000)
  })

  it('splits midnight-crossing activities and pause intervals accurately across local dates', () => {
    // 2026-12-18 23:45:00 local -> 2026-12-19 00:20:00 local
    const startMs = new Date(2026, 11, 18, 23, 45, 0, 0).getTime()
    const pauseStartMs = new Date(2026, 11, 18, 23, 55, 0, 0).getTime()
    const pauseEndMs = new Date(2026, 11, 19, 0, 5, 0, 0).getTime()
    const endMs = new Date(2026, 11, 19, 0, 20, 0, 0).getTime()

    const overnight: Activity = {
      ...makeRunningActivity(startMs),
      endedAt: endMs,
      pauseIntervals: [{ pausedAt: pauseStartMs, resumedAt: pauseEndMs }],
      durationMs: 25 * 60_000,
      status: 'completed',
    }

    expect(doesActivityOverlapDate(overnight, '2026-12-18', endMs)).toBe(true)
    expect(doesActivityOverlapDate(overnight, '2026-12-19', endMs)).toBe(true)
    expect(doesActivityOverlapDate(overnight, '2026-12-20', endMs)).toBe(false)

    // Day 1: 23:45 -> 23:55 active (10m), 23:55 -> 00:00 paused
    expect(calculateActiveDurationForDate(overnight, '2026-12-18', endMs)).toBe(10 * 60_000)
    // Day 2: 00:00 -> 00:05 paused, 00:05 -> 00:20 active (15m)
    expect(calculateActiveDurationForDate(overnight, '2026-12-19', endMs)).toBe(15 * 60_000)
  })

  it('formats durations and validates manual activity timestamps', () => {
    expect(formatDurationHms(0)).toBe('00:00:00')
    expect(formatDurationHms(3_661_000)).toBe('01:01:01')

    const sample = new Date(2026, 11, 18, 14, 5, 0).getTime()
    expect(formatClockTime(sample, '24h')).toBe('14:05')
    expect(formatClockTime(sample, '12h')).toBe('2:05 PM')
    expect(formatClockTime(new Date(2026, 1, 1, 0, 5).getTime(), '12h')).toBe('12:05 AM')
    expect(formatClockTime(new Date(2026, 1, 1, 12, 5).getTime(), '12h')).toBe('12:05 PM')

    const invalidOrder = validateManualActivityInput({
      title: 'Test',
      categoryId: 'default-work',
      startDateKey: '2026-12-18',
      startTime: '14:00',
      endDateKey: '2026-12-18',
      endTime: '13:00',
      notes: '',
    })
    expect(invalidOrder).toEqual({
      error: 'End date and time must be after start date and time.',
    })

    const validOvernight = validateManualActivityInput({
      title: 'Late deploy',
      categoryId: 'default-coding',
      startDateKey: '2026-12-18',
      startTime: '23:30',
      endDateKey: '2026-12-19',
      endTime: '00:15',
      notes: '  Finished release ',
    })
    expect('error' in validOvernight).toBe(false)
    if (!('error' in validOvernight)) {
      expect(validOvernight.endedAt - validOvernight.startedAt).toBe(45 * 60_000)
      expect(validOvernight.dateKey).toBe('2026-12-18')
      expect(validOvernight.notes).toBe('Finished release')
    }
  })

  it('computes countdown remaining time, clamps completion at target, and rejects premature completion', () => {
    const t0 = 1_700_000_000_000
    const session: FocusSession = {
      id: 'fs-1',
      label: 'Deep Work',
      categoryId: 'default-coding',
      mode: 'countdown',
      targetDurationMs: 25 * 60_000,
      startedAt: t0,
      endedAt: null,
      pauseIntervals: [{ pausedAt: t0 + 10 * 60_000, resumedAt: t0 + 15 * 60_000 }],
      activeDurationMs: 0,
      dateKey: '2026-12-18',
      timezone: 'UTC',
      status: 'running',
      notes: null,
      createdAt: t0,
      updatedAt: t0,
    }

    // At +20m wall clock (5m paused), 15m elapsed -> 10m remaining
    expect(calculateRemainingDurationMs(session, t0 + 20 * 60_000)).toBe(10 * 60_000)
    expect(formatCountdown(10 * 60_000)).toBe('10:00')
    expect(formatCountdown(90 * 60_000)).toBe('01:30:00')

    // Premature completion must throw
    expect(() => buildFocusCompleteTransition(session, t0 + 20 * 60_000)).toThrow(
      MomentumDataError,
    )

    // After laptop sleep past target (+45m wall clock, 5m paused => 40m elapsed > 25m target)
    const completed = buildFocusCompleteTransition(session, t0 + 45 * 60_000)
    expect(completed.status).toBe('completed')
    expect(completed.activeDurationMs).toBe(25 * 60_000)
    // Exact completion instant = t0 + 25m + 5m pause = t0 + 30m
    expect(completed.endedAt).toBe(t0 + 30 * 60_000)

    // Stopping early records exact active duration and aborted status
    const stoppedEarly = buildFocusStopTransition(session, t0 + 20 * 60_000)
    expect(stoppedEarly.status).toBe('aborted')
    expect(stoppedEarly.activeDurationMs).toBe(15 * 60_000)

    // Duration validation bounds
    expect(validateFocusDurationMinutes('0')).toHaveProperty('error')
    expect(validateFocusDurationMinutes('241')).toHaveProperty('error')
    expect(validateFocusDurationMinutes('25.5')).toHaveProperty('error')
    expect(validateFocusDurationMinutes('25')).toEqual({ targetDurationMs: 25 * 60_000 })
  })
})
