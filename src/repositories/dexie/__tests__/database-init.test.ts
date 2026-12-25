import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES, DEFAULT_GOAL_ID, DEFAULT_SETTINGS_ID } from '@/domain/defaults'
import { MomentumDataError } from '@/domain/errors'
import {
  MOMENTUM_DB_VERSION,
  MomentumDatabase,
  createDexieRepositories,
  initializeDatabase,
} from '@/repositories/dexie'

describe('MomentumDatabase initialization and persistence', () => {
  let idbFactory: IDBFactory
  const openDbs: MomentumDatabase[] = []

  function createDb(dbName = 'momentum_test_db'): MomentumDatabase {
    const db = new MomentumDatabase(dbName, {
      indexedDB: idbFactory,
      IDBKeyRange,
    })
    openDbs.push(db)
    return db
  }

  beforeEach(() => {
    idbFactory = new IDBFactory()
    vi.stubGlobal('indexedDB', idbFactory)
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  })

  afterEach(async () => {
    for (const db of openDbs) {
      if (db.isOpen()) {
        db.close()
      }
    }
    openDbs.length = 0
    vi.unstubAllGlobals()
  })

  it('creates expected schema version, tables, and seeds default records', async () => {
    const db = createDb()
    await initializeDatabase(db)

    expect(db.verno).toBe(MOMENTUM_DB_VERSION)
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'activities',
      'categories',
      'dailyGoals',
      'focusSessions',
      'settings',
    ])

    const categories = await db.categories.toArray()
    expect(categories).toHaveLength(DEFAULT_CATEGORIES.length)
    expect(categories.map((c) => c.name).sort()).toEqual(
      DEFAULT_CATEGORIES.map((c) => c.name).sort(),
    )

    const defaultGoal = await db.dailyGoals.get(DEFAULT_GOAL_ID)
    expect(defaultGoal).toBeDefined()
    expect(defaultGoal?.isTemplate).toBe(true)

    const settings = await db.settings.get(DEFAULT_SETTINGS_ID)
    expect(settings).toBeDefined()
    expect(settings?.theme).toBe('dark')
  })

  it('prevents duplicate category seeding across repeated and concurrent initializations', async () => {
    const db1 = createDb('shared_seed_db')
    const db2 = createDb('shared_seed_db')

    await Promise.all([initializeDatabase(db1), initializeDatabase(db1), initializeDatabase(db2)])
    await initializeDatabase(db1)

    const categories = await db1.categories.toArray()
    expect(categories).toHaveLength(DEFAULT_CATEGORIES.length)
  })

  it('throws STORAGE_UNAVAILABLE when IndexedDB is missing', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const db = new MomentumDatabase('unavailable_db')

    await expect(initializeDatabase(db)).rejects.toMatchObject({
      name: 'MomentumDataError',
      code: 'STORAGE_UNAVAILABLE',
    })
  })

  it('persists data across separate database connections', async () => {
    const dbName = 'persistence_roundtrip_db'
    const firstConn = createDb(dbName)
    await initializeDatabase(firstConn)
    const firstRepos = createDexieRepositories(firstConn)

    const customCat = await firstRepos.categories.create({
      name: 'Deep Research',
      color: '#06b6d4',
      classification: 'productive',
    })
    const createdActivity = await firstRepos.activities.create({
      title: 'Read systems paper',
      categoryId: customCat.id,
      startedAt: new Date(2026, 11, 18, 9, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 10, 0, 0).getTime(),
      durationMs: 3_600_000,
      entryType: 'manual',
    })
    const createdSession = await firstRepos.focusSessions.create({
      label: 'Sprint planning',
      categoryId: 'default-work',
      mode: 'countdown',
      targetDurationMs: 1_500_000,
      startedAt: new Date(2026, 11, 18, 11, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 11, 25, 0).getTime(),
      activeDurationMs: 1_500_000,
      status: 'completed',
    })
    await firstRepos.dailyGoals.upsertForDate('2026-12-18', {
      productiveTargetMs: 18_000_000,
      focusTargetMs: 9_000_000,
    })
    await firstRepos.settings.update({ theme: 'light', weekStartsOn: 0 })

    firstConn.close()

    const secondConn = createDb(dbName)
    await initializeDatabase(secondConn)
    const secondRepos = createDexieRepositories(secondConn)

    expect(await secondRepos.categories.getById(customCat.id)).toMatchObject({
      name: 'Deep Research',
    })
    expect(await secondRepos.activities.getById(createdActivity.id)).toMatchObject({
      title: 'Read systems paper',
      durationMs: 3_600_000,
    })
    expect(await secondRepos.focusSessions.getById(createdSession.id)).toMatchObject({
      label: 'Sprint planning',
      activeDurationMs: 1_500_000,
    })
    expect(await secondRepos.dailyGoals.getEffectiveForDate('2026-12-18')).toMatchObject({
      productiveTargetMs: 18_000_000,
    })
    expect(await secondRepos.settings.get()).toMatchObject({
      theme: 'light',
      weekStartsOn: 0,
    })
  })

  it('surfaces unexpected database write failures cleanly without swallowing errors', async () => {
    const db = createDb('error_mapping_db')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)

    const quotaError = Object.assign(new Error('Storage full'), { name: 'QuotaExceededError' })
    vi.spyOn(db.settings, 'put').mockRejectedValueOnce(quotaError)

    await expect(repos.settings.update({ theme: 'light' })).rejects.toBeInstanceOf(
      MomentumDataError,
    )
    await expect(
      (async () => {
        vi.spyOn(db.settings, 'put').mockRejectedValueOnce(quotaError)
        return repos.settings.update({ theme: 'light' })
      })(),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
  })
})
