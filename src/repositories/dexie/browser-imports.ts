import type { WebsiteVisit } from '@/domain/website-report'
import Dexie, { liveQuery, type Table } from 'dexie'
import { batchSchema, type Batch } from '../../../extensions/browser/shared/sync'
import type { BrowserIntervalV1 } from '../../../extensions/browser/shared/tracking'
import { cutoff } from '../../../extensions/browser/shared/privacy'
import type { BrowserImports, BrowserRetention, WebsiteChange } from '../contracts'

type Key = [string, string, string]
type Receipt = Pick<BrowserIntervalV1, 'source' | 'producerId' | 'intervalId'> & { receivedAt: number }

// Reserved metadata key outside the validated browser/UUID/UUID receipt namespace.
const policyKey: Key = ['preferences', 'websites', 'v1']
type Policy = { days: BrowserRetention; mappings: Record<string, string> }

export class BrowserImportRepository extends Dexie implements BrowserImports {
  intervals!: Table<BrowserIntervalV1, Key>
  receipts!: Table<Receipt, Key>

  constructor(name = 'momentum_browser_imports') {
    super(name)
    const key = '[source+producerId+intervalId]'
    this.version(1).stores({ intervals: key + ', startedAt', receipts: key })
  }

  private async policy(): Promise<Policy> {
    return await this.table<Policy, Key>('receipts').get(policyKey) ?? { days: 0, mappings: {} }
  }

  watchVisits(start: number, end: number, next: (rows: WebsiteVisit[]) => void, error: () => void) {
    const subscription = liveQuery(() => this.transaction('r', this.intervals, this.receipts, async () => {
      const { days, mappings } = await this.policy()
      const after = Math.max(start, cutoff(days))
      // No fixed lookback. An earlier start can overlap even a multi-day range.
      const rows = await this.intervals.where('startedAt').below(end)
        .filter(row => row.endedAt > after).toArray()
      return rows.map(({ domain, startedAt, endedAt }) =>
        ({ domain, startedAt, endedAt, projectId: mappings[domain] }))
    })).subscribe({ next, error })
    return () => subscription.unsubscribe()
  }

  async expire() {
    if ((await this.policy()).days) await this.websites()
  }

  websites(change?: WebsiteChange) {
    return this.transaction('rw', this.intervals, this.receipts, async () => {
      const policy = await this.policy()
      const days = change?.action === 'retain' ? change.days : policy.days
      const boundary = cutoff(days)
      if (change?.action === 'delete') {
        const domain = change.domain
        if (domain === undefined) await this.intervals.clear()
        else await this.intervals.filter(row => row.domain === domain).delete()
      }
      if (days) {
        await this.intervals.where('startedAt').below(boundary)
          .filter(row => row.endedAt <= boundary).delete()
      }
      const domains = new Set<string>()
      await this.intervals.each(row => { domains.add(row.domain) })
      const mappings = policy.mappings
      const stale = Object.keys(mappings).filter(domain => !domains.has(domain))
      for (const domain of stale) delete mappings[domain]
      if (change?.action === 'map' && domains.has(change.domain)) {
        if (change.projectId) mappings[change.domain] = change.projectId
        else delete mappings[change.domain]
      }
      if (change || stale.length) {
        const [source, producerId, intervalId] = policyKey
        await this.table('receipts').put({ source, producerId, intervalId, days, mappings })
      }
      return { days, sites: [...domains].sort().map(domain => ({ domain, projectId: mappings[domain] ?? '' })) }
    })
  }

  async commit(batch: Batch) {
    const { rows } = batchSchema.parse(batch)
    return this.transaction('rw', this.intervals, this.receipts, async () => {
      const keys: Key[] = rows.map(r => [r.source, r.producerId, r.intervalId])
      const prior = await this.intervals.bulkGet(keys)
      const seen = await this.receipts.bulkGet(keys)
      const fresh = rows.filter((row, i) => {
        const saved = prior[i]
        if (saved && (row.domain !== saved.domain || row.startedAt !== saved.startedAt ||
            row.endedAt !== saved.endedAt || row.durationMs !== saved.durationMs ||
            row.version !== saved.version)) throw new Error('Conflicting browser record')
        // A retained receipt also prevents resurrection after deletion or expiry.
        return !saved && !seen[i]
      })
      const boundary = cutoff((await this.policy()).days)
      const retained = fresh.filter(row => row.endedAt > boundary)
      await this.intervals.bulkAdd(retained)
      await this.receipts.bulkAdd(fresh.map(({ source, producerId, intervalId }) =>
        ({ source, producerId, intervalId, receivedAt: Date.now() })))
      return retained.length
    })
  }
}
