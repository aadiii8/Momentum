import { domainOf } from './domain'
import type { BrowserRepository } from './repository'
import { batchSchema, batchSize } from '../shared/sync'

// The native host reports the last SQLite commit. Web delivery keeps a separate cursor.
export function desktopLink(db: BrowserRepository, changed: () => void) {
  let port: chrome.runtime.Port | undefined
  let paired = false
  let paused = true
  let online = false
  let excluded: string[] = []
  let timeout = 60
  let lastCheck = 0
  let timer: ReturnType<typeof setTimeout>
  let known = false
  let backoff = 10000
  let nextPrune = 0
  let lastHints = 0
  let dirty = true
  let cachedHints: [string,string][] = []
  const retryAlarm = 'momentum-native-retry'
  function retry() {
    clearTimeout(timer)
    if (!paired) return
    const delay = backoff
    backoff = Math.min(300000, delay * 2)
    // MV3 can suspend a disconnected worker before a long timeout fires.
    if (delay >= 30000 && chrome.alarms) {
      void chrome.alarms.create(retryAlarm, { when: Date.now() + delay })
    } else timer = setTimeout(connect,delay)
  }
  const supported = chrome.runtime.getManifest?.().permissions?.includes('nativeMessaging')
  db.waitForNativeClock = !!supported
  const ready = supported ? chrome.storage.local.get('desktop').then(data => {
    paired = data.desktop === true
    db.waitForNativeClock = paired
    known = true
    connect()
  }) : Promise.resolve()

  function connect() {
    if (!paired || port) return
    let current: chrome.runtime.Port
    try { current = chrome.runtime.connectNative('local.momentum.tracker') }
    catch { retry(); return }
    port = current
    // A native host can stay connected while failing to reply. Reuse the
    // heartbeat timer and resume from the last committed cursor on reconnect.
    function failed() {
      if (port !== current) return
      port = undefined
      online = false
      current.disconnect()
      changed()
      retry()
    }
    function expectReply() {
      clearTimeout(timer)
      timer = setTimeout(failed, 20000)
    }
    current.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      if (port !== current) return
      port = undefined
      online = false
      // Keep the last confirmed policy during a transient disconnect. Cold starts
      // remain blocked until the host has acknowledged consent and exclusions.
      changed()
      retry()
    })
    current.onMessage.addListener(message => {
      if (port !== current) return
      clearTimeout(timer)
      if (!Number.isSafeInteger(message?.through) || message.through < 0 || typeof message?.paused !== 'boolean') {
        paused = true
        failed()
        return
      }
      if (Number.isSafeInteger(message.trackingTime)) db.syncClock(message.trackingTime)
      db.waitForNativeClock = false
      db.desktopCommitted(message.through)
      const sites: string[] = Array.isArray(message.excluded) ? message.excluded : []
      const seconds = Number.isInteger(message.idle) && message.idle >= 15 && message.idle <= 3600 ? message.idle : 60
      const resume = !online || paused !== message.paused || timeout !== seconds || sites.join() !== excluded.join()
      excluded = sites
      timeout = seconds
      if (resume) chrome.idle.setDetectionInterval(timeout)

      backoff = 10000
      if (resume) dirty = true
      online = true
      paused = message.paused
      if (resume || (!paused && db.now() - lastCheck >= 9000)) {
        lastCheck = db.now()
        changed()
      }
      timer = setTimeout(() => {
        if (port !== current) return
        expectReply()
        void send(current, message.through).catch(failed)
      }, message.more ? 100 : resume ? 2000 : paused ? 12000 : 5000)
    })
    expectReply()
    void hello(current).catch(failed)
  }

  async function hello(current: chrome.runtime.Port) {
    const state = await db.state.get('tracker')
    if (current === port) current.postMessage({ producer: state?.producerId ?? '', rows: [] })
  }

  async function send(current: chrome.runtime.Port, through: number) {
    // A paused or private desktop only needs a consent probe, never a batch.
    if (paused) {
      dirty = true
      cachedHints = []
      return hello(current)
    }
    const prune = db.now() >= nextPrune
    const data = await db.transaction(prune ? 'rw' : 'r', db.state, db.intervals, async () => {
      if (prune) {
        await db.prune()
        nextPrune = db.now() + 3600000
      }
      const state = await db.state.get('tracker')
      const rows = await db.intervals.where('endedAt').above(through).limit(batchSize).toArray()
      if (rows.length) batchSchema.parse({ version: 1, status: 'batch', receipt: crypto.randomUUID(), rows })
      const live = state?.active
      const active = live && !paused && !excluded.includes(live.domain)
        ? { domain: live.domain, startedAt: live.startedAt, verifiedAt: live.verifiedAt } : null
      return { producer: state?.producerId ?? '', rows, active, enabled: state?.enabled === true }
    })
    if (current !== port) return
    const { enabled, ...payload } = data
    const hints: [string,string][] = []
    if (paused || !enabled || await chrome.idle.queryState(timeout) === 'locked') {
      dirty = true
      cachedHints = []
      if (current === port) current.postMessage({...payload,active:null})
      return
    }
    if (dirty || db.now()-lastHints >= 30000) {
      dirty = false
      const privacy = await db.privacy()
      const windows = await chrome.windows.getAll({windowTypes:['normal']})
      for (const win of windows) {
        if (win.incognito || win.id === undefined) continue
        const audible = await chrome.tabs.query({windowId:win.id,audible:true})
        const visible = !win.focused && win.state !== 'minimized'
          ? await chrome.tabs.query({windowId:win.id,active:true}) : []
        for (const tab of [...audible,...visible]) {
          if (tab.incognito || tab.discarded) continue
          const domain = domainOf(tab.url)
          if (!domain || excluded.includes(domain) || privacy.excluded.includes(domain)) continue
          if (tab.audible && !tab.mutedInfo?.muted) {
            hints.push([win.focused && win.state !== 'minimized' && tab.active ? 'playing-site' : 'background-site',domain])
          }
          if (tab.active && !win.focused && win.state !== 'minimized') {
            hints.push(['window-site',domain])
          }
        }
      }
      // A secondary tab can be both audible and visible, and occur in both queries.
      cachedHints = [...new Map(hints.map(hint => [hint.join(':'),hint])).values()].slice(0,64)
      lastHints = db.now()
    }
    if (current === port && !paused && await db.enabled()) {
      current.postMessage({...payload,hints:dirty ? [] : cachedHints})
    } else if (current === port) current.postMessage({...payload,active:null})
  }

  if (supported) chrome.alarms?.onAlarm.addListener(alarm => {
    if (alarm.name === retryAlarm) connect()
  })
  return {
    invalidate: () => { dirty = true; cachedHints = [] },
    timeout: () => paired ? timeout : 60,
    excluded: (domain: string) => paired && excluded.includes(domain),
    blocked: () => supported && (!known || (paired && paused)),
    async status(change?: boolean) {
      await ready
      if (supported && typeof change === 'boolean') {
        await chrome.storage.local.set({ desktop: change })
        paired = change
        db.waitForNativeClock = paired
        backoff = 10000
        dirty = true
        cachedHints = []
        void chrome.alarms?.clear(retryAlarm)
        if (!change) {
          db.desktopCommitted(0)
          chrome.idle.setDetectionInterval(60)
        }
        clearTimeout(timer)
        port?.disconnect()
        port = undefined
        online = false
        paused = true
        connect()
        changed()
      }
      return { paired, online, paused }
    },
  }
}
