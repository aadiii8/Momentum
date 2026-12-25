import { MomentumDataError } from '@/domain/errors'
import type {
  Activity,
  AppSettings,
  Category,
  CategoryClassification,
  DailyGoal,
  FocusSession,
  PauseInterval,
} from '@/domain/models'

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const VALID_CLASSIFICATIONS: readonly CategoryClassification[] = ['productive', 'neutral', 'break']
export const MAX_DAILY_TARGET_MS = 24 * 60 * 60 * 1000
export const MAX_DAILY_TARGET_MINUTES = 24 * 60
export const MIN_FOCUS_DURATION_MINUTES = 1
export const MAX_FOCUS_DURATION_MINUTES = 240
export const MAX_SESSION_THRESHOLD_SECONDS = 300

export function normalizeCategoryName(name: string): string {
  return name.trim().toLowerCase()
}

export function isValidDateKey(dateKey: string): boolean {
  if (!DATE_KEY_PATTERN.test(dateKey)) {
    return false
  }
  const parts = dateKey.split('-')
  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  )
}

export function formatLocalDateKey(timestampMs: number): string {
  if (!Number.isFinite(timestampMs)) {
    throw new MomentumDataError('VALIDATION_ERROR', 'Timestamp must be a finite number.')
  }
  const date = new Date(timestampMs)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getLocalTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function assertNonEmptyString(value: string, fieldName: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new MomentumDataError('VALIDATION_ERROR', `${fieldName} must be a non-empty string.`)
  }
}

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new MomentumDataError('VALIDATION_ERROR', `${fieldName} must be a non-negative number.`)
  }
}

function validatePauseIntervals(
  pauseIntervals: PauseInterval[],
  startedAt: number,
  endedAt: number | null,
): void {
  if (!Array.isArray(pauseIntervals)) {
    throw new MomentumDataError('VALIDATION_ERROR', 'pauseIntervals must be an array.')
  }
  for (const interval of pauseIntervals) {
    assertNonNegativeFinite(interval.pausedAt, 'pauseIntervals.pausedAt')
    if (interval.pausedAt < startedAt) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'pauseIntervals.pausedAt cannot precede startedAt.',
      )
    }
    if (interval.resumedAt !== null) {
      assertNonNegativeFinite(interval.resumedAt, 'pauseIntervals.resumedAt')
      if (interval.resumedAt < interval.pausedAt) {
        throw new MomentumDataError(
          'VALIDATION_ERROR',
          'pauseIntervals.resumedAt cannot precede pausedAt.',
        )
      }
      if (endedAt !== null && interval.resumedAt > endedAt) {
        throw new MomentumDataError(
          'VALIDATION_ERROR',
          'pauseIntervals.resumedAt cannot exceed endedAt.',
        )
      }
    } else if (endedAt !== null) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'Completed records cannot contain an unclosed pause interval.',
      )
    }
  }
}

export function validateCategoryRecord(category: Category): void {
  assertNonEmptyString(category.id, 'category.id')
  assertNonEmptyString(category.name, 'category.name')
  assertNonEmptyString(category.nameNormalized, 'category.nameNormalized')
  assertNonEmptyString(category.color, 'category.color')
  if (!VALID_CLASSIFICATIONS.includes(category.classification)) {
    throw new MomentumDataError('VALIDATION_ERROR', 'Invalid category classification.')
  }
  assertNonNegativeFinite(category.createdAt, 'category.createdAt')
  assertNonNegativeFinite(category.updatedAt, 'category.updatedAt')
}

export function validateActivityRecord(activity: Activity): void {
  assertNonEmptyString(activity.id, 'activity.id')
  assertNonEmptyString(activity.title, 'activity.title')
  assertNonEmptyString(activity.categoryId, 'activity.categoryId')
  assertNonNegativeFinite(activity.startedAt, 'activity.startedAt')
  assertNonNegativeFinite(activity.durationMs, 'activity.durationMs')
  assertNonEmptyString(activity.timezone, 'activity.timezone')
  assertNonNegativeFinite(activity.createdAt, 'activity.createdAt')
  assertNonNegativeFinite(activity.updatedAt, 'activity.updatedAt')

  if (!isValidDateKey(activity.dateKey)) {
    throw new MomentumDataError('VALIDATION_ERROR', 'activity.dateKey must be a valid YYYY-MM-DD.')
  }

  if (activity.status === 'completed') {
    if (activity.endedAt === null) {
      throw new MomentumDataError('VALIDATION_ERROR', 'Completed activity must specify endedAt.')
    }
    assertNonNegativeFinite(activity.endedAt, 'activity.endedAt')
    if (activity.endedAt < activity.startedAt) {
      throw new MomentumDataError('VALIDATION_ERROR', 'activity.endedAt cannot precede startedAt.')
    }
  } else if (activity.endedAt !== null) {
    throw new MomentumDataError('VALIDATION_ERROR', 'Active activity must have endedAt = null.')
  }

  validatePauseIntervals(activity.pauseIntervals, activity.startedAt, activity.endedAt)
}

export function validateFocusSessionRecord(session: FocusSession): void {
  assertNonEmptyString(session.id, 'focusSession.id')
  assertNonEmptyString(session.label, 'focusSession.label')
  assertNonEmptyString(session.categoryId, 'focusSession.categoryId')
  assertNonNegativeFinite(session.startedAt, 'focusSession.startedAt')
  assertNonNegativeFinite(session.activeDurationMs, 'focusSession.activeDurationMs')
  assertNonEmptyString(session.timezone, 'focusSession.timezone')
  assertNonNegativeFinite(session.createdAt, 'focusSession.createdAt')
  assertNonNegativeFinite(session.updatedAt, 'focusSession.updatedAt')

  if (!isValidDateKey(session.dateKey)) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'focusSession.dateKey must be a valid YYYY-MM-DD.',
    )
  }

  if (session.mode === 'countdown') {
    if (session.targetDurationMs === null || session.targetDurationMs <= 0) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'Countdown focus session requires positive targetDurationMs.',
      )
    }
  }

  const isFinished = session.status === 'completed' || session.status === 'aborted'
  if (isFinished) {
    if (session.endedAt === null) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'Finished focus session must specify endedAt.',
      )
    }
    assertNonNegativeFinite(session.endedAt, 'focusSession.endedAt')
    if (session.endedAt < session.startedAt) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'focusSession.endedAt cannot precede startedAt.',
      )
    }
  } else if (session.endedAt !== null) {
    throw new MomentumDataError('VALIDATION_ERROR', 'Active focus session must have endedAt = null.')
  }

  validatePauseIntervals(session.pauseIntervals, session.startedAt, session.endedAt)
}

export function validateDailyGoalRecord(goal: DailyGoal): void {
  assertNonEmptyString(goal.id, 'dailyGoal.id')
  assertNonNegativeFinite(goal.productiveTargetMs, 'dailyGoal.productiveTargetMs')
  assertNonNegativeFinite(goal.focusTargetMs, 'dailyGoal.focusTargetMs')
  if (goal.productiveTargetMs > MAX_DAILY_TARGET_MS || goal.focusTargetMs > MAX_DAILY_TARGET_MS) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Daily goal targets cannot exceed 24 hours (1440 minutes).',
    )
  }
  assertNonNegativeFinite(goal.updatedAt, 'dailyGoal.updatedAt')

  if (goal.isTemplate) {
    if (goal.dateKey !== null) {
      throw new MomentumDataError('VALIDATION_ERROR', 'Template daily goal must have dateKey = null.')
    }
  } else if (goal.dateKey === null || !isValidDateKey(goal.dateKey)) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      'Date-scoped daily goal requires a valid YYYY-MM-DD dateKey.',
    )
  }
}

export function validateSettingsRecord(settings: AppSettings): void {
  assertNonEmptyString(settings.id, 'settings.id')
  if (settings.theme !== 'dark' && settings.theme !== 'light') {
    throw new MomentumDataError('VALIDATION_ERROR', 'settings.theme must be dark or light.')
  }
  if (settings.weekStartsOn !== 0 && settings.weekStartsOn !== 1) {
    throw new MomentumDataError('VALIDATION_ERROR', 'settings.weekStartsOn must be 0 or 1.')
  }
  if (settings.timeFormat !== '12h' && settings.timeFormat !== '24h') {
    throw new MomentumDataError('VALIDATION_ERROR', 'settings.timeFormat must be 12h or 24h.')
  }
  assertNonNegativeFinite(settings.defaultFocusDurationMs, 'settings.defaultFocusDurationMs')
  if (
    settings.defaultFocusDurationMs < MIN_FOCUS_DURATION_MINUTES * 60_000 ||
    settings.defaultFocusDurationMs > MAX_FOCUS_DURATION_MINUTES * 60_000
  ) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      `Default focus duration must be between ${MIN_FOCUS_DURATION_MINUTES} and ${MAX_FOCUS_DURATION_MINUTES} minutes.`,
    )
  }
  assertNonNegativeFinite(settings.minSessionThresholdMs, 'settings.minSessionThresholdMs')
  if (settings.minSessionThresholdMs > MAX_SESSION_THRESHOLD_SECONDS * 1_000) {
    throw new MomentumDataError(
      'VALIDATION_ERROR',
      `Minimum session threshold cannot exceed ${MAX_SESSION_THRESHOLD_SECONDS} seconds.`,
    )
  }
  assertNonNegativeFinite(settings.seededAt, 'settings.seededAt')
  assertNonNegativeFinite(settings.updatedAt, 'settings.updatedAt')
}

export function validateCategoryFormInput(
  name: string,
  existingCategories: readonly Category[],
  editingCategoryId?: string,
): string | null {
  const trimmed = name.trim()
  if (trimmed.length === 0) {
    return 'Category name is required.'
  }
  if (trimmed.length > 40) {
    return 'Category name must be 40 characters or fewer.'
  }
  const normalized = normalizeCategoryName(trimmed)
  const conflict = existingCategories.find(
    (cat) => cat.nameNormalized === normalized && cat.id !== editingCategoryId,
  )
  if (conflict) {
    return `A category named "${conflict.name}" already exists.`
  }
  return null
}

export function validateGoalMinutesInput(
  productiveMinutesRaw: string,
  focusMinutesRaw: string,
): { error: string } | { productiveTargetMs: number; focusTargetMs: number } {
  const productiveMinutes = Number(productiveMinutesRaw)
  const focusMinutes = Number(focusMinutesRaw)

  if (
    productiveMinutesRaw.trim() === '' ||
    !Number.isFinite(productiveMinutes) ||
    !Number.isInteger(productiveMinutes) ||
    productiveMinutes < 0 ||
    productiveMinutes > MAX_DAILY_TARGET_MINUTES
  ) {
    return {
      error: `Daily productivity target must be a whole number between 0 and ${MAX_DAILY_TARGET_MINUTES} minutes.`,
    }
  }

  if (
    focusMinutesRaw.trim() === '' ||
    !Number.isFinite(focusMinutes) ||
    !Number.isInteger(focusMinutes) ||
    focusMinutes < 0 ||
    focusMinutes > MAX_DAILY_TARGET_MINUTES
  ) {
    return {
      error: `Daily focus target must be a whole number between 0 and ${MAX_DAILY_TARGET_MINUTES} minutes.`,
    }
  }

  if (productiveMinutes === 0 && focusMinutes === 0) {
    return { error: 'At least one daily target must be greater than 0 minutes.' }
  }

  return {
    productiveTargetMs: productiveMinutes * 60_000,
    focusTargetMs: focusMinutes * 60_000,
  }
}

export function validateDurationSettingsInput(
  defaultFocusMinutesRaw: string,
  minThresholdSecondsRaw: string,
): { error: string } | { defaultFocusDurationMs: number; minSessionThresholdMs: number } {
  const focusMinutes = Number(defaultFocusMinutesRaw)
  const thresholdSeconds = Number(minThresholdSecondsRaw)

  if (
    defaultFocusMinutesRaw.trim() === '' ||
    !Number.isFinite(focusMinutes) ||
    !Number.isInteger(focusMinutes) ||
    focusMinutes < MIN_FOCUS_DURATION_MINUTES ||
    focusMinutes > MAX_FOCUS_DURATION_MINUTES
  ) {
    return {
      error: `Default focus duration must be a whole number between ${MIN_FOCUS_DURATION_MINUTES} and ${MAX_FOCUS_DURATION_MINUTES} minutes.`,
    }
  }

  if (
    minThresholdSecondsRaw.trim() === '' ||
    !Number.isFinite(thresholdSeconds) ||
    !Number.isInteger(thresholdSeconds) ||
    thresholdSeconds < 0 ||
    thresholdSeconds > MAX_SESSION_THRESHOLD_SECONDS
  ) {
    return {
      error: `Minimum session threshold must be a whole number between 0 and ${MAX_SESSION_THRESHOLD_SECONDS} seconds.`,
    }
  }

  return {
    defaultFocusDurationMs: focusMinutes * 60_000,
    minSessionThresholdMs: thresholdSeconds * 1_000,
  }
}

export function formatMinutesSummary(ms: number): string {
  const totalMinutes = Math.round(ms / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) {
    return `${minutes}m`
  }
  if (minutes === 0) {
    return `${hours}h`
  }
  return `${hours}h ${minutes}m`
}
