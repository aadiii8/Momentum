import { trackingNow } from '@/domain/tracking-clock'
import { z } from 'zod'
import { DEFAULT_GOAL_ID, DEFAULT_SETTINGS_ID } from '@/domain/defaults'
import type { Activity, AppSettings, Category, DailyGoal, FocusSession } from '@/domain/models'
import {
  MAX_DAILY_TARGET_MS,
  MAX_FOCUS_DURATION_MINUTES,
  MAX_SESSION_THRESHOLD_SECONDS,
  MIN_FOCUS_DURATION_MINUTES,
  isValidDateKey,
  normalizeCategoryName,
} from '@/domain/validation'

export const BACKUP_APP_ID = 'momentum'
export const BACKUP_EXPORT_VERSION = 1

export interface MomentumBackupData {
  categories: Category[]
  activities: Activity[]
  focusSessions: FocusSession[]
  dailyGoals: DailyGoal[]
  settings: AppSettings[]
}

export interface MomentumBackupEnvelope {
  app: typeof BACKUP_APP_ID
  exportVersion: typeof BACKUP_EXPORT_VERSION
  exportedAt: string
  data: MomentumBackupData
}

export interface BackupPreview {
  exportVersion: number
  exportedAt: string
  categoriesCount: number
  activitiesCount: number
  focusSessionsCount: number
  dailyGoalsCount: number
  settingsCount: number
  hasActiveTimer: boolean
}

export type BackupParseResult =
  | { ok: true; backup: MomentumBackupEnvelope; preview: BackupPreview }
  | { ok: false; error: string }

const nonEmptyString = z.string().trim().min(1)
const nonNegativeFinite = z.number().finite().min(0)
const validDateKeySchema = z.string().refine(isValidDateKey, 'Must be a valid YYYY-MM-DD date.')

const pauseIntervalSchema = z
  .object({
    pausedAt: nonNegativeFinite,
    resumedAt: nonNegativeFinite.nullable(),
  })
  .refine((p) => p.resumedAt === null || p.resumedAt >= p.pausedAt, {
    message: 'Pause interval resumedAt cannot precede pausedAt.',
  })

const categorySchema = z.object({
  id: nonEmptyString,
  name: nonEmptyString,
  nameNormalized: nonEmptyString,
  color: nonEmptyString,
  classification: z.enum(['productive', 'neutral', 'break']),
  isDefault: z.boolean(),
  isArchived: z.boolean(),
  createdAt: nonNegativeFinite,
  updatedAt: nonNegativeFinite,
})

function validatePauseBounds(
  pauseIntervals: Array<{ pausedAt: number; resumedAt: number | null }>,
  startedAt: number,
  endedAt: number | null,
  ctx: z.RefinementCtx,
): void {
  for (const interval of pauseIntervals) {
    if (interval.pausedAt < startedAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Pause interval pausedAt cannot precede startedAt.',
      })
      return
    }
    if (interval.resumedAt !== null) {
      if (endedAt !== null && interval.resumedAt > endedAt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Pause interval resumedAt cannot exceed endedAt.',
        })
        return
      }
    } else if (endedAt !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Finished records cannot contain an unclosed pause interval.',
      })
      return
    }
  }
}

const activitySchema = z
  .object({
    id: nonEmptyString,
    title: nonEmptyString,
    notes: z.string().nullable(),
    categoryId: nonEmptyString,
    startedAt: nonNegativeFinite,
    endedAt: nonNegativeFinite.nullable(),
    pauseIntervals: z.array(pauseIntervalSchema),
    durationMs: nonNegativeFinite,
    dateKey: validDateKeySchema,
    timezone: nonEmptyString,
    status: z.enum(['running', 'paused', 'completed']),
    entryType: z.enum(['timer', 'manual']),
    createdAt: nonNegativeFinite,
    updatedAt: nonNegativeFinite,
  })
  .superRefine((activity, ctx) => {
    if (activity.status === 'completed') {
      if (activity.endedAt === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Completed activity "${activity.id}" must specify endedAt.`,
        })
      } else if (activity.endedAt < activity.startedAt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Activity "${activity.id}" endedAt cannot precede startedAt.`,
        })
      }
    } else if (activity.endedAt !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Active activity "${activity.id}" must have endedAt = null.`,
      })
    }
    validatePauseBounds(activity.pauseIntervals, activity.startedAt, activity.endedAt, ctx)
  })

const focusSessionSchema = z
  .object({
    id: nonEmptyString,
    label: nonEmptyString,
    categoryId: nonEmptyString,
    mode: z.enum(['countdown', 'open']),
    targetDurationMs: nonNegativeFinite.nullable(),
    startedAt: nonNegativeFinite,
    endedAt: nonNegativeFinite.nullable(),
    pauseIntervals: z.array(pauseIntervalSchema),
    activeDurationMs: nonNegativeFinite,
    dateKey: validDateKeySchema,
    timezone: nonEmptyString,
    status: z.enum(['running', 'paused', 'completed', 'aborted']),
    notes: z.string().nullable(),
    createdAt: nonNegativeFinite,
    updatedAt: nonNegativeFinite,
  })
  .superRefine((session, ctx) => {
    if (session.mode === 'countdown') {
      if (session.targetDurationMs === null || session.targetDurationMs <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Countdown focus session "${session.id}" requires positive targetDurationMs.`,
        })
      }
    }
    const isFinished = session.status === 'completed' || session.status === 'aborted'
    if (isFinished) {
      if (session.endedAt === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Finished focus session "${session.id}" must specify endedAt.`,
        })
      } else if (session.endedAt < session.startedAt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Focus session "${session.id}" endedAt cannot precede startedAt.`,
        })
      }
    } else if (session.endedAt !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Active focus session "${session.id}" must have endedAt = null.`,
      })
    }
    validatePauseBounds(session.pauseIntervals, session.startedAt, session.endedAt, ctx)
  })

const dailyGoalSchema = z
  .object({
    id: nonEmptyString,
    dateKey: validDateKeySchema.nullable(),
    productiveTargetMs: z.number().finite().min(0).max(MAX_DAILY_TARGET_MS),
    focusTargetMs: z.number().finite().min(0).max(MAX_DAILY_TARGET_MS),
    isTemplate: z.boolean(),
    updatedAt: nonNegativeFinite,
  })
  .superRefine((goal, ctx) => {
    if (goal.isTemplate) {
      if (goal.dateKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Template daily goal "${goal.id}" must have dateKey = null.`,
        })
      }
    } else if (goal.dateKey === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Date-scoped daily goal "${goal.id}" requires a dateKey.`,
      })
    }
  })

const appSettingsSchema = z.object({
  id: nonEmptyString,
  theme: z.enum(['dark', 'light']),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  timeFormat: z.enum(['12h', '24h']),
  defaultFocusDurationMs: z
    .number()
    .finite()
    .min(MIN_FOCUS_DURATION_MINUTES * 60_000)
    .max(MAX_FOCUS_DURATION_MINUTES * 60_000),
  minSessionThresholdMs: z
    .number()
    .finite()
    .min(0)
    .max(MAX_SESSION_THRESHOLD_SECONDS * 1_000),
  seededAt: nonNegativeFinite,
  updatedAt: nonNegativeFinite,
})

export const backupEnvelopeSchema = z.object({
  app: z.literal(BACKUP_APP_ID),
  exportVersion: z.literal(BACKUP_EXPORT_VERSION),
  exportedAt: z.string().refine((val) => Number.isFinite(Date.parse(val)), {
    message: 'exportedAt must be a valid ISO timestamp.',
  }),
  data: z.object({
    categories: z.array(categorySchema),
    activities: z.array(activitySchema),
    focusSessions: z.array(focusSessionSchema),
    dailyGoals: z.array(dailyGoalSchema),
    settings: z.array(appSettingsSchema),
  }),
})

function findDuplicateId(items: readonly { id: string }[]): string | null {
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) {
      return item.id
    }
    seen.add(item.id)
  }
  return null
}

/** Validates parsed JSON backup data including version, duplicates, and cross-table references. */
export function validateBackupPayload(raw: unknown): BackupParseResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' }
  }

  const envelopeHeader = raw as { app?: unknown; exportVersion?: unknown }
  if (envelopeHeader.app !== BACKUP_APP_ID) {
    return { ok: false, error: 'Invalid backup file: missing or unrecognized Momentum header.' }
  }
  if (envelopeHeader.exportVersion !== BACKUP_EXPORT_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup version "${String(envelopeHeader.exportVersion)}". Expected version ${BACKUP_EXPORT_VERSION}.`,
    }
  }

  const parsed = backupEnvelopeSchema.safeParse(raw)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    const path = firstIssue?.path.join('.') ?? ''
    const detail = firstIssue ? `${path ? `${path}: ` : ''}${firstIssue.message}` : 'Schema mismatch.'
    return { ok: false, error: `Backup validation failed — ${detail}` }
  }

  const { data } = parsed.data

  // Check duplicate primary keys inside every table.
  const tableChecks: Array<[string, readonly { id: string }[]]> = [
    ['categories', data.categories],
    ['activities', data.activities],
    ['focusSessions', data.focusSessions],
    ['dailyGoals', data.dailyGoals],
    ['settings', data.settings],
  ]
  for (const [tableName, rows] of tableChecks) {
    const duplicate = findDuplicateId(rows)
    if (duplicate) {
      return {
        ok: false,
        error: `Backup contains duplicate ID "${duplicate}" in ${tableName}.`,
      }
    }
  }

  // Check category name uniqueness (case-insensitive) and build lookup set.
  const categoryIds = new Set<string>()
  const normalizedNames = new Set<string>()
  let hasActiveCategory = false
  for (const category of data.categories) {
    categoryIds.add(category.id)
    const normalized = normalizeCategoryName(category.name)
    if (normalized !== category.nameNormalized) {
      return {
        ok: false,
        error: `Category "${category.name}" has inconsistent nameNormalized value.`,
      }
    }
    if (normalizedNames.has(normalized)) {
      return {
        ok: false,
        error: `Backup contains duplicate category name "${category.name}".`,
      }
    }
    normalizedNames.add(normalized)
    if (!category.isArchived) {
      hasActiveCategory = true
    }
  }

  if (data.categories.length === 0 || !hasActiveCategory) {
    return {
      ok: false,
      error: 'Backup must contain at least one active (non-archived) category.',
    }
  }

  // Check foreign key categoryId references in activities and focusSessions.
  for (const activity of data.activities) {
    if (!categoryIds.has(activity.categoryId)) {
      return {
        ok: false,
        error: `Activity "${activity.title}" references missing category "${activity.categoryId}".`,
      }
    }
  }
  for (const session of data.focusSessions) {
    if (!categoryIds.has(session.categoryId)) {
      return {
        ok: false,
        error: `Focus session "${session.label}" references missing category "${session.categoryId}".`,
      }
    }
  }

  // Enforce single active timer invariant across restored tables.
  const activeActivitiesCount = data.activities.filter(
    (a) => a.status === 'running' || a.status === 'paused',
  ).length
  const activeFocusCount = data.focusSessions.filter(
    (s) => s.status === 'running' || s.status === 'paused',
  ).length
  if (activeActivitiesCount + activeFocusCount > 1) {
    return {
      ok: false,
      error: 'Backup contains multiple active timers, which violates Momentum’s single active timer policy.',
    }
  }

  // Ensure singleton settings and default goal template exist.
  if (!data.settings.some((s) => s.id === DEFAULT_SETTINGS_ID)) {
    return {
      ok: false,
      error: `Backup is missing required default settings record ("${DEFAULT_SETTINGS_ID}").`,
    }
  }
  if (!data.dailyGoals.some((g) => g.id === DEFAULT_GOAL_ID && g.isTemplate)) {
    return {
      ok: false,
      error: `Backup is missing required default daily goal template ("${DEFAULT_GOAL_ID}").`,
    }
  }

  const backup: MomentumBackupEnvelope = parsed.data
  return {
    ok: true,
    backup,
    preview: {
      exportVersion: backup.exportVersion,
      exportedAt: backup.exportedAt,
      categoriesCount: data.categories.length,
      activitiesCount: data.activities.length,
      focusSessionsCount: data.focusSessions.length,
      dailyGoalsCount: data.dailyGoals.length,
      settingsCount: data.settings.length,
      hasActiveTimer: activeActivitiesCount + activeFocusCount === 1,
    },
  }
}

/** Parses raw JSON string and validates it as a Momentum backup envelope. */
export function parseAndValidateBackupJson(jsonText: string): BackupParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(jsonText)
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' }
  }
  return validateBackupPayload(raw)
}

/** Builds a versioned backup envelope from exported repository data. */
export function createBackupEnvelope(
  data: MomentumBackupData,
  nowMs: number = trackingNow(),
): MomentumBackupEnvelope {
  return {
    app: BACKUP_APP_ID,
    exportVersion: BACKUP_EXPORT_VERSION,
    exportedAt: new Date(nowMs).toISOString(),
    data,
  }
}

/** Formats the backup download filename using YYYY-MM-DD local date. */
export function formatBackupFilename(dateKey: string): string {
  return `momentum-backup-${dateKey}.json`
}
