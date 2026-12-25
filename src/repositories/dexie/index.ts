import Dexie from 'dexie'
import type { MomentumRepositories } from '@/repositories/contracts'
import { DexieActivityRepository } from '@/repositories/dexie/activity-repository'
import { DexieCategoryRepository } from '@/repositories/dexie/category-repository'
import { DexieDataManagementRepository } from '@/repositories/dexie/data-management-repository'
import { DexieDailyGoalRepository } from '@/repositories/dexie/daily-goal-repository'
import { MomentumDatabase } from '@/repositories/dexie/database'
import { DexieFocusSessionRepository } from '@/repositories/dexie/focus-session-repository'
import { initializeDatabase } from '@/repositories/dexie/initialize-database'
import { DexieSettingsRepository } from '@/repositories/dexie/settings-repository'

export { MomentumDatabase, MOMENTUM_DB_NAME, MOMENTUM_DB_VERSION } from '@/repositories/dexie/database'
export { initializeDatabase } from '@/repositories/dexie/initialize-database'
export { DexieCategoryRepository } from '@/repositories/dexie/category-repository'
export { DexieActivityRepository } from '@/repositories/dexie/activity-repository'
export { DexieFocusSessionRepository } from '@/repositories/dexie/focus-session-repository'
export { DexieDailyGoalRepository } from '@/repositories/dexie/daily-goal-repository'
export { DexieSettingsRepository } from '@/repositories/dexie/settings-repository'
export { DexieDataManagementRepository } from '@/repositories/dexie/data-management-repository'

/** Instantiates all Dexie-backed repositories bound to a MomentumDatabase instance. */
export function createDexieRepositories(db: MomentumDatabase): MomentumRepositories {
  // Load the isolated database and validation code on import, report or privacy review.
  let imports: Promise<import('@/repositories/contracts').BrowserImports> | undefined
  const load = () => imports ??= import('./browser-imports').then(({ BrowserImportRepository }) =>
    new BrowserImportRepository())
  return {
    browserImports: {
      watchVisits(start, end, next, error) {
        let stopped = false
        let unsubscribe: (() => void) | undefined
        void load().then(repo => {
          if (!stopped) unsubscribe = repo.watchVisits(start, end, next, error)
        }).catch(() => { if (!stopped) error() })
        return () => {
          stopped = true
          unsubscribe?.()
        }
      },
      async expire() {
        if (imports || await Dexie.exists('momentum_browser_imports')) await (await load()).expire()
      },
      async commit(batch) { return (await load()).commit(batch) },
      async websites(change) { return (await load()).websites(change) },
    },
    categories: new DexieCategoryRepository(db),
    activities: new DexieActivityRepository(db),
    focusSessions: new DexieFocusSessionRepository(db),
    dailyGoals: new DexieDailyGoalRepository(db),
    settings: new DexieSettingsRepository(db),
    dataManagement: new DexieDataManagementRepository(db),
  }
}

let sharedDb: MomentumDatabase | null = null
let sharedRepos: MomentumRepositories | null = null

/** Lazily initializes and returns the singleton browser database and repository suite. */
export async function getMomentumRepositories(): Promise<MomentumRepositories> {
  if (!sharedDb) {
    sharedDb = new MomentumDatabase()
  }
  await initializeDatabase(sharedDb)
  if (!sharedRepos) {
    sharedRepos = createDexieRepositories(sharedDb)
  }
  return sharedRepos
}
