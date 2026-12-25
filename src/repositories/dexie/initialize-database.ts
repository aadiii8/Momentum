import { trackingNow } from '@/domain/tracking-clock'
import {
  DEFAULT_CATEGORIES,
  DEFAULT_FOCUS_DURATION_MS,
  DEFAULT_FOCUS_TARGET_MS,
  DEFAULT_GOAL_ID,
  DEFAULT_MIN_SESSION_THRESHOLD_MS,
  DEFAULT_PRODUCTIVE_TARGET_MS,
  DEFAULT_SETTINGS_ID,
} from '@/domain/defaults'
import { MomentumDataError } from '@/domain/errors'
import type { AppSettings, Category, DailyGoal } from '@/domain/models'
import { normalizeCategoryName } from '@/domain/validation'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { mapPersistenceError } from '@/repositories/dexie/dexie-errors'

const initInFlight = new WeakMap<MomentumDatabase, Promise<void>>()

function assertStorageAvailable(): void {
  if (typeof globalThis.indexedDB === 'undefined') {
    throw new MomentumDataError(
      'STORAGE_UNAVAILABLE',
      'IndexedDB is not available in this browser environment.',
    )
  }
}

/** Seeds default categories, goal template, and settings inside an active rw transaction. */
export async function seedDefaultsInTransaction(db: MomentumDatabase, now = trackingNow()): Promise<void> {
  for (const seed of DEFAULT_CATEGORIES) {
    const normalized = normalizeCategoryName(seed.name)
    const byId = await db.categories.get(seed.id)
    const byName = await db.categories.where('nameNormalized').equals(normalized).first()

    if (!byId && !byName) {
      const category: Category = {
        id: seed.id,
        name: seed.name,
        nameNormalized: normalized,
        color: seed.color,
        classification: seed.classification,
        isDefault: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      }
      await db.categories.add(category)
    }
  }

  const existingGoal = await db.dailyGoals.get(DEFAULT_GOAL_ID)
  if (!existingGoal) {
    const defaultGoal: DailyGoal = {
      id: DEFAULT_GOAL_ID,
      dateKey: null,
      productiveTargetMs: DEFAULT_PRODUCTIVE_TARGET_MS,
      focusTargetMs: DEFAULT_FOCUS_TARGET_MS,
      isTemplate: true,
      updatedAt: now,
    }
    await db.dailyGoals.add(defaultGoal)
  }

  const existingSettings = await db.settings.get(DEFAULT_SETTINGS_ID)
  if (!existingSettings) {
    const defaultSettings: AppSettings = {
      id: DEFAULT_SETTINGS_ID,
      theme: 'dark',
      weekStartsOn: 1,
      timeFormat: '12h',
      defaultFocusDurationMs: DEFAULT_FOCUS_DURATION_MS,
      minSessionThresholdMs: DEFAULT_MIN_SESSION_THRESHOLD_MS,
      seededAt: now,
      updatedAt: now,
    }
    await db.settings.add(defaultSettings)
  }
}

async function seedDefaultData(db: MomentumDatabase): Promise<void> {
  const now = trackingNow()
  await db.transaction('rw', [db.categories, db.dailyGoals, db.settings], async () => {
    await seedDefaultsInTransaction(db, now)
  })
}

/**
 * Opens the Dexie database and idempotently seeds default categories, goals, and settings.
 * Deduplicates concurrent initialization calls on the same database instance.
 */
export async function initializeDatabase(db: MomentumDatabase): Promise<void> {
  const existingPromise = initInFlight.get(db)
  if (existingPromise) {
    return existingPromise
  }

  const runInit = (async () => {
    try {
      assertStorageAvailable()
      if (!db.isOpen()) {
        await db.open()
      }
      await seedDefaultData(db)
    } catch (error) {
      throw mapPersistenceError(error, 'DATABASE_INIT_FAILED', 'Failed to initialize Momentum database')
    } finally {
      initInFlight.delete(db)
    }
  })()

  initInFlight.set(db, runInit)
  return runInit
}
