import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { coordinator } from '../src/coordinator'
import { bridge } from '../src/bridge'
import { BrowserRepository } from '../src/repository'
import { Delivery } from '../src/delivery'
import { appOrigin, approvalMs, batchSize, sessionMs } from '../shared/sync'

const tab = { id: 4, active: true, incognito: false, url: appOrigin + '/settings' }
const sender = { frameId: 0, documentId: 'document', url: tab.url, origin: appOrigin,
  tab: tab as chrome.tabs.Tab }
const base = { version: 1, token: crypto.randomUUID() }
const pull = { ...base, op: 'pull' }
const pair = { ...base, op: 'pair' }
let db: BrowserRepository
let channel: ReturnType<typeof bridge>
let now = Date.now()

beforeEach(async () => {
  const data: Record<string, unknown> = {}
  vi.stubGlobal('chrome', {
    storage: { session: {
      get: async () => structuredClone(data),
      set: async (values: object) => Object.assign(data, structuredClone(values)),
      remove: async (key: string) => { delete data[key] },
    } },
    tabs: { query: async () => [tab] },
  })
  db = new BrowserRepository(crypto.randomUUID())
  channel = bridge(new Delivery(db))
  await db.apply('a', now, 'github.com', true)
  await db.apply('a', now + 1000, null)
  vi.spyOn(Date, 'now').mockImplementation(() => now)
})

afterEach(() => {
  db.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function connect() {
  expect((await channel.external(pair, sender)).status).toBe('pending')
  expect((await channel.external(pull, sender)).status).toBe('pending')
  expect(await channel.internal('approve')).toBe('connected')
}

it.each([
  { origin: 'http://localhost:5173' }, { url: 'http://localhost:4173.evil.example/' },
  { url: 'http://localhost:4174/settings' }, { frameId: 1 }, { id: 'extension' },
  { documentId: undefined }, { tab: { ...tab, incognito: true } }, { url: 'invalid' },
])('rejects unauthorized sender %o', async fields => {
  const from = { ...sender, ...fields } as chrome.runtime.MessageSender
  expect((await channel.external(pair, from)).status).toBe('denied')
  expect(await channel.internal('pairStatus')).toBe('none')
})

it('requires approval and binds the session to one tab, document and token', async () => {
  await connect()
  for (const from of [{ ...sender, documentId: 'reload' },
    { ...sender, tab: { ...sender.tab, id: 9 } as chrome.tabs.Tab }]) {
    expect((await channel.external(pull, from)).status).toBe('denied')
  }
  for (const invalid of [{ ...pull, token: crypto.randomUUID() }, { ...pull, extra: 1 },
    { ...pull, op: 'delete' }, { ...pull, version: 2 }, { ...pull, data: 'x'.repeat(600) }]) {
    expect((await channel.external(invalid, sender)).status).toBe('denied')
  }
  expect((await channel.external(pull, sender)).status).toBe('batch')
  await channel.internal('revoke')
  expect((await channel.external(pull, sender)).status).toBe('denied')
})

it('expires pending and approved sessions', async () => {
  await channel.external(pair, sender)
  now += approvalMs
  expect(await channel.internal('approve')).toBe('none')
  await connect()
  now += sessionMs
  expect((await channel.external(pull, sender)).status).toBe('denied')
})

it('replays a lost batch, rejects stale receipts and acknowledges only the offered records', async () => {
  await connect()
  const first = await channel.external(pull, sender)
  if (first.status !== 'batch') throw Error()
  const ack = { ...base, op: 'ack', receipt: first.receipt }
  now += 61_000
  expect((await channel.external(ack, sender)).status).toBe('denied')
  channel = bridge(new Delivery(db))
  const again = await channel.external(pull, sender)
  if (again.status !== 'batch') throw Error()
  expect(again.rows).toEqual(first.rows)
  await db.apply('a', now, 'youtube.com')
  await db.apply('a', now + 1000, null)
  expect((await channel.external(ack, sender)).status).toBe('denied')
  const accepted = { ...ack, receipt: again.receipt }
  expect((await channel.external(accepted, sender)).status).toBe('acked')
  expect((await channel.external(accepted, sender)).status).toBe('acked')
  expect(await channel.external(pull, sender)).toMatchObject({ rows: [{ domain: 'youtube.com' }] })
  expect(await db.intervals.count()).toBe(2)
})

it('pauses at capacity and preserves queued records until an explicit restart after delivery', async () => {
  db.close()
  db = new BrowserRepository(db.name, 1)
  const blocked = await db.apply('a', now + 2000, 'example.com')
  expect(await db.snapshot(blocked, now + 2000, 'active')).toMatchObject({
    enabled: false, backlogFull: true, domain: null,
  })
  const delivery = new Delivery(db)
  const batch = (await delivery.pull())!
  await delivery.ack(batch.receipt, batch.rows.map(row => row.intervalId))
  expect(await db.enabled()).toBe(false)
  expect((await db.snapshot(blocked, now + 2500, 'active')).backlogFull).toBe(false)
  expect((await db.apply('a', now + 3000, 'example.com', true)).active?.domain).toBe('example.com')
  expect(await db.intervals.count()).toBe(1)
})

it('drains a bounded offline backlog across restarts without altering source history', async () => {
  const row = (await db.intervals.toArray())[0]
  await db.intervals.bulkAdd(Array.from({ length: batchSize }, (_, i) => ({
    ...row, intervalId: crypto.randomUUID(), startedAt: now + 1000 + i,
    endedAt: now + 1001 + i, durationMs: 1,
  })))
  const delivery = new Delivery(db)
  const batch = (await delivery.pull())!
  expect(batch.rows).toHaveLength(batchSize)
  expect(await delivery.ack(batch.receipt, batch.rows.map(r => r.intervalId))).toBe(true)
  db.close()
  db = new BrowserRepository(db.name)
  expect((await new Delivery(db).pull())?.rows).toHaveLength(1)
  expect(await db.intervals.count()).toBe(batchSize + 1)
})

it('forgets active and pending visits, blocks future matches and preserves similar domains', async () => {
  await db.apply('a', now + 2000, 'github.com')
  await db.configure({ action: 'exclude', domain: 'github.com' })
  expect((await db.state.get('tracker'))?.active).toBeNull()
  expect((await db.apply('a', now + 3000, 'github.com')).active).toBeNull()
  await db.apply('a', now + 4000, 'mygithub.com')
  await db.apply('a', now + 5000, null)
  expect((await new Delivery(db).pull())?.rows.map(r => r.domain)).toEqual(['mygithub.com'])
  await db.configure({ action: 'allow', domain: 'github.com' })
  expect((await db.apply('a', now + 6000, 'github.com')).active?.domain).toBe('github.com')
})

it('preserves an old delivery boundary when its last delivered visit is excluded', async () => {
  await db.apply('a', now + 2000, 'example.com')
  await db.apply('a', now + 3000, 'github.com')
  await db.apply('a', now + 4000, 'example.org')
  await db.apply('a', now + 5000, null)
  const rows = await db.intervals.orderBy('endedAt').toArray()
  await db.table('state').put({ receipt: crypto.randomUUID(), intervalId: rows[2].intervalId }, 'delivery')
  await db.configure({ action: 'exclude', domain: 'github.com' })
  expect(await db.intervals.count()).toBe(2)
  expect((await new Delivery(db).pull())?.rows).toEqual([rows[3]])
})

it('prunes expired unsynced visits before delivery only when configured', async () => {
  await db.configure({ action: 'retain', days: 7 })
  now += 7 * 86400000 + 999
  const delivery = new Delivery(db)
  expect(await delivery.pull()).not.toBeNull()
  now++
  expect(await delivery.pull()).toBeNull()
})

it('pauses and discards open visits when erasing extension history, preserving exclusions', async () => {
  await db.configure({ action: 'exclude', domain: 'example.org' })
  await db.apply('a', now + 2000, 'github.com')
  expect(await db.configure({ action: 'erase' })).toEqual({ days: 0, excluded: ['example.org'] })
  expect(await db.enabled()).toBe(false)
  expect((await db.state.get('tracker'))?.active).toBeNull()
  expect(await db.intervals.count()).toBe(0)
})

it('rejects noncanonical exclusions and invalid retention without erasing anything', async () => {
  await expect(db.configure({ action: 'exclude', domain: 'www.github.com' })).rejects.toThrow()
  await expect(db.configure({ action: 'retain', days: -1 as 7 })).rejects.toThrow()
  expect(await db.intervals.count()).toBe(1)
})

it('does not re-enable tracking when a status query finishes after erase', async () => {
  const started = Promise.withResolvers<void>()
  const site = Promise.withResolvers<string>()
  const dispatch = coordinator(db, async () => 'a', async () => {
    started.resolve()
    return site.promise
  }, () => now + 3000)
  const status = dispatch('status')
  await started.promise
  await db.configure({ action: 'erase' })
  site.resolve('github.com')
  expect(await status).toMatchObject({ enabled: false, domain: null })
  expect(await db.enabled()).toBe(false)
})

it('frees capacity after desktop persistence without consuming the web queue', async () => {
  db.close()
  db = new BrowserRepository(db.name, 1)
  db.desktopCommitted(now + 1000)
  expect((await db.apply('a', now + 2000, 'example.org', true)).enabled).toBe(true)
  const web = await new Delivery(db).pull()
  expect(web?.rows.map(row => row.domain)).toEqual(['github.com'])
})
