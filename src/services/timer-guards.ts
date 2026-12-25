import { MomentumDataError } from '@/domain/errors'
import type { Activity, FocusSession } from '@/domain/models'
import type { ActivityRepository, FocusSessionRepository } from '@/repositories/contracts'

export interface RecoveredTimerState {
  activeActivity: Activity | null
  activeFocusSession: FocusSession | null
}

/** Serializes async timer mutations in FIFO order to prevent rapid-click races. */
export class SerializedTimerLock {
  private lockQueue: Promise<void> = Promise.resolve()

  run<T>(fn: () => Promise<T>): Promise<T> {
    const execution = this.lockQueue.then(fn, fn)
    this.lockQueue = execution.then(
      () => undefined,
      () => undefined,
    )
    return execution
  }
}

export async function recoverActiveTimers(
  activities: ActivityRepository,
  focusSessions: FocusSessionRepository,
): Promise<RecoveredTimerState> {
  const [activeActivity, activeFocusSession] = await Promise.all([
    activities.getActive(),
    focusSessions.getActive(),
  ])
  return { activeActivity, activeFocusSession }
}

export async function assertNoActiveTimerAnywhere(
  activities: ActivityRepository,
  focusSessions: FocusSessionRepository,
): Promise<void> {
  const { activeActivity, activeFocusSession } = await recoverActiveTimers(
    activities,
    focusSessions,
  )

  if (activeActivity) {
    throw new MomentumDataError(
      'ACTIVE_TIMER_CONFLICT',
      `An activity timer ("${activeActivity.title}") is already ${activeActivity.status}. Stop it before starting another timer.`,
    )
  }

  if (activeFocusSession) {
    throw new MomentumDataError(
      'ACTIVE_TIMER_CONFLICT',
      `A focus session ("${activeFocusSession.label}") is already ${activeFocusSession.status}. Stop it before starting another timer.`,
    )
  }
}
