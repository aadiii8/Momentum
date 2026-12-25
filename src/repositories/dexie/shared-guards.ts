import { MomentumDataError } from '@/domain/errors'
import type { Activity, FocusSession } from '@/domain/models'
import type { MomentumDatabase } from '@/repositories/dexie/database'

const ACTIVE_STATUSES = ['running', 'paused'] as const

export async function assertCategoryExists(db: MomentumDatabase, categoryId: string): Promise<void> {
  const category = await db.categories.get(categoryId)
  if (!category) {
    throw new MomentumDataError(
      'REFERENTIAL_INTEGRITY',
      `Referenced category "${categoryId}" does not exist.`,
    )
  }
}

export async function findActiveActivity(db: MomentumDatabase): Promise<Activity | null> {
  const match = await db.activities.where('status').anyOf([...ACTIVE_STATUSES]).first()
  return match ?? null
}

export async function findActiveFocusSession(db: MomentumDatabase): Promise<FocusSession | null> {
  const match = await db.focusSessions.where('status').anyOf([...ACTIVE_STATUSES]).first()
  return match ?? null
}

export async function assertNoActiveTimerConflict(
  db: MomentumDatabase,
  excludeRecordId?: string,
): Promise<void> {
  const [activeActivity, activeSession] = await Promise.all([
    findActiveActivity(db),
    findActiveFocusSession(db),
  ])

  if (activeActivity && activeActivity.id !== excludeRecordId) {
    throw new MomentumDataError(
      'ACTIVE_TIMER_CONFLICT',
      `Cannot activate timer: activity "${activeActivity.id}" is already ${activeActivity.status}.`,
    )
  }

  if (activeSession && activeSession.id !== excludeRecordId) {
    throw new MomentumDataError(
      'ACTIVE_TIMER_CONFLICT',
      `Cannot activate timer: focus session "${activeSession.id}" is already ${activeSession.status}.`,
    )
  }
}
