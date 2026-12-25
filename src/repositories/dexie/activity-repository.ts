import { trackingNow } from '@/domain/tracking-clock'
import { getLocalDayWindow } from '@/domain/timer'
import { v4 as uuidv4 } from 'uuid'
import { MomentumDataError } from '@/domain/errors'
import type { Activity } from '@/domain/models'
import {
  formatLocalDateKey,
  getLocalTimezone,
  isValidDateKey,
  validateActivityRecord,
} from '@/domain/validation'
import type {
  ActivityRepository,
  CreateActivityInput,
  UpdateActivityInput,
} from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'
import {
  assertCategoryExists,
  assertNoActiveTimerConflict,
  findActiveActivity,
} from '@/repositories/dexie/shared-guards'

export class DexieActivityRepository implements ActivityRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  async getById(id: string): Promise<Activity | null> {
    return runPersistenceOp(
      async () => (await this.db.activities.get(id)) ?? null,
      'WRITE_FAILED',
      `Failed to fetch activity "${id}"`,
    )
  }

  async listByDateKey(dateKey: string): Promise<Activity[]> {
    if (!isValidDateKey(dateKey)) {
      throw new MomentumDataError('VALIDATION_ERROR', 'dateKey must be a valid YYYY-MM-DD.')
    }
    return runPersistenceOp(
      () => this.db.activities.where('dateKey').equals(dateKey).sortBy('startedAt'),
      'WRITE_FAILED',
      `Failed to list activities for "${dateKey}"`,
    )
  }

  async listByDateRange(startDateKey: string, endDateKey: string): Promise<Activity[]> {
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
        this.db.activities
          .where('dateKey')
          .belowOrEqual(endDateKey)
          .filter((row) => row.dateKey >= startDateKey || (row.endedAt ?? trackingNow()) > startMs)
          .sortBy('startedAt'),
      'WRITE_FAILED',
      `Failed to list activities between "${startDateKey}" and "${endDateKey}"`,
    )
  }

  async listRecent(limit = 50): Promise<Activity[]> {
    return runPersistenceOp(
      () => this.db.activities.orderBy('startedAt').reverse().limit(limit).toArray(),
      'WRITE_FAILED',
      'Failed to list recent activities',
    )
  }

  async getActive(): Promise<Activity | null> {
    return runPersistenceOp(
      () => findActiveActivity(this.db),
      'WRITE_FAILED',
      'Failed to query active activity',
    )
  }

  async create(input: CreateActivityInput): Promise<Activity> {
    return runPersistenceOp(async () => {
      const now = trackingNow()
      const activity: Activity = {
        id: input.id ?? uuidv4(),
        title: input.title.trim(),
        notes: input.notes ?? null,
        categoryId: input.categoryId,
        startedAt: input.startedAt,
        endedAt: input.endedAt ?? null,
        pauseIntervals: input.pauseIntervals ?? [],
        durationMs: input.durationMs ?? 0,
        dateKey: input.dateKey ?? formatLocalDateKey(input.startedAt),
        timezone: input.timezone ?? getLocalTimezone(),
        status: input.status ?? (input.entryType === 'manual' ? 'completed' : 'running'),
        entryType: input.entryType,
        createdAt: now,
        updatedAt: now,
      }
      validateActivityRecord(activity)

      return this.db.transaction(
        'rw',
        [this.db.activities, this.db.focusSessions, this.db.categories],
        async () => {
          const existing = await this.db.activities.get(activity.id)
          if (existing) {
            throw new MomentumDataError(
              'DUPLICATE_ID',
              `Activity with id "${activity.id}" already exists.`,
            )
          }

          await assertCategoryExists(this.db, activity.categoryId)

          if (activity.status === 'running' || activity.status === 'paused') {
            await assertNoActiveTimerConflict(this.db, activity.id)
          }

          await this.db.activities.add(activity)
          return activity
        },
      )
    }, 'WRITE_FAILED', 'Failed to create activity')
  }

  async update(id: string, patch: UpdateActivityInput): Promise<Activity> {
    return runPersistenceOp(async () => {
      return this.db.transaction(
        'rw',
        [this.db.activities, this.db.focusSessions, this.db.categories],
        async () => {
          const existing = await this.db.activities.get(id)
          if (!existing) {
            throw new MomentumDataError('NOT_FOUND', `Activity "${id}" was not found.`)
          }

          const updated: Activity = {
            ...existing,
            title: patch.title !== undefined ? patch.title.trim() : existing.title,
            notes: patch.notes !== undefined ? patch.notes : existing.notes,
            categoryId: patch.categoryId ?? existing.categoryId,
            startedAt: patch.startedAt ?? existing.startedAt,
            endedAt: patch.endedAt !== undefined ? patch.endedAt : existing.endedAt,
            pauseIntervals: patch.pauseIntervals ?? existing.pauseIntervals,
            durationMs: patch.durationMs ?? existing.durationMs,
            dateKey: patch.dateKey ?? existing.dateKey,
            timezone: patch.timezone ?? existing.timezone,
            status: patch.status ?? existing.status,
            updatedAt: trackingNow(),
          }
          validateActivityRecord(updated)

          if (updated.categoryId !== existing.categoryId) {
            await assertCategoryExists(this.db, updated.categoryId)
          }

          if (updated.status === 'running' || updated.status === 'paused') {
            await assertNoActiveTimerConflict(this.db, id)
          }

          await this.db.activities.put(updated)
          return updated
        },
      )
    }, 'WRITE_FAILED', `Failed to update activity "${id}"`)
  }

  async delete(id: string): Promise<void> {
    return runPersistenceOp(async () => {
      await this.db.transaction('rw', this.db.activities, async () => {
        const existing = await this.db.activities.get(id)
        if (!existing) {
          throw new MomentumDataError('NOT_FOUND', `Activity "${id}" was not found.`)
        }
        await this.db.activities.delete(id)
      })
    }, 'WRITE_FAILED', `Failed to delete activity "${id}"`)
  }
}
