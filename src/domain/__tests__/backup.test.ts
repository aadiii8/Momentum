import { describe, expect, it } from 'vitest'
import {
  BACKUP_APP_ID,
  BACKUP_EXPORT_VERSION,
  createBackupEnvelope,
  formatBackupFilename,
  parseAndValidateBackupJson,
  type MomentumBackupData,
} from '@/domain/backup'
import { DEFAULT_GOAL_ID, DEFAULT_SETTINGS_ID } from '@/domain/defaults'

function buildValidBackupData(): MomentumBackupData {
  const now = 1797600000000
  return {
    categories: [
      {
        id: 'default-coding',
        name: 'Coding',
        nameNormalized: 'coding',
        color: '#3b82f6',
        classification: 'productive',
        isDefault: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'custom-notes',
        name: 'Notes',
        nameNormalized: 'notes',
        color: '#10b981',
        classification: 'neutral',
        isDefault: false,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
    activities: [
      {
        id: 'act-1',
        title: 'Write tests',
        notes: 'Backup coverage',
        categoryId: 'default-coding',
        startedAt: now - 3600_000,
        endedAt: now - 1800_000,
        pauseIntervals: [{ pausedAt: now - 3000_000, resumedAt: now - 2700_000 }],
        durationMs: 1500_000,
        dateKey: '2026-12-18',
        timezone: 'UTC',
        status: 'completed',
        entryType: 'timer',
        createdAt: now - 3600_000,
        updatedAt: now - 1800_000,
      },
    ],
    focusSessions: [
      {
        id: 'foc-1',
        label: 'Deep Work',
        categoryId: 'default-coding',
        mode: 'countdown',
        targetDurationMs: 1500_000,
        startedAt: now - 7200_000,
        endedAt: now - 5700_000,
        pauseIntervals: [],
        activeDurationMs: 1500_000,
        dateKey: '2026-12-18',
        timezone: 'UTC',
        status: 'completed',
        notes: null,
        createdAt: now - 7200_000,
        updatedAt: now - 5700_000,
      },
    ],
    dailyGoals: [
      {
        id: DEFAULT_GOAL_ID,
        dateKey: null,
        productiveTargetMs: 14_400_000,
        focusTargetMs: 7_200_000,
        isTemplate: true,
        updatedAt: now,
      },
    ],
    settings: [
      {
        id: DEFAULT_SETTINGS_ID,
        theme: 'dark',
        weekStartsOn: 1,
        timeFormat: '24h',
        defaultFocusDurationMs: 1500_000,
        minSessionThresholdMs: 60_000,
        seededAt: now,
        updatedAt: now,
      },
    ],
  }
}

describe('backup domain validation', () => {
  it('builds a versioned export envelope and validates preview metadata', () => {
    const fixedNow = 1797600000000
    const envelope = createBackupEnvelope(buildValidBackupData(), fixedNow)

    expect(envelope.app).toBe(BACKUP_APP_ID)
    expect(envelope.exportVersion).toBe(BACKUP_EXPORT_VERSION)
    expect(envelope.exportedAt).toBe(new Date(fixedNow).toISOString())
    expect(formatBackupFilename('2026-12-18')).toBe('momentum-backup-2026-12-18.json')

    const parsed = parseAndValidateBackupJson(JSON.stringify(envelope))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.preview).toEqual({
        exportVersion: 1,
        exportedAt: new Date(fixedNow).toISOString(),
        categoriesCount: 2,
        activitiesCount: 1,
        focusSessionsCount: 1,
        dailyGoalsCount: 1,
        settingsCount: 1,
        hasActiveTimer: false,
      })
    }
  })

  it('rejects malformed JSON and unsupported backup versions', () => {
    const badJson = parseAndValidateBackupJson('{not json')
    expect(badJson.ok).toBe(false)
    if (!badJson.ok) {
      expect(badJson.error).toMatch(/not valid JSON/i)
    }

    const wrongApp = parseAndValidateBackupJson(
      JSON.stringify({ app: 'other-app', exportVersion: 1, exportedAt: new Date().toISOString(), data: {} }),
    )
    expect(wrongApp.ok).toBe(false)

    const futureVersion = parseAndValidateBackupJson(
      JSON.stringify({
        ...createBackupEnvelope(buildValidBackupData()),
        exportVersion: 99,
      }),
    )
    expect(futureVersion.ok).toBe(false)
    if (!futureVersion.ok) {
      expect(futureVersion.error).toMatch(/Unsupported backup version/i)
    }
  })

  it('rejects duplicate IDs and duplicate normalized category names', () => {
    const data = buildValidBackupData()
    data.activities.push({ ...data.activities[0]! })
    const dupId = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(data)))
    expect(dupId.ok).toBe(false)
    if (!dupId.ok) {
      expect(dupId.error).toMatch(/duplicate ID/i)
    }

    const catDupData = buildValidBackupData()
    catDupData.categories.push({
      ...catDupData.categories[1]!,
      id: 'custom-notes-2',
      name: '  notes ',
      nameNormalized: 'notes',
    })
    const dupName = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(catDupData)))
    expect(dupName.ok).toBe(false)
    if (!dupName.ok) {
      expect(dupName.error).toMatch(/duplicate category name/i)
    }
  })

  it('rejects invalid category references and multiple active timers', () => {
    const brokenFk = buildValidBackupData()
    brokenFk.activities[0]!.categoryId = 'does-not-exist'
    const fkResult = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(brokenFk)))
    expect(fkResult.ok).toBe(false)
    if (!fkResult.ok) {
      expect(fkResult.error).toMatch(/missing category/i)
    }

    const multiActive = buildValidBackupData()
    multiActive.activities[0] = {
      ...multiActive.activities[0]!,
      status: 'running',
      endedAt: null,
    }
    multiActive.focusSessions[0] = {
      ...multiActive.focusSessions[0]!,
      status: 'paused',
      endedAt: null,
    }
    const timerResult = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(multiActive)))
    expect(timerResult.ok).toBe(false)
    if (!timerResult.ok) {
      expect(timerResult.error).toMatch(/multiple active timers/i)
    }
  })

  it('rejects invalid pause bounds and missing required singleton records', () => {
    const badPause = buildValidBackupData()
    badPause.activities[0]!.pauseIntervals = [
      { pausedAt: badPause.activities[0]!.startedAt - 10_000, resumedAt: badPause.activities[0]!.startedAt },
    ]
    const pauseResult = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(badPause)))
    expect(pauseResult.ok).toBe(false)
    if (!pauseResult.ok) {
      expect(pauseResult.error).toMatch(/cannot precede startedAt/i)
    }

    const noSettings = buildValidBackupData()
    noSettings.settings = []
    const settingsResult = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(noSettings)))
    expect(settingsResult.ok).toBe(false)
    if (!settingsResult.ok) {
      expect(settingsResult.error).toMatch(/default settings/i)
    }

    const noTemplate = buildValidBackupData()
    noTemplate.dailyGoals = []
    const templateResult = parseAndValidateBackupJson(JSON.stringify(createBackupEnvelope(noTemplate)))
    expect(templateResult.ok).toBe(false)
    if (!templateResult.ok) {
      expect(templateResult.error).toMatch(/default daily goal template/i)
    }
  })
})
