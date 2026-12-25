import { trackingNow } from '@/domain/tracking-clock'
import { createBackupEnvelope, validateBackupPayload, type MomentumBackupData } from '@/domain/backup'
import { MomentumDataError } from '@/domain/errors'
import type { DataManagementRepository, DataStoreSummary } from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'
import { seedDefaultsInTransaction } from '@/repositories/dexie/initialize-database'

/** Atomic Dexie implementation for local backup export, restore, and full reset. */
export class DexieDataManagementRepository implements DataManagementRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  private get allTables() {
    return [
      this.db.categories,
      this.db.activities,
      this.db.focusSessions,
      this.db.dailyGoals,
      this.db.settings,
    ]
  }

  async getSummary(): Promise<DataStoreSummary> {
    return runPersistenceOp(async () => {
      return this.db.transaction('r', this.allTables, async () => {
        const [
          categoriesCount,
          activitiesCount,
          focusSessionsCount,
          dailyGoalsCount,
          settingsCount,
        ] = await Promise.all([
          this.db.categories.count(),
          this.db.activities.count(),
          this.db.focusSessions.count(),
          this.db.dailyGoals.count(),
          this.db.settings.count(),
        ])
        return {
          categoriesCount,
          activitiesCount,
          focusSessionsCount,
          dailyGoalsCount,
          settingsCount,
        }
      })
    }, 'WRITE_FAILED', 'Failed to read database summary')
  }

  async exportAll(): Promise<MomentumBackupData> {
    return runPersistenceOp(async () => {
      return this.db.transaction('r', this.allTables, async () => {
        const [categories, activities, focusSessions, dailyGoals, settings] = await Promise.all([
          this.db.categories.toArray(),
          this.db.activities.toArray(),
          this.db.focusSessions.toArray(),
          this.db.dailyGoals.toArray(),
          this.db.settings.toArray(),
        ])
        return { categories, activities, focusSessions, dailyGoals, settings }
      })
    }, 'WRITE_FAILED', 'Failed to export database records')
  }

  async replaceAll(data: MomentumBackupData): Promise<void> {
    // Defense-in-depth validation before opening a destructive write transaction.
    const check = validateBackupPayload(createBackupEnvelope(data))
    if (!check.ok) {
      throw new MomentumDataError('VALIDATION_ERROR', check.error)
    }

    return runPersistenceOp(async () => {
      await this.db.transaction('rw', this.allTables, async () => {
        await Promise.all([
          this.db.categories.clear(),
          this.db.activities.clear(),
          this.db.focusSessions.clear(),
          this.db.dailyGoals.clear(),
          this.db.settings.clear(),
        ])

        if (data.categories.length > 0) {
          await this.db.categories.bulkAdd(data.categories)
        }
        if (data.activities.length > 0) {
          await this.db.activities.bulkAdd(data.activities)
        }
        if (data.focusSessions.length > 0) {
          await this.db.focusSessions.bulkAdd(data.focusSessions)
        }
        if (data.dailyGoals.length > 0) {
          await this.db.dailyGoals.bulkAdd(data.dailyGoals)
        }
        if (data.settings.length > 0) {
          await this.db.settings.bulkAdd(data.settings)
        }
      })
    }, 'WRITE_FAILED', 'Failed to restore backup atomically')
  }

  async resetAll(): Promise<void> {
    return runPersistenceOp(async () => {
      await this.db.transaction('rw', this.allTables, async () => {
        await Promise.all([
          this.db.categories.clear(),
          this.db.activities.clear(),
          this.db.focusSessions.clear(),
          this.db.dailyGoals.clear(),
          this.db.settings.clear(),
        ])
        await seedDefaultsInTransaction(this.db, trackingNow())
      })
    }, 'WRITE_FAILED', 'Failed to reset application data')
  }
}
