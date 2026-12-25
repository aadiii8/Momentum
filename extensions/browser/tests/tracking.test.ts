import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserRepository } from '../src/repository'
import { coordinator } from '../src/coordinator'
import { domainOf, maxGap } from '../src/domain'

let db: BrowserRepository
let now: number
let foreground: string | null
const marker = async () => 'profile-session'
let send: ReturnType<typeof coordinator>
beforeEach(() => {
  db = new BrowserRepository(crypto.randomUUID())
  now = new Date(2026, 9, 19, 12).getTime()
  foreground = 'github.com'
  send = coordinator(db, marker, async () => foreground, () => now)
})
afterEach(() => db.close())

it.each([
  ['https://www.youtube.com/watch?v=123', 'youtube.com'],
  ['https://GitHub.com/user/repo', 'github.com'],
  ['https://leetcode.com/problems/example', 'leetcode.com'],
  ['https://WWW.a.example.co.uk.:81', 'example.co.uk'],
  ['https://site.github.io/a', 'site.github.io'],
])('normalizes %s', (url, result) => expect(domainOf(url)).toBe(result))

it.each(['file:///example', 'chrome://history', 'brave://settings', 'edge://newtab',
  'chrome-extension://test/page', 'about:blank', 'http://localhost:4173/',
  'http://127.0.0.1', 'http://[::1]', 'https://name:secret@example.com', 'https://intranet',
  'data:text/plain,a', 'garbage'])('rejects %s', (url) => expect(domainOf(url)).toBeNull())

it('does not inspect websites before consent or after pause', async () => {
  const query = vi.fn(async () => foreground)
  const dispatch = coordinator(db, marker, query, () => now)
  expect((await dispatch('status'))?.enabled).toBe(false)
  await dispatch('observe')
  expect(query).not.toHaveBeenCalled()
  await dispatch('enable')
  now += 1000
  await dispatch('pause')
  await dispatch('observe')
  expect(query).toHaveBeenCalledTimes(1)
  expect(await db.enabled()).toBe(false)
  expect(await db.intervals.count()).toBe(1)
})

it('switches sites and ignores repeated events without splitting', async () => {
  await send('enable')
  now += 1000
  await Promise.all([send('observe'), send('observe')])
  foreground = 'youtube.com'
  now += 2000
  await send('observe')
  now += 1000
  await send('pause')
  const rows = await db.intervals.orderBy('endedAt').toArray()
  expect(rows.map(r => [r.domain, r.durationMs])).toEqual([['github.com', 3000], ['youtube.com', 1000]])
  expect(rows[0].endedAt).toBe(rows[1].startedAt)
  expect(rows[0].producerId).toBe(rows[1].producerId)
  expect(rows[0].intervalId).not.toBe(rows[1].intervalId)
})

it('excludes loss of focus when changing windows and stops on tab closure', async () => {
  await send('enable')
  now += 500
  await send('blur')
  now += 5000
  foreground = 'example.com'
  await send('observe')
  now += 500
  foreground = null
  expect(await send('status')).toMatchObject({ todayMs: 1000, domain: null })
})

it('serializes a pending observation with pause and discards the stale result', async () => {
  await send('enable')
  now += 500
  const pending = Promise.withResolvers<string | null>()
  const started = Promise.withResolvers<void>()
  const dispatch = coordinator(db, marker, () => {
    started.resolve()
    return pending.promise
  }, () => now)
  const read = dispatch('observe')
  await started.promise
  const pause = dispatch('pause')
  pending.resolve('example.com')
  await Promise.all([read, pause])
  expect(await db.enabled()).toBe(false)
  expect(await db.intervals.count()).toBe(1)
})

it('recovers the same interval after a worker restart and cuts off at browser restart', async () => {
  await send('enable')
  const original = (await db.state.get('tracker'))!
  db.close()
  db = new BrowserRepository(db.name)
  now += 20000
  const restored = coordinator(db, marker, async () => foreground, () => now)
  expect(await restored('status')).toMatchObject({ sessionMs: 20000, enabled: true })
  const active = (await db.state.get('tracker'))!.active!
  expect(active.intervalId).toBe(original.active!.intervalId)
  now += 5000
  await db.apply('next', now, foreground)
  expect(await db.intervals.get(active.intervalId)).toMatchObject({ durationMs: 20000 })
})

it('does not charge an unverified gap, backward jump or zero duration', async () => {
  await send('enable')
  now += 2000
  await send('observe')
  now += maxGap + 1
  expect(await send('status')).toMatchObject({ todayMs: 2000, sessionMs: 0 })
  now -= 100
  await send('observe')
  await send('pause')
  expect(await db.intervals.count()).toBe(1)
  await expect(db.apply('x', NaN, null)).rejects.toThrow('Invalid time')
  await expect(db.apply('x', -1, null)).rejects.toThrow('Invalid time')
})

it('rolls back both writes when interrupted then retries once', async () => {
  await send('enable')
  now += 2000
  const put = vi.spyOn(db.state, 'put').mockImplementationOnce(() => { throw new Error('abort') })
  await expect(send('pause')).rejects.toThrow('abort')
  put.mockRestore()
  expect(await db.intervals.count()).toBe(0)
  expect(await db.enabled()).toBe(true)
  await send('pause')
  await send('pause')
  expect(await db.intervals.count()).toBe(1)
})

it('clips both open and finished time at local midnight', async () => {
  now = new Date(2026, 9, 18, 23, 59, 50).getTime()
  await send('enable')
  now += 15000
  expect(await send('status')).toMatchObject({ sessionMs: 15000, todayMs: 5000 })
  now += 2000
  expect(await send('pause')).toMatchObject({ sessionMs: 0, todayMs: 7000 })
})

it('keeps a paused popup read-only and invalidates totals after exclusions and midnight', async () => {
  await send('enable')
  now += 1200
  expect(await send('pause')).toMatchObject({ todayMs: 1200 })
  const writes = vi.spyOn(db.state, 'put')
  expect(await send('status')).toMatchObject({ todayMs: 1200 })
  expect(writes).not.toHaveBeenCalled()
  await db.configure({ action: 'exclude', domain: 'github.com' })
  expect(await send('status')).toMatchObject({ todayMs: 0 })
  foreground = 'example.org'
  await send('enable')
  now += 2400
  expect(await send('pause')).toMatchObject({ todayMs: 2400 })
  now += 86400000
  expect(await send('status')).toMatchObject({ todayMs: 0 })
})

it('recovers a quota failure after reopening v1 without losing consent or duplicating time', async () => {
  await send('enable')
  now += 2000
  const current = await db.state.get('tracker')
  vi.spyOn(db.intervals, 'add').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  await expect(send('pause')).rejects.toMatchObject({ name: 'QuotaExceededError' })
  db.close()
  db = new BrowserRepository(db.name)
  expect(await db.state.get('tracker')).toEqual(current)
  expect(await db.intervals.count()).toBe(0)
  send = coordinator(db, marker, async () => foreground, () => now)
  await send('pause')
  await send('pause')
  expect(await db.intervals.toArray()).toMatchObject([{ durationMs: 2000 }])
  expect(await db.enabled()).toBe(false)
})

it('keeps a paired website on the desktop timeline during a game clock jump', async () => {
  const ticks = vi.spyOn(performance, 'now').mockReturnValue(100)
  const wall = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    db.syncClock(now)
    const dispatch = coordinator(db, marker, async () => foreground, () => db.now())
    await dispatch('enable')
    ticks.mockReturnValue(5100)
    wall.mockReturnValue(now - 86400000)
    foreground = 'example.org'
    await dispatch('observe')
    expect(await db.intervals.toArray()).toMatchObject([{ startedAt: now, endedAt: now + 5000 }])
  } finally {
    vi.restoreAllMocks()
  }
})
