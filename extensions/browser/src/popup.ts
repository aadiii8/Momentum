import type { Snapshot } from '../shared/tracking'

const button = document.querySelector('button')!
const status = document.querySelector('output')!
const domain = document.querySelector('#domain')!
const session = document.querySelector('#session')!
const today = document.querySelector('#today')!
let enabled = false
let changing = false
let polling = false
let request = 0

function format(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':')
}

async function refresh(command: 'status' | 'pause' | 'enable') {
  if (changing || (command === 'status' && polling)) return
  if (command === 'status') polling = true
  const ticket = ++request
  if (command !== 'status') {
    changing = true
    button.disabled = true
  }
  try {
    const data: (Snapshot & { popupProtocol?: number }) | null = await chrome.runtime.sendMessage(command)
    if (ticket !== request) return
    if (!data) throw new Error()
    enabled = data.enabled
    const labels = {
      active: data.domain ? 'Tracking' : 'Waiting for a website',
      idle: 'Idle',
      locked: 'Locked',
      unknown: 'Activity unavailable',
    }
    status.textContent = data.backlogFull ? 'Sync required' : enabled ? labels[data.device] : 'Off'
    domain.textContent = data.domain ?? '—'
    session.textContent = format(data.sessionMs)
    today.textContent = format(data.todayMs)
    button.textContent = enabled ? 'Pause tracking' : 'Enable tracking'
    const compatible = data.popupProtocol === 1
    const upgrade = document.querySelector<HTMLElement>('#upgrade')
    if (upgrade) upgrade.hidden = compatible
    if (desktop) desktop.hidden = !compatible || !chrome.runtime.getManifest().permissions?.includes('nativeMessaging')
    if (privacy) privacy.hidden = !compatible
    if (panel) panel.hidden = !compatible || !chrome.runtime.getManifest().externally_connectable
    button.disabled = data.backlogFull === true || (!compatible && !enabled)
  } catch {
    if (ticket !== request) return
    status.textContent = 'Unavailable · retrying'
    domain.textContent = session.textContent = today.textContent = '—'
    button.disabled = true
  } finally {
    if (command === 'status') polling = false
    if (ticket === request) changing = false
  }
}

button.addEventListener('click', () => void refresh(enabled ? 'pause' : 'enable'))
void refresh('status')
setInterval(() => void refresh('status'), 1000)

const desktop = document.querySelector<HTMLDetailsElement>('#desktop')
if (desktop && chrome.runtime.getManifest().permissions?.includes('nativeMessaging')) {
  const toggle = document.querySelector<HTMLButtonElement>('#connectDesktop')!
  const label = document.querySelector('#nativeStatus')!
  let connected = false
  async function check(change?: boolean) {
    const state = await chrome.runtime.sendMessage({ op: 'desktop', change }).catch(() => null)
    connected = !!state?.paired
    toggle.textContent = connected ? 'Disconnect desktop' : 'Connect desktop'
    label.textContent = !state ? 'Reload the extension.' : !connected ? 'Open momentum for Windows first.'
      : !state.online ? 'Reconnecting to momentum Desktop…'
      : state.paused ? 'Paused from desktop.' : 'Connected to Windows.'
  }
  toggle.onclick = () => void check(!connected)
  void check()
  desktop.ontoggle = () => { if (desktop.open) void check() }
  setInterval(() => { if (desktop.open) void check() }, 2000)
}
const panel = document.querySelector('details')
if (__WEB_PAIRING__ && panel && chrome.runtime.getManifest().externally_connectable) {
  const id = panel.querySelector('input')!
  id.value = chrome.runtime.id
  id.onclick = () => id.select()
  const approve = document.querySelector<HTMLButtonElement>('#approve')!
  const revoke = document.querySelector<HTMLButtonElement>('#revoke')!
  const info = document.querySelector('#connection')!
  async function update(action: string) {
    const result = await chrome.runtime.sendMessage(action).catch(() => 'error')
    approve.hidden = result !== 'pending'
    revoke.hidden = !['pending', 'connected', 'elsewhere'].includes(result)
    revoke.textContent = result === 'connected' ? 'Disconnect' : 'Reject'
    if (result === 'pending' || result === 'connected') panel!.open = true
    info.textContent = result === 'pending'
      ? 'Share completed domains and times with this tab at http://localhost:4173?'
      : result === 'connected' ? 'Connected to http://localhost:4173'
      : result === 'elsewhere' ? 'Open the requesting momentum tab to approve.'
      : result === 'none' ? 'Paste this ID into momentum Settings in the same profile.'
      : 'Connection unavailable.'
  }
  approve.onclick = () => void update('approve')
  revoke.onclick = () => void update('revoke')
  void update('pairStatus')
}

const privacy = document.querySelector<HTMLDetailsElement>('#privacy')
if (privacy) {
  const fields = privacy.querySelector('fieldset')!
  const host = privacy.querySelector('input')!
  const days = privacy.querySelector('select')!
  const list = privacy.querySelector('#excluded')!
  const feedback = privacy.querySelector('#feedback')!
  const confirmBox = document.querySelector<HTMLElement>('#confirm')!
  let savedDays = '0'
  type Change = import('../shared/privacy').Change

  function review(change: Change, message: string) {
    fields.disabled = true
    feedback.textContent = message
    confirmBox.hidden = false
    confirmBox.querySelector<HTMLButtonElement>('#apply')!.onclick = () => void save(change)
    confirmBox.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => {
      days.value = savedDays
      confirmBox.hidden = true
      fields.disabled = false
      feedback.textContent = ''
    }
    confirmBox.scrollIntoView({ block: 'nearest' })
  }

  async function save(change?: Change) {
    fields.disabled = true
    confirmBox.hidden = true
    const policy: import('../shared/privacy').Privacy | null =
      await chrome.runtime.sendMessage({ op: 'privacy', change }).catch(() => null)
    if (!policy) {
      feedback.textContent = 'Could not verify settings. Reopen the popup to retry.'
      return
    }
    days.value = savedDays = String(policy.days)
    host.value = ''
    list.replaceChildren()
    for (const domain of policy.excluded) {
      const remove = document.createElement('button')
      remove.textContent = 'Allow ' + domain
      remove.onclick = () => review({ action: 'allow', domain }, 'Allow future tracking for ' + domain + '?')
      list.append(remove)
    }
    feedback.textContent = change ? 'Saved.' : ''
    fields.disabled = false
    if (change) {
      void refresh('status')
      if (panel && !panel.hidden) {
        document.querySelector<HTMLElement>('#approve')!.hidden = true
        document.querySelector<HTMLElement>('#revoke')!.hidden = true
        document.querySelector('#connection')!.textContent = 'Disconnected.'
      }
    }
  }

  privacy.ontoggle = () => {
    if (privacy.open && fields.disabled && confirmBox.hidden) void save()
  }
  privacy.querySelector<HTMLButtonElement>('#exclude')!.onclick = async () => {
    fields.disabled = true
    const domain = await chrome.runtime.sendMessage({ op: 'normalize', host: host.value.trim() }).catch(() => null)
    if (!domain) {
      feedback.textContent = 'Enter a public hostname like example.com without a path.'
      fields.disabled = false
      return
    }
    review({ action: 'exclude', domain },
      'Exclude ' + domain + ' and all subdomains? This permanently deletes matching extension history, including unsynced visits.')
  }
  days.onchange = () => {
    const value = Number(days.value) as import('../shared/privacy').Retention
    review({ action: 'retain', days: value }, value
      ? 'Permanently delete visits ended at least ' + value + ' days ago, including unsynced visits, and keep applying this limit?'
      : 'Keep remaining visits indefinitely?')
  }
  privacy.querySelector<HTMLButtonElement>('#erase')!.onclick = () =>
    review({ action: 'erase' }, 'Pause tracking and permanently delete all extension visits, including unsynced visits? Exclusions stay in place.')
}
