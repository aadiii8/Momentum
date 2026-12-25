import { trackingNow } from '@/domain/tracking-clock'
import { DEFAULT_SETTINGS_ID } from '@/domain/defaults'
import { MomentumDataError } from '@/domain/errors'
import type { AppSettings } from '@/domain/models'
import { validateSettingsRecord } from '@/domain/validation'
import type { SettingsRepository, UpdateSettingsInput } from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'

export class DexieSettingsRepository implements SettingsRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  async get(): Promise<AppSettings | null> {
    return runPersistenceOp(
      async () => (await this.db.settings.get(DEFAULT_SETTINGS_ID)) ?? null,
      'WRITE_FAILED',
      'Failed to fetch application settings',
    )
  }

  async update(patch: UpdateSettingsInput): Promise<AppSettings> {
    return runPersistenceOp(async () => {
      return this.db.transaction('rw', this.db.settings, async () => {
        const existing = await this.db.settings.get(DEFAULT_SETTINGS_ID)
        if (!existing) {
          throw new MomentumDataError(
            'NOT_FOUND',
            'Application settings have not been initialized.',
          )
        }

        const updated: AppSettings = {
          ...existing,
          theme: patch.theme ?? existing.theme,
          weekStartsOn: patch.weekStartsOn ?? existing.weekStartsOn,
          timeFormat: patch.timeFormat ?? existing.timeFormat,
          defaultFocusDurationMs: patch.defaultFocusDurationMs ?? existing.defaultFocusDurationMs,
          minSessionThresholdMs: patch.minSessionThresholdMs ?? existing.minSessionThresholdMs,
          updatedAt: trackingNow(),
        }
        validateSettingsRecord(updated)

        await this.db.settings.put(updated)
        return updated
      })
    }, 'WRITE_FAILED', 'Failed to update application settings')
  }
}
