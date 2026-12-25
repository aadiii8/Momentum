import { batchSchema, batchSize, type Batch } from '../shared/sync'
import type { BrowserRepository, Cursor } from './repository'

// Finalized rows have strictly increasing end times. Keep the original records for
// popup totals and advance only past an exact, committed prefix of the queue.
export class Delivery {
  constructor(private db: BrowserRepository) {}

  private async pending() {
    return (await this.db.pending()).limit(batchSize).toArray()
  }

  pull(): Promise<Batch | null> {
    return this.db.transaction('rw', this.db.state, this.db.intervals, async () => {
      await this.db.prune()
      const rows = await this.pending()
      if (!rows.length) return null
      return batchSchema.parse({ version: 1, status: 'batch', receipt: crypto.randomUUID(), rows })
    })
  }

  ack(receipt: string, ids: string[]) {
    return this.db.transaction('rw', this.db.state, this.db.intervals, async () => {
      const metadata = this.db.table<Cursor>('state')
      const last = await metadata.get('delivery')
      if (last?.receipt === receipt) return true
      const pending = await this.pending()
      const intervalId = ids.at(-1)
      if (!intervalId || ids.some((id, i) => pending[i]?.intervalId !== id)) return false
      await metadata.put({ intervalId, receipt, endedAt: pending[ids.length - 1]!.endedAt }, 'delivery')
      this.db.invalidateTotals()
      return true
    })
  }
}
