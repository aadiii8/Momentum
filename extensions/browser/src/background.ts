import { desktopLink } from './desktop'
import { coordinator } from './coordinator'
import { alarmGrace, domainOf, idleSeconds } from './domain'
import { BrowserRepository } from './repository'
import { bridge } from './bridge'
import { Delivery } from './delivery'

const repo = new BrowserRepository()
const sync = __WEB_PAIRING__ ? bridge(new Delivery(repo)) : undefined
const checkpoint = 'momentum-checkpoint'

async function session() {
  const { marker } = await chrome.storage.session.get('marker')
  if (typeof marker === 'string') return marker
  const value = crypto.randomUUID()
  await chrome.storage.session.set({ marker: value })
  return value
}

async function foreground() {
  if (desktop.blocked()) return null
  try {
    const win = await chrome.windows.getLastFocused()
    if (!win.focused || win.incognito || win.type !== 'normal' ||
        win.state === 'minimized' || win.id === undefined) return null
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id })
    if (!tab?.active || tab.incognito || tab.discarded) return null
    const site = domainOf(tab.url)
    return site && !desktop.excluded(site) ? site : null
  } catch {
    return null // Window or tab disappeared between queries.
  }
}

const dispatch = coordinator(repo, session, foreground, () => repo.now(), async () =>
  chrome.idle.queryState(desktop.timeout()), () => desktop.timeout())
const desktop = desktopLink(repo, () => { void dispatch('observe').catch(reportError) })
const observe = () => { desktop.invalidate(); void dispatch('observe').catch(reportError) }
// Chromium can signal restore before both the active tab and focus flag settle.
// Re-read once after the burst. This is not an elapsed-time source.
let settling: number | undefined
function windowChanged() {
  observe()
  clearTimeout(settling)
  settling = setTimeout(observe, 500)
}
function reportError() {
  console.error('Momentum could not save tracking state.')
}

async function configureCheckpoint() {
  if (await repo.enabled()) {
    if (!(await chrome.alarms.get(checkpoint))) {
      await chrome.alarms.create(checkpoint, { periodInMinutes: 1 })
    }
  } else {
    await chrome.alarms.clear(checkpoint)
  }
}

const retentionAlarm = 'momentum-retention'
async function maintainPrivacy(change?: import('../shared/privacy').Change) {
  if (change) { desktop.invalidate(); await sync?.internal('revoke') }
  const policy = await repo.configure(change)
  if (policy.days) {
    if (!(await chrome.alarms.get(retentionAlarm)))
      await chrome.alarms.create(retentionAlarm, { periodInMinutes: 60 })
  } else await chrome.alarms.clear(retentionAlarm)
  if (change) await configureCheckpoint()
  return policy
}

chrome.idle.setDetectionInterval(idleSeconds)
chrome.idle.onStateChanged.addListener((state) => {
  desktop.invalidate()
  void dispatch(state === 'active' ? 'resume' : state).catch(reportError)
})
chrome.tabs.onActivated.addListener(observe)
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (change.audible !== undefined || change.mutedInfo || change.url) desktop.invalidate()
  if (tab.active && (change.url !== undefined || change.status === 'complete')) observe()
})
chrome.tabs.onRemoved.addListener(observe)
chrome.tabs.onReplaced.addListener(observe)
chrome.tabs.onDetached.addListener(observe)
chrome.tabs.onAttached.addListener(observe)
chrome.windows.onFocusChanged.addListener((id) => {
  desktop.invalidate()
  if (id === chrome.windows.WINDOW_ID_NONE) void dispatch('blur').catch(reportError)
  else windowChanged()
})
chrome.windows.onBoundsChanged.addListener(windowChanged)
chrome.windows.onRemoved.addListener(observe)
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === retentionAlarm) void maintainPrivacy().catch(reportError)
  if (alarm.name !== checkpoint) return
  const late = Date.now() - alarm.scheduledTime > alarmGrace
  void dispatch('observe', late ? alarm.scheduledTime : undefined)
    .then(configureCheckpoint).catch(reportError)
})
chrome.runtime.onStartup.addListener(observe)
chrome.runtime.onInstalled.addListener(observe)
if (sync) chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  void sync.external(message, sender).then(respond).catch(() => respond({ version: 1, status: 'busy' }))
  return true
})
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html')) return
  if (message?.op === 'desktop') {
    void desktop.status(message.change).then(respond).catch(() => respond(null))
    return true
  }
  if (message?.op === 'normalize' && typeof message.host === 'string') {
    respond(/^[a-z0-9.-]+$/i.test(message.host) ? domainOf('https://' + message.host) : null)
    return
  }
  if (message?.op === 'privacy') {
    void maintainPrivacy(message.change).then(respond).catch(() => respond(null))
    return true
  }
  if (sync && ['pairStatus', 'approve', 'revoke'].includes(message)) {
    void sync.internal(message).then(respond).catch(() => respond('error'))
    return true
  }
  if (!['enable', 'pause', 'status'].includes(message)) return
  if (message !== 'status') desktop.invalidate()
  void dispatch(message).then(async (result) => {
    if (message !== 'status') await configureCheckpoint()
    respond({ ...result, popupProtocol: 1 })
  }).catch(() => respond(null))
  return true
})

void maintainPrivacy().catch(reportError)
observe()
void configureCheckpoint().catch(reportError)
