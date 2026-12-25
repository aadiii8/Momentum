import type { BrowserIntervalV1, DeviceState } from '../shared/tracking'

export { domainOf } from '../shared/domain-name'

export interface State {
  producerId: string
  enabled: boolean
  lastEnd: number
  active: {
    intervalId: string
    session: string
    domain: string
    startedAt: number
    verifiedAt: number
  } | null
}

export const idleSeconds = 60
// One minute between alarms plus tolerance for browser scheduling jitter.
export const alarmGrace = 15_000
export const maxGap = 60_000 + alarmGrace

export interface Evidence {
  device: DeviceState
  idleSeconds?: number
  /** A resume event or overdue alarm invalidates stale continuity. */
  gapBefore?: number
}

/** Only a short gap within the same browser session can extend an interval. */
export function transition(state: State, session: string, at: number, domain: string | null,
  enabled = state.enabled, evidence: Evidence = { device: 'active' }) {
  if (!Number.isSafeInteger(at) || at <= 0 || at > 8.64e15) throw new RangeError('Invalid time')
  const current = state.active
  const eligible = enabled && evidence.device === 'active' ? domain : null
  let lastEnd = state.lastEnd
  let completed: BrowserIntervalV1 | undefined
  if (current) {
    const continuous = session === current.session && at >= current.verifiedAt &&
      at - current.verifiedAt <= maxGap && evidence.device !== 'unknown' &&
      (evidence.gapBefore === undefined || current.verifiedAt >= evidence.gapBefore)
    if (continuous && current.domain === eligible) {
      return { state: { ...state, active: { ...current, verifiedAt: at } } }
    }
    // Idle is reported after the threshold. Lock is an immediate boundary.
    const boundary = continuous ? at : current.verifiedAt
    const endedAt = continuous && evidence.device === 'idle'
      ? Math.max(current.startedAt, Math.min(boundary, at - (evidence.idleSeconds ?? idleSeconds) * 1000))
      : boundary
    lastEnd = Math.max(lastEnd, endedAt)
    if (endedAt > current.startedAt) {
      completed = {
        version: 1, source: 'browser', producerId: state.producerId,
        intervalId: current.intervalId, domain: current.domain,
        startedAt: current.startedAt, endedAt, durationMs: endedAt - current.startedAt,
      }
    }
  }
  const active = eligible && at >= lastEnd
    ? { session, domain: eligible, intervalId: crypto.randomUUID(), startedAt: at, verifiedAt: at }
    : null
  return { state: { producerId: state.producerId, enabled, lastEnd, active }, completed }
}

export function dayStart(now: number) {
  return new Date(now).setHours(0, 0, 0, 0)
}

export function todayDuration(rows: BrowserIntervalV1[], state: State, now: number) {
  const start = dayStart(now)
  const slice = (from: number, to: number) => Math.max(0, Math.min(to, now) - Math.max(from, start))
  const live = state.active ? slice(state.active.startedAt, state.active.verifiedAt) : 0
  return rows.reduce((sum, row) => sum + slice(row.startedAt, row.endedAt), live)
}
