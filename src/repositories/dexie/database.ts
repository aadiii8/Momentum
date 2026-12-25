import Dexie, { type DexieOptions, type Table } from 'dexie'
import type { Activity, AppSettings, Category, DailyGoal, FocusSession } from '@/domain/models'

export const MOMENTUM_DB_NAME = 'momentum_db'
export const MOMENTUM_DB_VERSION = 1

/** Dexie database definition for Phase 1 local IndexedDB persistence. */
export class MomentumDatabase extends Dexie {
  categories!: Table<Category, string>
  activities!: Table<Activity, string>
  focusSessions!: Table<FocusSession, string>
  dailyGoals!: Table<DailyGoal, string>
  settings!: Table<AppSettings, string>

  constructor(dbName: string = MOMENTUM_DB_NAME, options?: DexieOptions) {
    super(dbName, options)

    // Note: IndexedDB does not support boolean index keys reliably across engines,
    // so boolean flags (isArchived, isTemplate) are stored as properties rather than indexes.
    this.version(MOMENTUM_DB_VERSION).stores({
      categories: 'id, &nameNormalized, classification',
      activities: 'id, dateKey, categoryId, status, startedAt, [dateKey+categoryId]',
      focusSessions: 'id, dateKey, categoryId, status, startedAt, [dateKey+status]',
      dailyGoals: 'id, dateKey',
      settings: 'id',
    })
  }
}
