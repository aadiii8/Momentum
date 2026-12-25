import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MomentumRepositories } from '@/repositories/contracts'
import {
  MomentumDatabase,
  createDexieRepositories,
  initializeDatabase,
} from '@/repositories/dexie'

describe('Dexie repositories CRUD and integrity', () => {
  let db: MomentumDatabase
  let repos: MomentumRepositories

  beforeEach(async () => {
    const idbFactory = new IDBFactory()
    vi.stubGlobal('indexedDB', idbFactory)
    vi.stubGlobal('IDBKeyRange', IDBKeyRange)

    db = new MomentumDatabase('momentum_repo_test', {
      indexedDB: idbFactory,
      IDBKeyRange,
    })
    await initializeDatabase(db)
    repos = createDexieRepositories(db)
  })

  afterEach(() => {
    if (db.isOpen()) {
      db.close()
    }
    vi.unstubAllGlobals()
  })

  describe('CategoryRepository', () => {
    it('supports create, update, archive filtering, and duplicate protection', async () => {
      const created = await repos.categories.create({
        name: 'Writing',
        color: '#22c55e',
        classification: 'productive',
      })
      expect(created.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      )

      await expect(
        repos.categories.create({
          name: '  writing ',
          color: '#000000',
          classification: 'neutral',
        }),
      ).rejects.toMatchObject({ code: 'DUPLICATE_NAME' })

      await expect(
        repos.categories.create({
          id: created.id,
          name: 'Different Name',
          color: '#000000',
          classification: 'neutral',
        }),
      ).rejects.toMatchObject({ code: 'DUPLICATE_ID' })

      const updated = await repos.categories.update(created.id, { name: 'Technical Writing' })
      expect(updated.name).toBe('Technical Writing')

      await repos.categories.archive(created.id)
      const activeOnly = await repos.categories.getAll()
      expect(activeOnly.some((c) => c.id === created.id)).toBe(false)

      const withArchived = await repos.categories.getAll({ includeArchived: true })
      expect(withArchived.some((c) => c.id === created.id && c.isArchived)).toBe(true)
    })

    it('enforces referential integrity on update and delete with atomic reassignment', async () => {
      await expect(
        repos.categories.update('default-work', { name: 'Renamed Work' }),
      ).rejects.toMatchObject({
        code: 'REFERENTIAL_INTEGRITY',
      })
      await expect(repos.categories.archive('default-work')).rejects.toMatchObject({
        code: 'REFERENTIAL_INTEGRITY',
      })
      await expect(repos.categories.delete('default-work')).rejects.toMatchObject({
        code: 'REFERENTIAL_INTEGRITY',
      })
      await expect(repos.categories.delete('missing-id')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })

      const custom = await repos.categories.create({
        name: 'Side Project',
        color: '#a855f7',
        classification: 'productive',
      })
      const activity = await repos.activities.create({
        title: 'Prototype API',
        categoryId: custom.id,
        startedAt: 1_700_000_000_000,
        endedAt: 1_700_000_600_000,
        durationMs: 600_000,
        dateKey: '2026-12-18',
        entryType: 'manual',
      })
      const session = await repos.focusSessions.create({
        label: 'Deep build',
        categoryId: custom.id,
        mode: 'open',
        startedAt: 1_700_001_000_000,
        endedAt: 1_700_002_000_000,
        activeDurationMs: 1_000_000,
        dateKey: '2026-12-18',
        status: 'completed',
      })

      await expect(repos.categories.delete(custom.id)).rejects.toMatchObject({
        code: 'REFERENTIAL_INTEGRITY',
      })

      await repos.categories.delete(custom.id, { reassignToCategoryId: 'default-coding' })

      expect(await repos.categories.getById(custom.id)).toBeNull()
      expect((await repos.activities.getById(activity.id))?.categoryId).toBe('default-coding')
      expect((await repos.focusSessions.getById(session.id))?.categoryId).toBe('default-coding')
    })
  })

  describe('ActivityRepository & FocusSessionRepository', () => {
    it('supports CRUD, date queries, missing-record errors, and referential checks', async () => {
      await expect(
        repos.activities.create({
          title: 'Invalid category activity',
          categoryId: 'does-not-exist',
          startedAt: 1_000,
          endedAt: 2_000,
          durationMs: 1_000,
          dateKey: '2026-12-18',
          entryType: 'manual',
        }),
      ).rejects.toMatchObject({ code: 'REFERENTIAL_INTEGRITY' })

      const a1 = await repos.activities.create({
        title: 'Morning standup',
        categoryId: 'default-work',
        startedAt: 1_700_000_100_000,
        endedAt: 1_700_000_900_000,
        durationMs: 800_000,
        dateKey: '2026-12-18',
        entryType: 'manual',
      })
      const a2 = await repos.activities.create({
        title: 'Evening reading',
        categoryId: 'default-learning',
        startedAt: 1_700_090_000_000,
        endedAt: 1_700_091_800_000,
        durationMs: 1_800_000,
        dateKey: '2026-12-19',
        entryType: 'manual',
      })

      expect((await repos.activities.listByDateKey('2026-12-18')).map((a) => a.id)).toEqual([
        a1.id,
      ])
      expect(
        (await repos.activities.listByDateRange('2026-12-18', '2026-12-19')).map((a) => a.id),
      ).toEqual([a1.id, a2.id])

      const updated = await repos.activities.update(a1.id, { title: 'Team Sync' })
      expect(updated.title).toBe('Team Sync')

      await repos.activities.delete(a1.id)
      expect(await repos.activities.getById(a1.id)).toBeNull()

      await expect(repos.activities.update('missing-act', { title: 'Nope' })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      await expect(repos.activities.delete('missing-act')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      await expect(repos.focusSessions.delete('missing-fs')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
    })

    it('enforces single active timer invariant across activities and focus sessions', async () => {
      const activeActivity = await repos.activities.create({
        title: 'Feature work',
        categoryId: 'default-coding',
        startedAt: Date.now(),
        dateKey: '2026-12-18',
        status: 'running',
        entryType: 'timer',
      })

      expect((await repos.activities.getActive())?.id).toBe(activeActivity.id)

      await expect(
        repos.focusSessions.create({
          label: 'Conflicting focus',
          categoryId: 'default-work',
          mode: 'open',
          startedAt: Date.now(),
          dateKey: '2026-12-18',
          status: 'running',
        }),
      ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })

      await repos.activities.update(activeActivity.id, {
        status: 'completed',
        endedAt: activeActivity.startedAt + 60_000,
        durationMs: 60_000,
      })
      expect(await repos.activities.getActive()).toBeNull()

      const activeFocus = await repos.focusSessions.create({
        label: 'Focused coding',
        categoryId: 'default-coding',
        mode: 'countdown',
        targetDurationMs: 1_500_000,
        startedAt: Date.now(),
        dateKey: '2026-12-18',
        status: 'paused',
        pauseIntervals: [{ pausedAt: Date.now(), resumedAt: null }],
      })

      expect((await repos.focusSessions.getActive())?.id).toBe(activeFocus.id)

      await expect(
        repos.activities.create({
          title: 'Conflicting activity',
          categoryId: 'default-work',
          startedAt: Date.now(),
          dateKey: '2026-12-18',
          status: 'running',
          entryType: 'timer',
        }),
      ).rejects.toMatchObject({ code: 'ACTIVE_TIMER_CONFLICT' })
    })
  })

  describe('DailyGoalRepository & SettingsRepository', () => {
    it('manages template goals, date-scoped overrides, and settings updates', async () => {
      const template = await repos.dailyGoals.getTemplate()
      expect(template?.isTemplate).toBe(true)

      const updatedTemplate = await repos.dailyGoals.updateTemplate({
        productiveTargetMs: 10_800_000,
        focusTargetMs: 5_400_000,
      })
      expect(updatedTemplate.productiveTargetMs).toBe(10_800_000)

      expect((await repos.dailyGoals.getEffectiveForDate('2026-12-18'))?.id).toBe('default')

      await repos.dailyGoals.upsertForDate('2026-12-18', {
        productiveTargetMs: 7_200_000,
        focusTargetMs: 3_600_000,
      })
      expect((await repos.dailyGoals.getEffectiveForDate('2026-12-18'))?.productiveTargetMs).toBe(
        7_200_000,
      )

      await repos.dailyGoals.deleteForDate('2026-12-18')
      expect(await repos.dailyGoals.getByDateKey('2026-12-18')).toBeNull()
      await expect(repos.dailyGoals.deleteForDate('2026-12-18')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })

      const settings = await repos.settings.update({
        theme: 'light',
        timeFormat: '12h',
      })
      expect(settings.theme).toBe('light')
      expect(settings.timeFormat).toBe('12h')
    })
  })
})
