import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DeviceState } from '../shared/tracking'
import { coordinator } from '../src/coordinator'
import { maxGap } from '../src/domain'
import { BrowserRepository } from '../src/repository'

const start = new Date(2026, 10, 20, 12).getTime()
let now: number
let device: DeviceState
let site: string | null
let repo: BrowserRepository
let send: ReturnType<typeof coordinator>
const foreground = vi.fn(async () => site)
const createWorker = () => coordinator(repo, async () => 'same-session', foreground,
  () => now, async () => device)

beforeEach(async () => {
  repo = new BrowserRepository(crypto.randomUUID())
  now = start
  device = 'active'
  site = 'github.com'
  send = createWorker()
  await send('enable')
  foreground.mockClear()
})
afterEach(() => repo.close())

it('subtracts the idle threshold even if a checkpoint fell inside it', async () => {
  now += 60_000
  await send('observe')
  now += 10_000
  device = 'idle'
  await send('idle')
  await send('idle')
  now += 300_000
  expect(await send('status')).toMatchObject({ enabled: true, todayMs: 10_000, domain: null })
  expect(await repo.intervals.toArray()).toMatchObject([{ startedAt: start, endedAt: start + 10_000 }])
  site = 'youtube.com'
  device = 'active'
  await send('resume')
  now += 3000
  expect(await send('status')).toMatchObject({ domain: site, sessionMs: 3000, todayMs: 13000 })
})

it('never backdates idle before the open interval or rewrites completed rows', async () => {
  now += 5000
  site = 'youtube.com'
  await send('observe')
  now += 1000
  await send('idle')
  expect(await repo.intervals.toArray()).toMatchObject([{ domain: 'github.com', durationMs: 5000 }])
})

it('serializes lock and unlock and excludes the entire locked gap', async () => {
  now += 8000
  const lock = send('locked')
  now += 7000
  const resume = send('resume')
  await Promise.all([lock, resume])
  now += 1000
  expect(await send('pause')).toMatchObject({ todayMs: 9000 })
  expect((await repo.intervals.orderBy('endedAt').toArray()).map(i => i.durationMs)).toEqual([8000, 1000])
})

it('respects manual pause through lock, resume, worker restart and alarms', async () => {
  await send('pause')
  await send('locked')
  const wake = createWorker()
  await wake('resume')
  await wake('observe')
  expect(await wake('status')).toMatchObject({ enabled: false, domain: null })
  expect(foreground).not.toHaveBeenCalled()
})

it('queries fresh device state after a worker restart without opening an idle website', async () => {
  device = 'idle'
  now += 65_000
  const wake = createWorker()
  await wake('observe')
  site = 'example.com'
  await wake('observe')
  expect(await wake('status')).toMatchObject({ device: 'idle', domain: null, todayMs: 5000 })
  expect(foreground).not.toHaveBeenCalled()
})

it('requires a focused domain on unlock', async () => {
  now += 1000
  await send('locked')
  site = null
  await send('resume')
  now += 2000
  expect(await send('status')).toMatchObject({ enabled: true, domain: null, todayMs: 1000 })
})

it('closes at the last trusted checkpoint on device API failure', async () => {
  now += 2000
  await send('observe')
  now += 3000
  const wake = coordinator(repo, async () => 'same-session', foreground, () => now,
    async () => { throw new Error('Unavailable') })
  expect(await wake('status')).toMatchObject({ device: 'unknown', domain: null, todayMs: 2000 })
  expect(foreground).toHaveBeenCalledTimes(1)
})

it('drops a long sleep and starts a fresh session on verified activity', async () => {
  now += 4000
  await send('observe')
  now += maxGap + 1
  expect(await send('status')).toMatchObject({ todayMs: 4000, sessionMs: 0 })
})

it('drops a delayed alarm gap and ignores replay after fresh verification', async () => {
  now += 12_000
  await send('observe')
  now += 65_000
  await send('observe', start + 60_000)
  now += 3000
  await send('observe', start + 60_000)
  expect(await send('status')).toMatchObject({ todayMs: 15_000, sessionMs: 3000 })
})

it('discards a missed inactive period on resume without a previous lock event', async () => {
  now += 3000
  await send('observe')
  now += 5000
  await send('resume')
  expect(await send('status')).toMatchObject({ todayMs: 3000, sessionMs: 0 })
})

it('subtracts the configured idle window for paired desktop tracking', async () => {
  const repository = new BrowserRepository(crypto.randomUUID())
  try {
    const start = Date.now()
    await repository.apply('test', start, 'example.org', true)
    await repository.apply('test', start + 20000, null, undefined, { device: 'idle', idleSeconds: 15 })
    expect(await repository.intervals.toArray()).toMatchObject([{durationMs:5000}])
  } finally { repository.close() }
})
