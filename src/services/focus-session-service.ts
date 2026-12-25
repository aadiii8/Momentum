import { trackingNow } from '@/domain/tracking-clock'
import { MomentumDataError } from '@/domain/errors'
import type { FocusSession } from '@/domain/models'
import {
  buildFocusCompleteTransition,
  buildFocusStopTransition,
  buildPauseTransition,
  buildResumeTransition,
} from '@/domain/timer'
import {
  MAX_FOCUS_DURATION_MINUTES,
  formatLocalDateKey,
  getLocalTimezone,
} from '@/domain/validation'
import type {
  ActivityRepository,
  CategoryRepository,
  FocusSessionRepository,
} from '@/repositories/contracts'
import {
  SerializedTimerLock,
  assertNoActiveTimerAnywhere,
  recoverActiveTimers,
  type RecoveredTimerState,
} from '@/services/timer-guards'

export interface StartFocusSessionInput {
  label?: string
  categoryId: string
  targetDurationMs: number
  notes?: string | null
}

export interface FocusSessionServiceDependencies {
  activities: ActivityRepository
  focusSessions: FocusSessionRepository
  categories: CategoryRepository
  now?: () => number
}

/**
 * Orchestrates countdown Focus Session lifecycle transitions against repositories.
 * Enforces single active timer policy, duration bounds, and duplicate-completion protection.
 */
export class FocusSessionService {
  private readonly activities: ActivityRepository
  private readonly focusSessions: FocusSessionRepository
  private readonly categories: CategoryRepository
  private readonly now: () => number
  private readonly lock = new SerializedTimerLock()

  constructor(deps: FocusSessionServiceDependencies) {
    this.activities = deps.activities
    this.focusSessions = deps.focusSessions
    this.categories = deps.categories
    this.now = deps.now ?? (() => trackingNow())
  }

  async recoverActiveState(): Promise<RecoveredTimerState> {
    return recoverActiveTimers(this.activities, this.focusSessions)
  }

  async start(input: StartFocusSessionInput): Promise<FocusSession> {
    return this.lock.run(async () => {
      if (
        typeof input.targetDurationMs !== 'number' ||
        !Number.isFinite(input.targetDurationMs) ||
        input.targetDurationMs <= 0 ||
        input.targetDurationMs > MAX_FOCUS_DURATION_MINUTES * 60_000
      ) {
        throw new MomentumDataError(
          'VALIDATION_ERROR',
          `Focus duration must be between 1 millisecond and ${MAX_FOCUS_DURATION_MINUTES} minutes.`,
        )
      }

      if (input.categoryId.trim().length === 0) {
        throw new MomentumDataError('VALIDATION_ERROR', 'Please select a category.')
      }

      const category = await this.categories.getById(input.categoryId)
      if (!category) {
        throw new MomentumDataError(
          'REFERENTIAL_INTEGRITY',
          `Referenced category "${input.categoryId}" does not exist.`,
        )
      }

      const trimmedLabel = input.label?.trim() ?? ''
      if (trimmedLabel.length > 120) {
        throw new MomentumDataError(
          'VALIDATION_ERROR',
          'Session title must be 120 characters or fewer.',
        )
      }

      await assertNoActiveTimerAnywhere(this.activities, this.focusSessions)

      const startedAt = this.now()
      const trimmedNotes = input.notes?.trim() ?? ''

      return this.focusSessions.create({
        label: trimmedLabel.length > 0 ? trimmedLabel : category.name,
        categoryId: input.categoryId,
        mode: 'countdown',
        targetDurationMs: input.targetDurationMs,
        startedAt,
        endedAt: null,
        pauseIntervals: [],
        activeDurationMs: 0,
        dateKey: formatLocalDateKey(startedAt),
        timezone: getLocalTimezone(),
        status: 'running',
        notes: trimmedNotes.length > 0 ? trimmedNotes : null,
      })
    })
  }

  async pause(sessionId: string): Promise<FocusSession> {
    return this.lock.run(async () => {
      const existing = await this.focusSessions.getById(sessionId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Focus session "${sessionId}" was not found.`)
      }
      const next = buildPauseTransition(existing, this.now())
      return this.focusSessions.update(sessionId, {
        status: next.status,
        pauseIntervals: next.pauseIntervals,
        activeDurationMs: next.durationMs,
      })
    })
  }

  async resume(sessionId: string): Promise<FocusSession> {
    return this.lock.run(async () => {
      const existing = await this.focusSessions.getById(sessionId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Focus session "${sessionId}" was not found.`)
      }
      const next = buildResumeTransition(existing, this.now())
      return this.focusSessions.update(sessionId, {
        status: next.status,
        pauseIntervals: next.pauseIntervals,
        activeDurationMs: next.durationMs,
      })
    })
  }

  async stop(sessionId: string): Promise<FocusSession> {
    return this.lock.run(async () => {
      const existing = await this.focusSessions.getById(sessionId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Focus session "${sessionId}" was not found.`)
      }
      const next = buildFocusStopTransition(existing, this.now())
      return this.focusSessions.update(sessionId, next)
    })
  }

  async complete(sessionId: string): Promise<FocusSession> {
    return this.lock.run(async () => {
      const existing = await this.focusSessions.getById(sessionId)
      if (!existing) {
        throw new MomentumDataError('NOT_FOUND', `Focus session "${sessionId}" was not found.`)
      }
      const next = buildFocusCompleteTransition(existing, this.now())
      return this.focusSessions.update(sessionId, next)
    })
  }
}
