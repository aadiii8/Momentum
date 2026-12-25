import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import type { Snapshot } from '../shared/tracking'

it('tracks only the selected tab of a focused normal window and excludes private contexts', async () => {
  const listeners: Record<string, (...args: any[]) => unknown> = {}
  const event = (key: string) => ({ addListener(fn: typeof listeners[string]) { listeners[key] = fn } })
  const win = { id: 1, focused: true, state: 'normal', type: 'normal', incognito: false }
  const tab = { url: 'https://github.com/', active: true, incognito: false }
  const query = vi.fn(async (args) => args.active && args.windowId === win.id ? [tab] : [])
  const remove = vi.fn()
  const create = vi.fn()
  const queryState = vi.fn(async () => 'active')
  const setDetectionInterval = vi.fn()
  vi.stubGlobal('chrome', {
    idle: { onStateChanged: event('idle'), queryState, setDetectionInterval },
    storage: { session: { remove, get: async () => ({ marker: 'test' }) } },
    runtime: { id: 'test', getURL: () => 'popup', onInstalled: event('install'),
      onStartup: event('startup'), onMessage: event('message'), onMessageExternal: event('external') },
    tabs: { query, onActivated: event('activate'), onUpdated: event('update'),
      onRemoved: event('remove'), onReplaced: event('replace'), onDetached: event('detach'),
      onAttached: event('attach') },
    windows: { getLastFocused: async () => win, WINDOW_ID_NONE: -1,
      onFocusChanged: event('focus'), onBoundsChanged: event('bounds'), onRemoved: event('closed') },
    alarms: { onAlarm: event('alarm'), create, get: vi.fn(), clear: vi.fn() },
  })
  await import('../src/background')
  const request = (command = 'status') => new Promise<Snapshot>((resolve) => {
    listeners.message(command, { id: 'test', url: 'popup' }, resolve)
  })
  expect(listeners.message('enable', { id: 'foreign' }, vi.fn())).toBeUndefined()
  listeners.startup()
  expect((await request()).enabled).toBe(false)
  expect(query).not.toHaveBeenCalled()
  expect(queryState).not.toHaveBeenCalled()
  expect(setDetectionInterval).toHaveBeenCalledWith(60)
  expect((await request('enable')).domain).toBe('github.com')
  expect(queryState).toHaveBeenCalledWith(60)
  queryState.mockResolvedValue('idle')
  listeners.idle('idle')
  listeners.alarm({ name: 'momentum-checkpoint', scheduledTime: Date.now() })
  expect(await request()).toMatchObject({ enabled: true, device: 'idle', domain: null })
  queryState.mockResolvedValue('locked')
  listeners.idle('locked')
  expect(await request()).toMatchObject({ device: 'locked', domain: null })
  queryState.mockResolvedValue('active')
  listeners.idle('active')
  expect((await request()).domain).toBe('github.com')
  expect(create).toHaveBeenCalledWith('momentum-checkpoint', { periodInMinutes: 1 })
  const calls = query.mock.calls.length
  listeners.update(3, { url: 'https://other.com' }, { active: false })
  expect(query.mock.calls.length).toBe(calls)
  win.id = 2
  tab.url = 'https://www.youtube.com'
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  listeners.focus(2)
  expect((await request()).domain).toBe('youtube.com')
  win.state = 'minimized'
  listeners.bounds()
  expect((await request()).domain).toBeNull()
  win.state = 'normal'
  win.focused = false
  listeners.focus(-1)
  expect((await request()).domain).toBeNull()
  listeners.focus(2)
  expect((await request()).domain).toBeNull()
  const beforeSettle = query.mock.calls.length
  win.focused = true
  await vi.advanceTimersByTimeAsync(500)
  vi.useRealTimers()
  await vi.waitFor(() => expect(query.mock.calls.length).toBeGreaterThan(beforeSettle))
  win.incognito = true
  expect((await request()).domain).toBeNull()
  win.incognito = false
  tab.incognito = true
  expect((await request()).domain).toBeNull()
  tab.incognito = false
  tab.active = false
  listeners.remove()
  expect((await request()).domain).toBeNull()
  const popup = (message: object) => new Promise(resolve =>
    listeners.message(message, { id: 'test', url: 'popup' }, resolve))
  const change = { op: 'privacy', change: { action: 'exclude', domain: 'youtube.com' } }
  expect(listeners.message(change, { id: 'test', url: 'other' }, vi.fn())).toBeUndefined()
  expect(await popup({ op: 'normalize', host: 'www.youtube.com' })).toBe('youtube.com')
  expect(await popup({ op: 'normalize', host: 'youtube.com/path' })).toBeNull()
  expect(await popup(change)).toMatchObject({ excluded: ['youtube.com'] })
  expect(remove).toHaveBeenCalledWith('pair')
  tab.active = true
  expect((await request()).domain).toBeNull()
  await request('pause')
  vi.unstubAllGlobals()
})
