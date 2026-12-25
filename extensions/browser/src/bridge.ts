import { appOrigin, approvalMs, requestSchema, sessionMs, type Response } from '../shared/sync'
import type { Delivery } from './delivery'

interface Pair {
  tab: number
  document: string
  token: string
  approved: boolean
  expires: number
  offered?: { receipt: string; ids: string[]; expires: number }
}

const denied = { version: 1, status: 'denied' } as const
const busy = { version: 1, status: 'busy' } as const

export function allowed(sender: chrome.runtime.MessageSender) {
  try {
    return !sender.id && sender.origin === appOrigin && !!sender.url &&
      new URL(sender.url).origin === appOrigin && sender.frameId === 0 &&
      !!sender.documentId && sender.tab?.incognito === false && sender.tab.id !== undefined
  } catch {
    return false
  }
}

export function bridge(delivery: Delivery) {
  let tail: Promise<unknown> = Promise.resolve()
  let period = 0
  let requests = 0

  function serialize<T>(task: () => Promise<T>) {
    const result = tail.then(task)
    tail = result.catch(() => undefined)
    return result
  }

  async function current() {
    const pair = (await chrome.storage.session.get('pair')).pair as Pair | undefined
    if (pair && pair.expires <= Date.now()) {
      await chrome.storage.session.remove('pair')
      return
    }
    return pair
  }

  function external(raw: unknown, sender: chrome.runtime.MessageSender): Promise<Response> {
    if (!allowed(sender)) return Promise.resolve(denied)
    if (Date.now() >= period) {
      period = Date.now() + 60_000
      requests = 0
    }
    if (++requests > 120) return Promise.resolve(busy)
    if (JSON.stringify(raw)?.length > 512) return Promise.resolve(denied)
    const result = requestSchema.safeParse(raw)
    if (!result.success) return Promise.resolve(denied)
    const msg = result.data
    return serialize<Response>(async () => {
      const pair = await current()
      if (!pair && msg.op === 'pair' && sender.tab?.active && new URL(sender.url!).pathname === '/settings') {
        await chrome.storage.session.set({ pair: {
          tab: sender.tab.id, document: sender.documentId, token: msg.token,
          expires: Date.now() + approvalMs, approved: false,
        } })
        return { version: 1, status: 'pending' }
      }
      if (!pair || pair.tab !== sender.tab?.id || pair.document !== sender.documentId ||
          pair.token !== msg.token) return denied
      if (msg.op === 'disconnect') {
        await chrome.storage.session.remove('pair')
        return { version: 1, status: 'disconnected' }
      }
      if (!pair.approved) return { version: 1, status: 'pending' }
      if (msg.op === 'ack') {
        const offer = pair.offered
        if (!offer || offer.receipt !== msg.receipt || offer.expires <= Date.now()) return denied
        return await delivery.ack(msg.receipt, offer.ids) ? { version: 1, status: 'acked' } : denied
      }
      const batch = await delivery.pull()
      if (!batch) return { version: 1, status: 'empty' }
      pair.offered = {
        receipt: batch.receipt, ids: batch.rows.map(row => row.intervalId),
        expires: Date.now() + 60_000,
      }
      await chrome.storage.session.set({ pair })
      return batch
    })
  }

  // Only the packaged popup can approve or revoke. Never send its token to the UI.
  function internal(action: 'pairStatus' | 'approve' | 'revoke') {
    return serialize(async () => {
      const pair = await current()
      if (!pair || action === 'revoke') {
        await chrome.storage.session.remove('pair')
        return 'none'
      }
      if (pair.approved) return 'connected'
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
      if (tab?.id !== pair.tab || tab.incognito || !tab.url ||
          new URL(tab.url).origin !== appOrigin) return 'elsewhere'
      if (action !== 'approve') return 'pending'
      pair.approved = true
      pair.expires = Date.now() + sessionMs
      await chrome.storage.session.set({ pair })
      return 'connected'
    })
  }
  return { internal, external }
}
