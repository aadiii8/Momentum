import Dexie, { type Table } from 'dexie'
import type { BrowserIntervalV1, Snapshot } from '../shared/tracking'
import { cutoff, type Privacy, type Change } from '../shared/privacy'
import { domainOf } from '../shared/domain-name'
import { dayStart, todayDuration, transition, type Evidence, type State } from './domain'

export interface Cursor { intervalId: string; receipt: string; endedAt?: number }

export class BrowserRepository extends Dexie {
  intervals!: Table<BrowserIntervalV1, string>
  state!: Table<State, string>

  // No domains or rows in memory between ticks. Completed visits are immutable.
  private completed?: { day: number; lastEnd: number; ms: number; backlogFull: boolean; enabled: boolean }

  invalidateTotals() {
    this.completed = undefined
  }

  constructor(name = 'momentum_browser', private readonly maxPending = 50_000) {
    super(name)
    this.version(1).stores({ state: '', intervals: 'intervalId, endedAt' })
  }

  async enabled() {
    return (await this.state.get('tracker'))?.enabled ?? false
  }

  async pending() {
    const cursor = await this.table<Cursor>('state').get('delivery')
    if (!cursor) return this.intervals.orderBy('endedAt')
    if (cursor.endedAt !== undefined) return this.intervals.where('endedAt').above(cursor.endedAt)
    const last = await this.intervals.get(cursor.intervalId)
    if (!last) throw new Error('Missing delivery checkpoint')
    return this.intervals.where('endedAt').above(last.endedAt)
  }

  // The native clock remains valid through a temporary disconnect.
  private origin?: number
  waitForNativeClock = false

  syncClock(at: number) {
    if (Number.isSafeInteger(at) && at > 0 &&
        (this.origin === undefined || Math.abs(this.now() - at) > 1000)) {
      this.origin = at - performance.now()
    }
  }

  now() {
    return this.origin === undefined ? Date.now() : Math.floor(this.origin + performance.now())
  }

  private desktopEnd = 0

  desktopCommitted(through: number) {
    if (this.desktopEnd !== through) {
      this.desktopEnd = through
      this.invalidateTotals()
    }
  }

  private async atCapacity() {
    // Either durable destination frees queue space. Keep separate delivery cursors.
    if (this.desktopEnd > 0 &&
        await this.intervals.where('endedAt').above(this.desktopEnd).count() < this.maxPending) return false
    return await (await this.pending()).count() >= this.maxPending
  }

  async privacy(): Promise<Privacy> {
    return await this.table<Privacy>('state').get('privacy') ?? { excluded: [], days: 0 }
  }

  // Upgrade legacy delivery metadata before removing a possible checkpoint row.
  private async preserveCursor() {
    const store = this.table<Cursor>('state')
    const cursor = await store.get('delivery')
    if (!cursor || cursor.endedAt !== undefined) return
    const last = await this.intervals.get(cursor.intervalId)
    if (!last) throw Error('Missing delivery checkpoint')
    await store.put({ ...cursor, endedAt: last.endedAt }, 'delivery')
  }

  async prune() {
    if (this.waitForNativeClock && this.origin === undefined) return
    const { days } = await this.privacy()
    if (days) {
      await this.preserveCursor()
      const removed = await this.intervals.where('endedAt').belowOrEqual(cutoff(days, this.now())).delete()
      if (removed) this.invalidateTotals()
    }
  }

  configure(change?: Change) {
    return this.transaction('rw', this.state, this.intervals, async () => {
      const policy = await this.privacy()
      if (change) {
        if (change.action === 'retain') {
          cutoff(change.days, this.now())
          policy.days = change.days
        } else if (change.action === 'allow') {
          policy.excluded = policy.excluded.filter(d => d !== change.domain)
        } else if (change.action === 'exclude' || change.action === 'erase') {
          const domain = change.action === 'exclude' ? change.domain : null
          if (change.action === 'exclude') {
            if (!domain || typeof domain !== 'string' || domainOf('https://' + domain) !== domain)
              throw Error('Enter a registrable domain')
            if (!policy.excluded.includes(domain)) policy.excluded.push(domain)
          }
          await this.preserveCursor()
          const tracker = await this.state.get('tracker')
          if (tracker && (!domain || tracker.active?.domain === domain)) {
            await this.state.put({ ...tracker, enabled: domain ? tracker.enabled : false, active: null }, 'tracker')
          }
          if (domain) await this.intervals.filter(row => row.domain === domain).delete()
          else await this.intervals.clear()
          this.invalidateTotals()
        } else throw Error('Unknown privacy action')
        await this.table<Privacy>('state').put(policy, 'privacy')
      }
      await this.prune()
      return policy
    })
  }

  apply(session: string, at: number, domain: string | null, enabled?: boolean, evidence?: Evidence) {
    return this.transaction('rw', this.state, this.intervals, async () => {
      const saved = await this.state.get('tracker')
      const previous = saved ?? {
        producerId: crypto.randomUUID(), enabled: false, lastEnd: 0, active: null,
      }
      const policy = await this.privacy()
      if (domain && policy.excluded.includes(domain)) domain = null
      const result = transition(previous, session, at, domain, enabled, evidence)
      if (saved && !saved.enabled && !saved.active && enabled === undefined) return saved
      if (result.completed && (this.waitForNativeClock && this.origin === undefined || result.completed.endedAt > cutoff(policy.days, this.now()))) {
        await this.intervals.add(result.completed)
      }
      // Reserve space only on a new start. Never discard an interval to make room.
      if (result.state.active && previous.active?.intervalId !== result.state.active.intervalId &&
          await this.atCapacity()) {
        result.state.active = null
        result.state.enabled = false
      }
      await this.state.put(result.state, 'tracker')
      return result.state
    })
  }

  async snapshot(state: State, now: number, device: Snapshot['device']): Promise<Snapshot> {
    const day = dayStart(now)
    // The worker is the only writer. Appends advance lastEnd. Erasure, expiry and
    // delivery invalidate inside their transactions. Never use this cache for admission.
    const { ms, backlogFull } = await this.transaction('r', this.state, this.intervals, async () => {
      const cached = this.completed
      if (cached && cached.day === day && cached.enabled === state.enabled &&
          cached.lastEnd === state.lastEnd && now >= state.lastEnd) return cached
      const rows = await this.intervals.where('endedAt').above(day).toArray()
      const totals = {
        day, lastEnd: state.lastEnd, enabled: state.enabled,
        ms: todayDuration(rows, { ...state, active: null }, now),
        backlogFull: !state.enabled && await this.atCapacity(),
      }
      this.completed = now >= state.lastEnd ? totals : undefined
      return totals
    })
    return {
      device,
      backlogFull,
      enabled: state.enabled,
      domain: state.active?.domain ?? null,
      sessionMs: state.active ? state.active.verifiedAt - state.active.startedAt : 0,
      todayMs: ms + todayDuration([], state, now),
    }
  }
}
