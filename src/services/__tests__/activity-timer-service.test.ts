import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateActiveDurationMs } from '@/domain/timer'
import {
  MomentumDatabase,
  createDexieRepositories,
  initializeDatabase,
} from '@/repositories/dexie'
import { ActivityTimerService } from '@/services/activity-timer-service'
import { useTimerStore } from '@/stores/timer-store'

describe('ActivityTimerService & persistence recovery', () => {
  let idbFactory: IDBFactory
  const openDbs: MomentumDatabase[] = []

  function openDb(dbName = 'momentum_timer_svc_test') {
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
    useTimerStore.getState().reset()
  })

  afterEach(() => {
    useTimerStore.getState().reset()
    for (const db of openDbs) {
      if (db.isOpen()) {
        db.close()
      }
    }
    openDbs.length = 0
    vi.unstubAllGlobals()
  })

  it('recovers running and paused timers across fresh database connections (page reload)', async () => {
    const dbName = 'timer_reload_db'
    let currentTime = new Date(2026, 11, 18, 10, 0, 0).getTime()

    // Connection 1: start timer, advance 5m, simulate reload while running
    const db1 = openDb(dbName)
    await initializeDatabase(db1)
    const repos1 = createDexieRepositories(db1)
    const svc1 = new ActivityTimerService({
      activities: repos1.activities,
      focusSessions: repos1.focusSessions,
      now: () => currentTime,
    })

    const started = await svc1.start({
      title: 'Write architecture spec',
      categoryId: 'default-work',
      notes: 'Drafting section 3',
    })
    db1.close()

    // Connection 2: reload 5 minutes later while still running
    currentTime += 5 * 60_000
    const db2 = openDb(dbName)
    await initializeDatabase(db2)
    const repos2 = createDexieRepositories(db2)

    await useTimerStore.getState().hydrate(repos2, () => currentTime)
    const recoveredRunning = useTimerStore.getState().activeActivity
    expect(recoveredRunning?.id).toBe(started.id)
    expect(recoveredRunning?.status).toBe('running')
    expect(calculateActiveDurationMs(recoveredRunning!, currentTime)).toBe(5 * 60_000)

    // Pause at +5m, close connection, reload 20 minutes later while paused
    const svc2 = new ActivityTimerService({
      activities: repos2.activities,
      focusSessions: repos2.focusSessions,
      now: () => currentTime,
    })
    await svc2.pause(started.id)
    db2.close()

    currentTime += 20 * 60_000
    const db3 = openDb(dbName)
    await initializeDatabase(db3)
    const repos3 = createDexieRepositories(db3)
    useTimerStore.getState().reset()
    await useTimerStore.getState().hydrate(repos3, () => currentTime)

    const recoveredPaused = useTimerStore.getState().activeActivity
    expect(recoveredPaused?.status).toBe('paused')
    expect(calculateActiveDurationMs(recoveredPaused!, currentTime)).toBe(5 * 60_000)
  })

  it('enforces single active timer across Activities and Focus Sessions', async () => {
    let now = 1_700_000_000_000
    const db = openDb('conflict_db')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)
    const service = new ActivityTimerService({
      activities: repos.activities,
      focusSessions: repos.focusSessions,
      now: () => now,
    })

    // Seed an active FocusSession directly via FocusSessionRepository
    const focus = await repos.focusSessions.create({
      label: 'Deep Focus Block',
      categoryId: 'default-coding',
      mode: 'open',
      startedAt: now,
      dateKey: '2026-12-18',
      status: 'running',
    })

    await expect(
      service.start({ title: 'Should fail', categoryId: 'default-work' }),
    ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })

    // Complete focus session -> now activity timer can start
    now += 60_000
    await repos.focusSessions.update(focus.id, {
      status: 'completed',
      endedAt: now,
      activeDurationMs: 60_000,
    })

    const active = await service.start({ title: 'Now allowed', categoryId: 'default-work' })
    await expect(
      service.start({ title: 'Second activity', categoryId: 'default-coding' }),
    ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })

    now += 30_000
    const completed = await service.stop(active.id)
    expect(completed.durationMs).toBe(30_000)

    // Stopping an already stopped timer must reject
    await expect(service.stop(active.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('serializes rapid repeated start and stop calls without creating duplicates', async () => {
    let now = 1_700_000_000_000
    const db = openDb('rapid_clicks_db')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)
    const service = new ActivityTimerService({
      activities: repos.activities,
      focusSessions: repos.focusSessions,
      now: () => now,
    })

    const startResults = await Promise.allSettled([
      service.start({ title: 'Rapid Task', categoryId: 'default-coding' }),
      service.start({ title: 'Rapid Task', categoryId: 'default-coding' }),
      service.start({ title: 'Rapid Task', categoryId: 'default-coding' }),
    ])

    const fulfilledStarts = startResults.filter((r) => r.status === 'fulfilled')
    const rejectedStarts = startResults.filter((r) => r.status === 'rejected')
    expect(fulfilledStarts).toHaveLength(1)
    expect(rejectedStarts).toHaveLength(2)

    const createdId = fulfilledStarts[0]!.value.id
    now += 45_000

    const stopResults = await Promise.allSettled([service.stop(createdId), service.stop(createdId)])
    expect(stopResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(stopResults.filter((r) => r.status === 'rejected')).toHaveLength(1)

    const stored = await repos.activities.getById(createdId)
    expect(stored?.status).toBe('completed')
    expect(stored?.durationMs).toBe(45_000)
  })
})
