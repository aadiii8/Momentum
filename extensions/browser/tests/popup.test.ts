/// <reference types="vite/client" />
// @vitest-environment jsdom
import markup from '../popup.html?raw'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('honors pause during a pending refresh and ignores the older response', async () => {
  vi.useFakeTimers()
  document.body.innerHTML = '<button disabled></button><output></output><div id="domain"></div><div id="today"></div><div id="session"></div>'
  const active = { popupProtocol: 1, enabled: true, device: 'active', domain: 'github.com', todayMs: 65000, sessionMs: 5000 }
  const stale = Promise.withResolvers<typeof active>()
  const sendMessage = vi.fn()
    .mockResolvedValueOnce(active)
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce({ ...active, enabled: false, domain: null, sessionMs: 0 })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  await import('../src/popup')
  const button = document.querySelector('button')!
  expect(button.textContent).toBe('Pause tracking')
  expect(document.querySelector('#today')!.textContent).toBe('00:01:05')
  vi.advanceTimersByTime(3000)
  expect(sendMessage).toHaveBeenCalledTimes(2)
  button.click()
  expect(sendMessage).toHaveBeenLastCalledWith('pause')
  await vi.advanceTimersByTimeAsync(1)
  stale.resolve(active)
  await vi.advanceTimersByTimeAsync(1)
  expect(button.textContent).toBe('Enable tracking')
  expect(document.querySelector('output')!.textContent).toBe('Off')
  for (const device of ['idle', 'locked']) {
    sendMessage.mockResolvedValueOnce({ ...active, device, domain: null, sessionMs: 0 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(document.querySelector('output')!.textContent?.toLowerCase()).toBe(device)
    expect(button.textContent).toBe('Pause tracking')
  }
})

it('shows the normalized exclusion scope before confirmation and supports cancellation', async () => {
  vi.resetModules()
  vi.useFakeTimers()
  document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML
  const sendMessage = vi.fn(async (message) => {
    if (message === 'status') return { popupProtocol: 1, enabled: false, todayMs: 0, sessionMs: 0 }
    if (message.op === 'normalize') return 'example.org'
    return { days: 0, excluded: message.change ? ['example.org'] : [] }
  })
  vi.stubGlobal('chrome', { runtime: { sendMessage, getManifest: () => ({}) } })
  await import('../src/popup')
  const panel = document.querySelector<HTMLDetailsElement>('#privacy')!
  document.querySelector<HTMLElement>('#confirm')!.scrollIntoView = vi.fn()
  panel.open = true
  panel.dispatchEvent(new Event('toggle'))
  await vi.advanceTimersByTimeAsync(1)
  const click = (id: string) => document.querySelector<HTMLButtonElement>(id)!.click()
  document.querySelector<HTMLInputElement>('#host')!.value = 'www.example.org'
  click('#exclude')
  await vi.advanceTimersByTimeAsync(1)
  expect(panel.textContent).toContain('Exclude example.org and all subdomains?')
  click('#cancel')
  expect(sendMessage.mock.calls.some(([m]) => m.change)).toBe(false)
  click('#exclude')
  await vi.advanceTimersByTimeAsync(1)
  click('#apply')
  await vi.advanceTimersByTimeAsync(1)
  expect(sendMessage).toHaveBeenCalledWith({ op: 'privacy', change: { action: 'exclude', domain: 'example.org' } })
  expect(panel.textContent).toContain('Allow example.org')
})

it('allows pause but blocks new tracking and pairing with a pre-privacy worker', async () => {
  vi.resetModules()
  vi.useFakeTimers()
  document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML
  let enabled = true
  const sendMessage = vi.fn(async command => {
    if (command === 'pairStatus') return 'pending'
    if (command === 'pause') enabled = false
    return { enabled, device: 'active', todayMs: 0, sessionMs: 0 }
  })
  vi.stubGlobal('chrome', { runtime: { sendMessage, getManifest: () => ({ externally_connectable: {} }) } })
  await import('../src/popup')
  await vi.advanceTimersByTimeAsync(1)
  const button = document.querySelector('button')!
  expect(document.querySelector<HTMLElement>('#upgrade')!.hidden).toBe(false)
  expect(document.querySelector('details')!.hidden).toBe(true)
  expect(document.querySelector<HTMLElement>('#privacy')!.hidden).toBe(true)
  button.click()
  await vi.advanceTimersByTimeAsync(1)
  expect(enabled).toBe(false)
  expect(button.disabled).toBe(true)
})
