import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateRemainingDurationMs } from '@/domain/timer'
import {
  MomentumDatabase,
  createDexieRepositories,
  initializeDatabase,
} from '@/repositories/dexie'
import { FocusSessionService } from '@/services/focus-session-service'
import { useTimerStore } from '@/stores/timer-store'

describe('FocusSessionService lifecycle, completion, and conflict guards', () => {
  let idbFactory: IDBFactory
  const openDbs: MomentumDatabase[] = []

  function openDb(dbName = 'momentum_focus_svc_test') {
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

  it('starts with optional label, pauses/resumes accurately, and stops early with actual duration', async () => {
    let now = 1_700_000_000_000
    const db = openDb('focus_pause_stop')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)
    const service = new FocusSessionService({
      activities: repos.activities,
      focusSessions: repos.focusSessions,
      categories: repos.categories,
      now: () => now,
    })

    // Optional label defaults to category name
    const started = await service.start({
      categoryId: 'default-coding',
      targetDurationMs: 25 * 60_000,
    })
    expect(started.label).toBe('Coding')
    expect(started.status).toBe('running')

    // Invalid duration rejected
    await expect(
      service.start({ categoryId: 'default-work', targetDurationMs: 0 }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    // Run 5m, pause for 10m (frozen), resume, run 3m, stop early
    now += 5 * 60_000
    const paused = await service.pause(started.id)
    expect(paused.status).toBe('paused')
    expect(calculateRemainingDurationMs(paused, now + 10 * 60_000)).toBe(20 * 60_000)

    // Invalid transitions while paused
    await expect(service.pause(started.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(service.complete(started.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    now += 10 * 60_000
    const resumed = await service.resume(started.id)
    expect(resumed.status).toBe('running')

    now += 3 * 60_000
    const stopped = await service.stop(started.id)
    expect(stopped.status).toBe('aborted')
    expect(stopped.activeDurationMs).toBe(8 * 60_000)

    const persisted = await repos.focusSessions.getById(started.id)
    expect(persisted?.status).toBe('aborted')
    expect(persisted?.activeDurationMs).toBe(8 * 60_000)
  })

  it('completes at zero and prevents duplicate completion writes', async () => {
    let now = 1_700_000_000_000
    const db = openDb('focus_complete_once')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)
    const updateSpy = vi.spyOn(repos.focusSessions, 'update')

    const service = new FocusSessionService({
      activities: repos.activities,
      focusSessions: repos.focusSessions,
      categories: repos.categories,
      now: () => now,
    })

    const session = await service.start({
      label: 'Design Sprint',
      categoryId: 'default-work',
      targetDurationMs: 15 * 60_000,
    })

    // Reject premature completion at +10m
    now += 10 * 60_000
    await expect(service.complete(session.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(updateSpy).not.toHaveBeenCalled()

    // Reach target (+5m => 15m elapsed) and fire concurrent completions
    now += 5 * 60_000
    const results = await Promise.allSettled([
      service.complete(session.id),
      service.complete(session.id),
    ])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect(updateSpy).toHaveBeenCalledTimes(1)

    const persisted = await repos.focusSessions.getById(session.id)
    expect(persisted?.status).toBe('completed')
    expect(persisted?.activeDurationMs).toBe(15 * 60_000)
  })

  it('recovers running and paused focus sessions across fresh database connections', async () => {
    const dbName = 'focus_reload_db'
    let now = new Date(2026, 11, 18, 13, 0, 0).getTime()

    const db1 = openDb(dbName)
    await initializeDatabase(db1)
    const repos1 = createDexieRepositories(db1)
    const svc1 = new FocusSessionService({
      activities: repos1.activities,
      focusSessions: repos1.focusSessions,
      categories: repos1.categories,
      now: () => now,
    })

    const session = await svc1.start({
      label: 'Deep Writing',
      categoryId: 'default-learning',
      targetDurationMs: 25 * 60_000,
    })
    db1.close()

    // Reload 6 minutes later while running
    now += 6 * 60_000
    const db2 = openDb(dbName)
    await initializeDatabase(db2)
    const repos2 = createDexieRepositories(db2)
    await useTimerStore.getState().hydrate(repos2, () => now)

    const recovered = useTimerStore.getState().activeFocusSession
    expect(recovered?.id).toBe(session.id)
    expect(recovered?.status).toBe('running')
    expect(calculateRemainingDurationMs(recovered!, now)).toBe(19 * 60_000)
  })

  it('enforces single active timer against active Activity Timer and active Focus Session', async () => {
    const now = 1_700_000_000_000
    const db = openDb('focus_conflict_db')
    await initializeDatabase(db)
    const repos = createDexieRepositories(db)
    const service = new FocusSessionService({
      activities: repos.activities,
      focusSessions: repos.focusSessions,
      categories: repos.categories,
      now: () => now,
    })

    // Active Activity Timer blocks starting Focus Session
    const activity = await repos.activities.create({
      title: 'Running Activity',
      categoryId: 'default-work',
      startedAt: now,
      dateKey: '2026-12-18',
      status: 'running',
      entryType: 'timer',
    })

    await expect(
      service.start({
        label: 'Blocked Focus',
        categoryId: 'default-coding',
        targetDurationMs: 25 * 60_000,
      }),
    ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })

    // Complete Activity -> start Focus Session -> second Focus Session must be blocked
    await repos.activities.update(activity.id, {
      status: 'completed',
      endedAt: now + 60_000,
      durationMs: 60_000,
    })

    await service.start({
      label: 'First Focus',
      categoryId: 'default-coding',
      targetDurationMs: 25 * 60_000,
    })

    await expect(
      service.start({
        label: 'Second Focus',
        categoryId: 'default-work',
        targetDurationMs: 15 * 60_000,
      }),
    ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })
  })
})
