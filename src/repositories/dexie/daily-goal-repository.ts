import { trackingNow } from '@/domain/tracking-clock'
import { DEFAULT_GOAL_ID } from '@/domain/defaults'
import { MomentumDataError } from '@/domain/errors'
import type { DailyGoal } from '@/domain/models'
import { isValidDateKey, validateDailyGoalRecord } from '@/domain/validation'
import type { DailyGoalRepository, DailyGoalTargetsInput } from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'

export class DexieDailyGoalRepository implements DailyGoalRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  async getTemplate(): Promise<DailyGoal | null> {
    return runPersistenceOp(
      async () => (await this.db.dailyGoals.get(DEFAULT_GOAL_ID)) ?? null,
      'WRITE_FAILED',
      'Failed to fetch default daily goal template',
    )
  }

  async updateTemplate(input: DailyGoalTargetsInput): Promise<DailyGoal> {
    return runPersistenceOp(async () => {
      return this.db.transaction('rw', this.db.dailyGoals, async () => {
        const existing = await this.db.dailyGoals.get(DEFAULT_GOAL_ID)
        if (!existing) {
          throw new MomentumDataError(
            'NOT_FOUND',
            'Default daily goal template has not been initialized.',
          )
        }

        const updated: DailyGoal = {
          ...existing,
          productiveTargetMs: input.productiveTargetMs,
          focusTargetMs: input.focusTargetMs,
          updatedAt: trackingNow(),
        }
        validateDailyGoalRecord(updated)

        await this.db.dailyGoals.put(updated)
        return updated
      })
    }, 'WRITE_FAILED', 'Failed to update default daily goal template')
  }

  async getByDateKey(dateKey: string): Promise<DailyGoal | null> {
    if (!isValidDateKey(dateKey)) {
      throw new MomentumDataError('VALIDATION_ERROR', 'dateKey must be a valid YYYY-MM-DD.')
    }
    return runPersistenceOp(
      async () => (await this.db.dailyGoals.get(dateKey)) ?? null,
      'WRITE_FAILED',
      `Failed to fetch daily goal for "${dateKey}"`,
    )
  }

  async upsertForDate(dateKey: string, input: DailyGoalTargetsInput): Promise<DailyGoal> {
    if (!isValidDateKey(dateKey)) {
      throw new MomentumDataError('VALIDATION_ERROR', 'dateKey must be a valid YYYY-MM-DD.')
    }
    return runPersistenceOp(async () => {
      const record: DailyGoal = {
        id: dateKey,
        dateKey,
        productiveTargetMs: input.productiveTargetMs,
        focusTargetMs: input.focusTargetMs,
        isTemplate: false,
        updatedAt: trackingNow(),
      }
      validateDailyGoalRecord(record)

      await this.db.dailyGoals.put(record)
      return record
    }, 'WRITE_FAILED', `Failed to save daily goal for "${dateKey}"`)
  }

  async getEffectiveForDate(dateKey: string): Promise<DailyGoal | null> {
    const scoped = await this.getByDateKey(dateKey)
    if (scoped) {
      return scoped
    }
    return this.getTemplate()
  }

  async deleteForDate(dateKey: string): Promise<void> {
    if (!isValidDateKey(dateKey)) {
      throw new MomentumDataError('VALIDATION_ERROR', 'dateKey must be a valid YYYY-MM-DD.')
    }
    return runPersistenceOp(async () => {
      await this.db.transaction('rw', this.db.dailyGoals, async () => {
        const existing = await this.db.dailyGoals.get(dateKey)
        if (!existing || existing.isTemplate) {
          throw new MomentumDataError(
            'NOT_FOUND',
            `Date-scoped daily goal for "${dateKey}" was not found.`,
          )
        }
        await this.db.dailyGoals.delete(dateKey)
      })
    }, 'WRITE_FAILED', `Failed to delete daily goal for "${dateKey}"`)
  }
}
