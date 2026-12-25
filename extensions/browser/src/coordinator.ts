import type { DeviceState } from '../shared/tracking'
import type { BrowserRepository } from './repository'

export type Command = 'observe' | 'blur' | 'enable' | 'pause' | 'status' | 'idle' | 'locked' | 'resume'

/** One writer per worker. Browser calls stay outside IndexedDB transactions. */
export function coordinator(repo: BrowserRepository, session: () => Promise<string>,
  foreground: () => Promise<string | null>, clock = Date.now,
  queryDevice: () => Promise<DeviceState> = async () => 'active', timeout = () => 60) {
  let tail: Promise<unknown> = Promise.resolve()
  let generation = 0
  return (command: Command, gapBefore?: number) => {
    const at = clock()
    const token = ++generation
    const task = tail.then(async () => {
      const enabled = command === 'enable' || (command !== 'pause' && await repo.enabled())
      const reply = command === 'enable' || command === 'pause' || command === 'status'
      if (!enabled && !reply) return
      const marker = await session()
      // Never discard a queued idle/lock boundary if the device becomes active again.
      let device: DeviceState = 'active'
      if (command === 'idle' || command === 'locked') device = command
      else if (enabled) device = await queryDevice().catch(() => 'unknown' as const)
      const domain = enabled && command !== 'blur' && device === 'active' ? await foreground() : null
      // Do not use a stale browser snapshot after another foreground event.
      if (token !== generation && command === 'observe' && gapBefore === undefined && device === 'active') return
      // A privacy erase can pause tracking while an observation is awaiting the browser.
      // Only explicit controls may override consent inside the write transaction.
      const consent = command === 'enable' || command === 'pause' ? enabled : undefined
      const state = await repo.apply(marker, at, domain, consent, {
        device, idleSeconds: timeout(), gapBefore: command === 'resume' ? at : gapBefore,
      })
      if (reply) return repo.snapshot(state, at, device)
    })
    tail = task.catch(() => undefined)
    return task
  }
}
