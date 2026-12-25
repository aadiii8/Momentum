import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBackupEnvelope } from '@/domain/backup'
import { exportMomentumBackup, resetMomentumData, restoreMomentumBackup } from '@/services/backup-service'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('DexieDataManagementRepository', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('reports accurate counts and round-trips exported data identically', async () => {
    harness = await createTestHarness('data_mgmt_roundtrip')

    const customCat = await harness.repos.categories.create({
      name: 'Research',
      classification: 'productive',
      color: '#14b8a6',
    })
    await harness.repos.activities.create({
      title: 'Read paper',
      notes: 'Offline-first notes',
      categoryId: customCat.id,
      startedAt: 1797600000000,
      endedAt: 1797601800000,
      durationMs: 1800_000,
      pauseIntervals: [{ pausedAt: 1797600600000, resumedAt: 1797600900000 }],
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'timer',
    })
    await harness.repos.focusSessions.create({
      label: 'Deep Research',
      categoryId: customCat.id,
      mode: 'countdown',
      targetDurationMs: 1500_000,
      startedAt: 1797602000000,
      endedAt: 1797603500000,
      activeDurationMs: 1500_000,
      dateKey: '2026-12-18',
      status: 'completed',
    })
    await harness.repos.dailyGoals.upsertForDate('2026-12-18', {
      productiveTargetMs: 18_000_000,
      focusTargetMs: 9_000_000,
    })
    await harness.repos.settings.update({ timeFormat: '12h', weekStartsOn: 0 })

    const beforeSummary = await harness.repos.dataManagement.getSummary()
    expect(beforeSummary.activitiesCount).toBe(1)
    expect(beforeSummary.focusSessionsCount).toBe(1)
    expect(beforeSummary.dailyGoalsCount).toBe(2)

    const exported = await exportMomentumBackup(harness.repos.dataManagement, 1797604000000)

    // Mutate local state completely before restoring.
    await resetMomentumData(harness.repos.dataManagement)
    const afterResetSummary = await harness.repos.dataManagement.getSummary()
    expect(afterResetSummary.activitiesCount).toBe(0)
    expect(afterResetSummary.focusSessionsCount).toBe(0)
    expect(afterResetSummary.dailyGoalsCount).toBe(1)

    await restoreMomentumBackup(harness.repos.dataManagement, exported.envelope)
    const reExported = await harness.repos.dataManagement.exportAll()

    expect(reExported).toEqual(exported.envelope.data)
  })

  it('leaves existing data completely untouched when restore fails validation or aborts mid-transaction', async () => {
    harness = await createTestHarness('data_mgmt_rollback')

    await harness.repos.activities.create({
      title: 'Original activity',
      categoryId: 'default-coding',
      startedAt: 1797600000000,
      endedAt: 1797601200000,
      durationMs: 1200_000,
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'manual',
    })

    const originalSnapshot = await harness.repos.dataManagement.exportAll()

    // 1. Validation failure (broken FK) before write transaction opens.
    const invalidData = structuredClone(originalSnapshot)
    invalidData.activities[0]!.categoryId = 'missing-category'
    await expect(
      restoreMomentumBackup(harness.repos.dataManagement, createBackupEnvelope(invalidData)),
    ).rejects.toThrow(/missing category/i)

    expect(await harness.repos.dataManagement.exportAll()).toEqual(originalSnapshot)

    // 2. Simulated write failure inside Dexie rw transaction -> must roll back clears too.
    const validReplacement = structuredClone(originalSnapshot)
    validReplacement.activities = []
    vi.spyOn(harness.db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('Disk quota exceeded'))

    await expect(
      restoreMomentumBackup(harness.repos.dataManagement, createBackupEnvelope(validReplacement)),
    ).rejects.toThrow(/Failed to restore backup atomically/i)

    const afterRollback = await harness.repos.dataManagement.exportAll()
    expect(afterRollback).toEqual(originalSnapshot)
  })

  it('resetAll clears custom records and re-seeds default categories, template goal, and settings', async () => {
    harness = await createTestHarness('data_mgmt_reset')

    await harness.repos.categories.create({
      name: 'Side Project',
      classification: 'productive',
      color: '#f59e0b',
    })
    await harness.repos.activities.create({
      title: 'Prototype',
      categoryId: 'default-coding',
      startedAt: 1797600000000,
      endedAt: 1797601200000,
      durationMs: 1200_000,
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'manual',
    })

    await resetMomentumData(harness.repos.dataManagement)

    const summary = await harness.repos.dataManagement.getSummary()
    expect(summary.categoriesCount).toBe(6)
    expect(summary.activitiesCount).toBe(0)
    expect(summary.focusSessionsCount).toBe(0)
    expect(summary.dailyGoalsCount).toBe(1)
    expect(summary.settingsCount).toBe(1)

    const settings = await harness.repos.settings.get()
    expect(settings?.timeFormat).toBe('12h')
  })
})
