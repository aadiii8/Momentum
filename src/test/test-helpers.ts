import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { vi } from 'vitest'
import type { MomentumRepositories } from '@/repositories'
import {
  MomentumDatabase,
  createDexieRepositories,
  initializeDatabase,
} from '@/repositories/dexie'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export interface TestDbHarness {
  db: MomentumDatabase
  repos: MomentumRepositories
  cleanup: () => void
}

/** Creates an isolated fake-indexeddb MomentumDatabase and initialized repositories for tests. */
export async function createTestHarness(dbName = 'momentum_ui_test'): Promise<TestDbHarness> {
  const idbFactory = new IDBFactory()
  vi.stubGlobal('indexedDB', idbFactory)
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)

  const db = new MomentumDatabase(dbName, {
    indexedDB: idbFactory,
    IDBKeyRange,
  })
  await initializeDatabase(db)
  const repos = createDexieRepositories(db)
  useSettingsStore.getState().reset()
  useTimerStore.getState().reset()

  return {
    db,
    repos,
    cleanup: () => {
      useSettingsStore.getState().reset()
      useTimerStore.getState().reset()
      if (db.isOpen()) {
        db.close()
      }
      vi.unstubAllGlobals()
    },
  }
}
