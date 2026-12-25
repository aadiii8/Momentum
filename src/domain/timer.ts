import { MomentumDataError } from '@/domain/errors'
import type {
  FocusSession,
  FocusSessionStatus,
  PauseInterval,
  TimeFormat,
} from '@/domain/models'
import {
  MAX_FOCUS_DURATION_MINUTES,
  MIN_FOCUS_DURATION_MINUTES,
  formatLocalDateKey,
  isValidDateKey,
} from '@/domain/validation'

export type TimerMachineState = 'idle' | 'running' | 'paused' | 'completed' | 'aborted'
export type TimerAction = 'start' | 'pause' | 'resume' | 'stop' | 'complete'

const VALID_TRANSITIONS: Record<TimerMachineState, readonly TimerAction[]> = {
  idle: ['start'],
  running: ['pause', 'stop', 'complete'],
  paused: ['resume', 'stop'],
  completed: [],
  aborted: [],
}

/** Validates whether a timer action is permitted from the current state. */
export function assertValidTimerTransition(
  currentState: TimerMachineState,
  action: TimerAction,
): void {
  if (!VALID_TRANSITIONS[currentState].includes(action)) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      `Invalid timer transition: cannot "${action}" from state "${currentState}".`,
    )
  }
}

/** Sums paused duration clipped to [windowStartMs, windowEndMs]. */
export function calculatePausedMsInWindow(
  pauseIntervals: readonly PauseInterval[],
  windowStartMs: number,
  windowEndMs: number,
): number {
  if (windowEndMs <= windowStartMs || pauseIntervals.length === 0) {
    return 0
  }

  let pausedMs = 0
  for (const interval of pauseIntervals) {
    const pauseStart = Math.max(interval.pausedAt, windowStartMs)
    const pauseEndRaw = interval.resumedAt ?? windowEndMs
    const pauseEnd = Math.min(pauseEndRaw, windowEndMs)
    if (pauseEnd > pauseStart) {
      pausedMs += pauseEnd - pauseStart
    }
  }
  return pausedMs
}

export interface TimedRecordShape {
  startedAt: number
  endedAt: number | null
  pauseIntervals: readonly PauseInterval[]
  status: 'running' | 'paused' | 'completed' | 'aborted'
}

/** Calculates wall-clock active duration in milliseconds excluding paused intervals. */
export function calculateActiveDurationMs(record: TimedRecordShape, nowMs: number): number {
  const isFinished = record.status === 'completed' || record.status === 'aborted'
  const effectiveEnd = isFinished && record.endedAt !== null ? record.endedAt : nowMs

  if (!Number.isFinite(effectiveEnd) || effectiveEnd <= record.startedAt) {
    return 0
  }

  const totalSpan = effectiveEnd - record.startedAt
  const pausedMs = calculatePausedMsInWindow(
    record.pauseIntervals,
    record.startedAt,
    effectiveEnd,
  )
  return Math.max(0, totalSpan - pausedMs)
}

/** Returns local calendar day [startMs, endMs) boundaries for a YYYY-MM-DD dateKey. */
export function getLocalDayWindow(dateKey: string): { startMs: number; endMs: number } {
  if (!isValidDateKey(dateKey)) {
    throw new MomentumDataError('VALIDATION_ERROR', `Invalid dateKey "${dateKey}".`)
  }
  const parts = dateKey.split('-')
  const year = Number(parts[0])
  const month = Number(parts[1]) - 1
  const day = Number(parts[2])

  const startMs = new Date(year, month, day, 0, 0, 0, 0).getTime()
  const endMs = new Date(year, month, day + 1, 0, 0, 0, 0).getTime()
  return { startMs, endMs }
}

/** Calculates active duration of a timed record attributed to a specific local calendar dateKey. */
export function calculateActiveDurationForDate(
  record: TimedRecordShape,
  dateKey: string,
  nowMs: number,
): number {
  return calculateActiveDurationForRange(record, dateKey, dateKey, nowMs)
}

/** Clip to inclusive local dates before subtracting intersecting pauses. */
export function calculateActiveDurationForRange(
  record: TimedRecordShape,
  first: string,
  last: string,
  nowMs: number,
): number {
  const { startMs: dayStartMs, endMs } = getLocalDayWindow(first)
  const dayEndMs = first === last ? endMs : getLocalDayWindow(last).endMs
  const isFinished = record.status === 'completed' || record.status === 'aborted'
  const effectiveEnd = isFinished && record.endedAt !== null ? record.endedAt : nowMs

  const overlapStart = Math.max(record.startedAt, dayStartMs)
  const overlapEnd = Math.min(effectiveEnd, dayEndMs)
  if (overlapEnd <= overlapStart) {
    return 0
  }

  const pausedInWindow = calculatePausedMsInWindow(
    record.pauseIntervals,
    overlapStart,
    overlapEnd,
  )
  return Math.max(0, overlapEnd - overlapStart - pausedInWindow)
}

/** Returns true if a timed record's [startedAt, endedAt/now] span overlaps the given local dateKey. */
export function doesActivityOverlapDate(
  record: Pick<TimedRecordShape, 'startedAt' | 'endedAt' | 'status'>,
  dateKey: string,
  nowMs: number,
): boolean {
  const { startMs: dayStartMs, endMs: dayEndMs } = getLocalDayWindow(dateKey)
  const isFinished = record.status === 'completed' || record.status === 'aborted'
  const effectiveEnd = isFinished && record.endedAt !== null ? record.endedAt : nowMs

  if (effectiveEnd === record.startedAt) {
    return record.startedAt >= dayStartMs && record.startedAt < dayEndMs
  }
  return record.startedAt < dayEndMs && effectiveEnd > dayStartMs
}

/** Computes next persisted fields when pausing a running timer record. */
export function buildPauseTransition(
  record: Pick<TimedRecordShape, 'startedAt' | 'pauseIntervals' | 'status'>,
  nowMs: number,
): {
  status: 'paused'
  pauseIntervals: PauseInterval[]
  durationMs: number
} {
  assertValidTimerTransition(record.status, 'pause')
  const safePausedAt = Math.max(nowMs, record.startedAt)
  const nextPauses: PauseInterval[] = [
    ...record.pauseIntervals,
    { pausedAt: safePausedAt, resumedAt: null },
  ]
  const durationMs = calculateActiveDurationMs(
    {
      startedAt: record.startedAt,
      endedAt: null,
      pauseIntervals: nextPauses,
      status: 'paused',
    },
    safePausedAt,
  )

  return {
    status: 'paused',
    pauseIntervals: nextPauses,
    durationMs,
  }
}

/** Computes next persisted fields when resuming a paused timer record. */
export function buildResumeTransition(
  record: Pick<TimedRecordShape, 'startedAt' | 'pauseIntervals' | 'status'>,
  nowMs: number,
): {
  status: 'running'
  pauseIntervals: PauseInterval[]
  durationMs: number
} {
  assertValidTimerTransition(record.status, 'resume')

  let closedOpenPause = false
  const nextPauses: PauseInterval[] = record.pauseIntervals.map((interval) => {
    if (interval.resumedAt === null && !closedOpenPause) {
      closedOpenPause = true
      return {
        pausedAt: interval.pausedAt,
        resumedAt: Math.max(nowMs, interval.pausedAt),
      }
    }
    return interval
  })

  if (!closedOpenPause) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Cannot resume paused timer without an open pause interval.',
    )
  }

  const durationMs = calculateActiveDurationMs(
    {
      startedAt: record.startedAt,
      endedAt: null,
      pauseIntervals: nextPauses,
      status: 'running',
    },
    nowMs,
  )

  return {
    status: 'running',
    pauseIntervals: nextPauses,
    durationMs,
  }
}

/** Computes final persisted fields when stopping a running or paused activity timer. */
export function buildStopTransition(
  activity: Pick<TimedRecordShape, 'startedAt' | 'pauseIntervals' | 'status'>,
  nowMs: number,
): {
  status: 'completed'
  endedAt: number
  pauseIntervals: PauseInterval[]
  durationMs: number
} {
  assertValidTimerTransition(activity.status, 'stop')
  const safeEndedAt = Math.max(nowMs, activity.startedAt)

  const nextPauses: PauseInterval[] = activity.pauseIntervals.map((interval) => {
    if (interval.resumedAt === null) {
      return {
        pausedAt: interval.pausedAt,
        resumedAt: Math.max(safeEndedAt, interval.pausedAt),
      }
    }
    return interval
  })

  const durationMs = calculateActiveDurationMs(
    {
      startedAt: activity.startedAt,
      endedAt: safeEndedAt,
      pauseIntervals: nextPauses,
      status: 'completed',
    },
    safeEndedAt,
  )

  return {
    status: 'completed',
    endedAt: safeEndedAt,
    pauseIntervals: nextPauses,
    durationMs,
  }
}

/** Calculates remaining countdown duration in ms for a focus session. */
export function calculateRemainingDurationMs(
  session: Pick<FocusSession, 'startedAt' | 'endedAt' | 'pauseIntervals' | 'status' | 'targetDurationMs'>,
  nowMs: number,
): number {
  if (session.targetDurationMs === null || session.targetDurationMs <= 0) {
    return 0
  }
  const elapsedMs = calculateActiveDurationMs(session, nowMs)
  return Math.max(0, session.targetDurationMs - elapsedMs)
}

/** Computes final persisted fields when stopping a focus session before completion. */
export function buildFocusStopTransition(
  session: Pick<TimedRecordShape, 'startedAt' | 'pauseIntervals' | 'status'>,
  nowMs: number,
): {
  status: Extract<FocusSessionStatus, 'aborted'>
  endedAt: number
  pauseIntervals: PauseInterval[]
  activeDurationMs: number
} {
  const stopped = buildStopTransition(session, nowMs)
  return {
    status: 'aborted',
    endedAt: stopped.endedAt,
    pauseIntervals: stopped.pauseIntervals,
    activeDurationMs: stopped.durationMs,
  }
}

/**
 * Computes final persisted fields when a running countdown focus session reaches zero.
 * Rejects completion before targetDurationMs has elapsed.
 */
export function buildFocusCompleteTransition(
  session: Pick<FocusSession, 'startedAt' | 'endedAt' | 'pauseIntervals' | 'status' | 'targetDurationMs'>,
  nowMs: number,
): {
  status: Extract<FocusSessionStatus, 'completed'>
  endedAt: number
  activeDurationMs: number
} {
  assertValidTimerTransition(session.status, 'complete')
  if (session.targetDurationMs === null || session.targetDurationMs <= 0) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Countdown completion requires a positive targetDurationMs.',
    )
  }

  const elapsedMs = calculateActiveDurationMs(session, nowMs)
  if (elapsedMs < session.targetDurationMs) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Focus session cannot be completed before its target duration has elapsed.',
    )
  }

  const completedPauseMs = calculatePausedMsInWindow(
    session.pauseIntervals,
    session.startedAt,
    nowMs,
  )
  const exactCompletionAt = session.startedAt + session.targetDurationMs + completedPauseMs
  const endedAt = Math.max(session.startedAt, Math.min(nowMs, exactCompletionAt))

  return {
    status: 'completed',
    endedAt,
    activeDurationMs: session.targetDurationMs,
  }
}

/** Formats countdown duration as MM:SS under 1 hour and HH:MM:SS at or above 1 hour. */
export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '00:00'
  }
  const totalSeconds = Math.ceil(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Validates user-entered focus duration in minutes against configured bounds. */
export function validateFocusDurationMinutes(
  minutesRaw: string,
): { error: string } | { targetDurationMs: number } {
  const minutes = Number(minutesRaw)
  if (
    minutesRaw.trim() === '' ||
    !Number.isFinite(minutes) ||
    !Number.isInteger(minutes) ||
    minutes < MIN_FOCUS_DURATION_MINUTES ||
    minutes > MAX_FOCUS_DURATION_MINUTES
  ) {
    return {
      error: `Focus duration must be a whole number between ${MIN_FOCUS_DURATION_MINUTES} and ${MAX_FOCUS_DURATION_MINUTES} minutes.`,
    }
  }
  return { targetDurationMs: minutes * 60_000 }
}

/** Formats milliseconds as HH:MM:SS using zero-padded tabular numerals. */
export function formatDurationHms(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '00:00:00'
  }
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Formats a local timestamp time string respecting 12h or 24h user setting. */
export function formatClockTime(timestampMs: number, timeFormat: TimeFormat): string {
  const date = new Date(timestampMs)
  return formatClockParts(date.getHours(), date.getMinutes(), timeFormat)
}

export function formatClockParts(hours24: number, minute: number, timeFormat: TimeFormat): string {
  const minutes = String(minute).padStart(2, '0')
  if (timeFormat === '24h') {
    return `${String(hours24).padStart(2, '0')}:${minutes}`
  }
  const suffix = hours24 >= 12 ? 'PM' : 'AM'
  const hours12 = hours24 % 12 || 12
  return `${hours12}:${minutes} ${suffix}`
}

/** Formats a timestamp as HH:mm for HTML <input type="time"> controls. */
export function formatTimeInputValue(timestampMs: number): string {
  const date = new Date(timestampMs)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** Parses a YYYY-MM-DD date and HH:mm time into local epoch milliseconds. */
export function parseLocalDateTimeMs(dateKey: string, timeStr: string): number | null {
  if (!isValidDateKey(dateKey)) {
    return null
  }
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim())
  if (!match) {
    return null
  }
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null
  }
  const parts = dateKey.split('-')
  return new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
    hours,
    minutes,
    0,
    0,
  ).getTime()
}

export interface ManualActivityValidationInput {
  title: string
  categoryId: string
  startDateKey: string
  startTime: string
  endDateKey: string
  endTime: string
  notes: string
}

export interface ValidatedManualActivity {
  title: string
  categoryId: string
  startedAt: number
  endedAt: number
  dateKey: string
  notes: string | null
}

/** Validates manual activity form fields and builds local epoch timestamps. */
export function validateManualActivityInput(
  input: ManualActivityValidationInput,
): { error: string } | ValidatedManualActivity {
  const trimmedTitle = input.title.trim()
  if (trimmedTitle.length === 0) {
    return { error: 'Activity title is required.' }
  }
  if (trimmedTitle.length > 120) {
    return { error: 'Activity title must be 120 characters or fewer.' }
  }
  if (input.categoryId.trim().length === 0) {
    return { error: 'Please select a category.' }
  }

  const startedAt = parseLocalDateTimeMs(input.startDateKey, input.startTime)
  if (startedAt === null) {
    return { error: 'Start date and time must be valid.' }
  }

  const endedAt = parseLocalDateTimeMs(input.endDateKey, input.endTime)
  if (endedAt === null) {
    return { error: 'End date and time must be valid.' }
  }

  if (endedAt <= startedAt) {
    return { error: 'End date and time must be after start date and time.' }
  }

  const trimmedNotes = input.notes.trim()
  return {
    title: trimmedTitle,
    categoryId: input.categoryId,
    startedAt,
    endedAt,
    dateKey: formatLocalDateKey(startedAt),
    notes: trimmedNotes.length > 0 ? trimmedNotes : null,
  }
}
