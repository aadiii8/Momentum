import { trackingNow } from '@/domain/tracking-clock'
import { MomentumDataError } from '@/domain/errors'
import type { Activity } from '@/domain/models'
import {
  buildPauseTransition,
  buildResumeTransition,
  buildStopTransition,
} from '@/domain/timer'
import { formatLocalDateKey, getLocalTimezone } from '@/domain/validation'
import type { ActivityRepository, FocusSessionRepository } from '@/repositories/contracts'
import {
  SerializedTimerLock,
  assertNoActiveTimerAnywhere,
  recoverActiveTimers,
  type RecoveredTimerState,
} from '@/services/timer-guards'

export type { RecoveredTimerState }

export interface StartActivityTimerInput {
  title: string
  categoryId: string
  notes?: string | null
}

export interface ActivityTimerDependencies {
  activities: ActivityRepository
  focusSessions: FocusSessionRepository
  now?: () => number
}

/**
 * Orchestrates live activity timer state transitions against persistent repositories.
 * Enforces single-flight execution so rapid repeated clicks cannot race.
 */
export class ActivityTimerService {
  private readonly activities: ActivityRepository
  private readonly focusSessions: FocusSessionRepository
  private readonly now: () => number
  private readonly lock = new SerializedTimerLock()

  constructor(deps: ActivityTimerDependencies) {
    this.activities = deps.activities
    this.focusSessions = deps.focusSessions
    this.now = deps.now ?? (() => trackingNow())
  }

  async recoverActiveState(): Promise<RecoveredTimerState> {
    return recoverActiveTimers(this.activities, this.focusSessions)
  }

  async start(input: StartActivityTimerInput): Promise<Activity> {
    return this.lock.run(async () => {
      const trimmedTitle = input.title.trim()
      if (trimmedTitle.length === 0) {
        throw new MomentumDataError('VALIDATION_ERROR', 'Activity title is required.')
      }
      if (trimmedTitle.length > 120) {
        throw new MomentumDataError(
          'VALIDATION_ERROR',
          'Activity title must be 120 characters or fewer.',
        )
      }
      if (input.categoryId.trim().length === 0) {
        throw new MomentumDataError('VALIDATION_ERROR', 'Please select a category.')
      }

      await assertNoActiveTimerAnywhere(this.activities, this.focusSessions)

      const startedAt = this.now()
      const trimmedNotes = input.notes?.trim() ?? ''

      return this.activities.create({
        title: trimmedTitle,
        notes: trimmedNotes.length > 0 ? trimmedNotes : null,
        categoryId: input.categoryId,
        startedAt,
        endedAt: null,
        pauseIntervals: [],
        durationMs: 0,
        dateKey: formatLocalDateKey(startedAt),
        timezone: getLocalTimezone(),
        status: 'running',
        entryType: 'timer',
      })
    })
  }

  async pause(activityId: string): Promise<Activity> {
    return this.lock.run(async () => {
      const existing = await this.activities.getById(activityId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Activity "${activityId}" was not found.`)
      }
      const next = buildPauseTransition(existing, this.now())
      return this.activities.update(activityId, next)
    })
  }

  async resume(activityId: string): Promise<Activity> {
    return this.lock.run(async () => {
      const existing = await this.activities.getById(activityId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Activity "${activityId}" was not found.`)
      }
      const next = buildResumeTransition(existing, this.now())
      return this.activities.update(activityId, next)
    })
  }

  async stop(activityId: string): Promise<Activity> {
    return this.lock.run(async () => {
      const existing = await this.activities.getById(activityId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Activity "${activityId}" was not found.`)
      }
      const next = buildStopTransition(existing, this.now())
      return this.activities.update(activityId, next)
    })
  }
}
