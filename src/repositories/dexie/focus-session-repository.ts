import { trackingNow } from '@/domain/tracking-clock'
import { getLocalDayWindow } from '@/domain/timer'
import { v4 as uuidv4 } from 'uuid'
import { MomentumDataError } from '@/domain/errors'
import type { FocusSession } from '@/domain/models'
import {
  formatLocalDateKey,
  getLocalTimezone,
  isValidDateKey,
  validateFocusSessionRecord,
} from '@/domain/validation'
import type {
  CreateFocusSessionInput,
  FocusSessionRepository,
  UpdateFocusSessionInput,
} from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'
import {
  assertCategoryExists,
  assertNoActiveTimerConflict,
  findActiveFocusSession,
} from '@/repositories/dexie/shared-guards'

export class DexieFocusSessionRepository implements FocusSessionRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  async getById(id: string): Promise<FocusSession | null> {
    return runPersistenceOp(
      async () => (await this.db.focusSessions.get(id)) ?? null,
      'WRITE_FAILED',
      `Failed to fetch focus session "${id}"`,
    )
  }

  async listByDateKey(dateKey: string): Promise<FocusSession[]> {
    if (!isValidDateKey(dateKey)) {
      throw new MomentumDataError('VALIDATION_ERROR', 'dateKey must be a valid YYYY-MM-DD.')
    }
    return runPersistenceOp(
      () => this.db.focusSessions.where('dateKey').equals(dateKey).sortBy('startedAt'),
      'WRITE_FAILED',
      `Failed to list focus sessions for "${dateKey}"`,
    )
  }

  async listByDateRange(startDateKey: string, endDateKey: string): Promise<FocusSession[]> {
    if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'startDateKey and endDateKey must be valid YYYY-MM-DD strings.',
      )
    }
    if (startDateKey > endDateKey) {
      throw new MomentumDataError(
        'VALIDATION_ERROR',
        'startDateKey cannot be later than endDateKey.',
      )
    }
    // v1 indexes the start day only. Include earlier starts that cross into the range.
    const { startMs } = getLocalDayWindow(startDateKey)
    return runPersistenceOp(
      () =>
        this.db.focusSessions
          .where('dateKey')
          .belowOrEqual(endDateKey)
          .filter((row) => row.dateKey >= startDateKey || (row.endedAt ?? trackingNow()) > startMs)
          .sortBy('startedAt'),
      'WRITE_FAILED',
      `Failed to list focus sessions between "${startDateKey}" and "${endDateKey}"`,
    )
  }

  async listRecent(limit = 50): Promise<FocusSession[]> {
    return runPersistenceOp(
      () => this.db.focusSessions.orderBy('startedAt').reverse().limit(limit).toArray(),
      'WRITE_FAILED',
      'Failed to list recent focus sessions',
    )
  }

  async getActive(): Promise<FocusSession | null> {
    return runPersistenceOp(
      () => findActiveFocusSession(this.db),
      'WRITE_FAILED',
      'Failed to query active focus session',
    )
  }

  async create(input: CreateFocusSessionInput): Promise<FocusSession> {
    return runPersistenceOp(async () => {
      const now = trackingNow()
      const session: FocusSession = {
        id: input.id ?? uuidv4(),
        label: input.label.trim(),
        categoryId: input.categoryId,
        mode: input.mode,
        targetDurationMs: input.targetDurationMs ?? null,
        startedAt: input.startedAt,
        endedAt: input.endedAt ?? null,
        pauseIntervals: input.pauseIntervals ?? [],
        activeDurationMs: input.activeDurationMs ?? 0,
        dateKey: input.dateKey ?? formatLocalDateKey(input.startedAt),
        timezone: input.timezone ?? getLocalTimezone(),
        status: input.status ?? 'running',
        notes: input.notes ?? null,
        createdAt: now,
        updatedAt: now,
      }
      validateFocusSessionRecord(session)

      return this.db.transaction(
        'rw',
        [this.db.focusSessions, this.db.activities, this.db.categories],
        async () => {
          const existing = await this.db.focusSessions.get(session.id)
          if (existing) {
            throw new MomentumDataError(
              'DUPLICATE_ID',
              `Focus session with id "${session.id}" already exists.`,
            )
          }

          await assertCategoryExists(this.db, session.categoryId)

          if (session.status === 'running' || session.status === 'paused') {
            await assertNoActiveTimerConflict(this.db, session.id)
          }

          await this.db.focusSessions.add(session)
          return session
        },
      )
    }, 'WRITE_FAILED', 'Failed to create focus session')
  }

  async update(id: string, patch: UpdateFocusSessionInput): Promise<FocusSession> {
    return runPersistenceOp(async () => {
      return this.db.transaction(
        'rw',
        [this.db.focusSessions, this.db.activities, this.db.categories],
        async () => {
          const existing = await this.db.focusSessions.get(id)
          if (!existing) {
            throw new MomentumDataError('NOT_FOUND', `Focus session "${id}" was not found.`)
          }

          // Serialize competing completion attempts from separate tabs in this transaction.
          if (patch.status === 'completed' && existing.status !== 'running') {
            throw new MomentumDataError('VALIDATION_ERROR', 'Focus session is no longer running.')
          }
          const updated: FocusSession = {
            ...existing,
            label: patch.label !== undefined ? patch.label.trim() : existing.label,
            categoryId: patch.categoryId ?? existing.categoryId,
            mode: patch.mode ?? existing.mode,
            targetDurationMs:
              patch.targetDurationMs !== undefined
                ? patch.targetDurationMs
                : existing.targetDurationMs,
            startedAt: patch.startedAt ?? existing.startedAt,
            endedAt: patch.endedAt !== undefined ? patch.endedAt : existing.endedAt,
            pauseIntervals: patch.pauseIntervals ?? existing.pauseIntervals,
            activeDurationMs: patch.activeDurationMs ?? existing.activeDurationMs,
            dateKey: patch.dateKey ?? existing.dateKey,
            timezone: patch.timezone ?? existing.timezone,
            status: patch.status ?? existing.status,
            notes: patch.notes !== undefined ? patch.notes : existing.notes,
            updatedAt: trackingNow(),
          }
          validateFocusSessionRecord(updated)

          if (updated.categoryId !== existing.categoryId) {
            await assertCategoryExists(this.db, updated.categoryId)
          }

          if (updated.status === 'running' || updated.status === 'paused') {
            await assertNoActiveTimerConflict(this.db, id)
          }

          await this.db.focusSessions.put(updated)
          return updated
        },
      )
    }, 'WRITE_FAILED', `Failed to update focus session "${id}"`)
  }

  async delete(id: string): Promise<void> {
    return runPersistenceOp(async () => {
      await this.db.transaction('rw', this.db.focusSessions, async () => {
        const existing = await this.db.focusSessions.get(id)
        if (!existing) {
          throw new MomentumDataError('NOT_FOUND', `Focus session "${id}" was not found.`)
        }
        await this.db.focusSessions.delete(id)
      })
    }, 'WRITE_FAILED', `Failed to delete focus session "${id}"`)
  }
}
