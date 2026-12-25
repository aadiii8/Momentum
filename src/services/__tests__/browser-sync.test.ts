import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserImportRepository } from '@/repositories/dexie/browser-imports'
import { BrowserSync } from '../browser-sync'
import type { Batch, Request } from '../../../extensions/browser/shared/sync'

const row = { source: 'browser', version: 1, intervalId: crypto.randomUUID(),
  producerId: crypto.randomUUID(), domain: 'github.com', startedAt: 1000, endedAt: 2000,
  durationMs: 1000 } as const
const batch: Batch = { version: 1, status: 'batch', receipt: crypto.randomUUID(), rows: [row] }
let db: BrowserImportRepository

beforeEach(() => {
  db = new BrowserImportRepository(crypto.randomUUID())
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('deduplicates concurrent imports and rejects conflicting replays', async () => {
  expect((await Promise.all([db.commit(batch), db.commit(batch)])).sort()).toEqual([0, 1])
  await expect(db.commit({ ...batch, rows: [{ ...row, domain: 'leetcode.com' }] })).rejects.toThrow()
  expect(await db.intervals.toArray()).toEqual([row])
  expect(await db.receipts.count()).toBe(1)
})

it.each([{ domain: 'https://github.com/private' }, { domain: 'localhost' },
  { domain: 'www.github.com' }, { durationMs: -1 }, { endedAt: 900 },
  { title: 'secret' }, { source: 'manual' }])('rejects invalid interval %o', async fields => {
  await expect(db.commit({ ...batch, rows: [{ ...row, ...fields }] } as Batch)).rejects.toThrow()
  expect(await db.intervals.count()).toBe(0)
})

it('rolls back both stores if receipt persistence fails', async () => {
  vi.spyOn(db.receipts, 'bulkAdd').mockImplementationOnce(() => { throw Error('interrupted') })
  await expect(db.commit(batch)).rejects.toThrow('interrupted')
  expect(await db.intervals.count()).toBe(0)
  expect(await db.receipts.count()).toBe(0)
  expect(await db.commit(batch)).toBe(1)
})

it('sends no acknowledgement on failed import and safely retries a lost acknowledgement', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const commands: string[] = []
  let written = false
  let lost = true
  const commit = vi.fn(async () => {
    if (commands.length === 2) throw new Error('abort')
    if (written) return 0
    written = true
    return 1
  })
  const send = async (_id: string, msg: Request) => {
    commands.push(msg.op)
    if (msg.op === 'pair') return { version: 1, status: 'pending' }
    if (msg.op === 'ack') {
      expect(written).toBe(true)
      if (lost) { lost = false; throw new Error('lost') }
      return { version: 1, status: 'acked' }
    }
    return batch
  }
  const client = new BrowserSync({ commit }, send)
  client.start('a'.repeat(32))
  await vi.advanceTimersByTimeAsync(2001)
  expect(commands).toEqual(['pair', 'pull'])
  await vi.advanceTimersByTimeAsync(6000)
  expect(commands).toEqual(['pair', 'pull', 'pull', 'ack', 'pull', 'ack'])
  expect(client.snapshot().message).toContain('1 imported')
  client.disconnect()
  await vi.advanceTimersByTimeAsync(60000)
  expect(commands.at(-1)).toBe('disconnect')
})

it('keeps project mappings separate and forgets only the chosen website across replay', async () => {
  const second = { ...row, intervalId: crypto.randomUUID(), domain: 'example.org', startedAt: 2000, endedAt: 3000 }
  const data = { ...batch, rows: [row, second] }
  await db.commit(data)
  await db.websites({ action: 'map', domain: row.domain, projectId: 'work' })
  expect((await db.websites()).sites).toContainEqual({ domain: row.domain, projectId: 'work' })
  expect(await db.intervals.toArray()).toContainEqual(row)
  await db.websites({ action: 'delete', domain: row.domain })
  expect(await db.commit(data)).toBe(0)
  expect(await db.intervals.toArray()).toEqual([second])
  await db.websites({ action: 'delete' })
  expect(await db.commit(data)).toBe(0)
  expect((await db.websites()).sites).toEqual([])
  await db.commit({ ...batch, rows: [{ ...row, intervalId: crypto.randomUUID() }] })
  expect((await db.websites()).sites).toEqual([{ domain: row.domain, projectId: '' }])
})

it('expires by end time and remembers expired deliveries after retention is relaxed', async () => {
  const boundary = row.endedAt + 7 * 86400000
  const clock = vi.spyOn(Date, 'now').mockReturnValue(boundary - 1)
  await db.commit(batch)
  expect((await db.websites({ action: 'retain', days: 7 })).sites).toHaveLength(1)
  clock.mockReturnValue(boundary)
  await db.expire()
  expect(await db.intervals.count()).toBe(0)
  const late = { ...batch, rows: [{ ...row, intervalId: crypto.randomUUID() }] }
  expect(await db.commit(late)).toBe(0)
  await db.websites({ action: 'retain', days: 0 })
  expect(await db.commit(late)).toBe(0)
})
