import type { BrowserImports } from '@/repositories/contracts'
import {
  appOrigin, approvalMs, sessionMs, responseSchema, type Request, type Response,
} from '../../extensions/browser/shared/sync'

type Transport = (id: string, request: Request) => Promise<unknown>
interface Connection {
  id: string
  token: string
  expires: number
  approved: boolean
  imported: number
  retry: number
  busy: boolean
}

const transport: Transport = (id, request) => new Promise((resolve, reject) => {
  const runtime = (window as Window & { chrome?: { runtime?: {
    lastError?: unknown
    sendMessage(id: string, message: Request, callback: (result: unknown) => void): void
  } } }).chrome?.runtime
  if (location.origin !== appOrigin || window.top !== window || !runtime?.sendMessage) {
    reject(new Error('Bridge unavailable'))
    return
  }
  const timeout = window.setTimeout(reject, 8000)
  runtime.sendMessage(id, request, result => {
    window.clearTimeout(timeout)
    if (runtime.lastError) reject(new Error('Extension unavailable'))
    else resolve(result)
  })
})

export class BrowserSync {
  private connection?: Connection
  private timer?: number
  private view = { connected: false, message: '' }
  private listeners = new Set<() => void>()

  constructor(private repo: Pick<BrowserImports, 'commit'>, private send: Transport = transport) {}

  snapshot = () => this.view
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private publish(message: string) {
    this.view = { connected: !!this.connection, message }
    this.listeners.forEach(fn => fn())
  }

  start(id: string) {
    if (this.connection || !/^[a-p]{32}$/.test(id)) return
    this.connection = { id, token: crypto.randomUUID(), approved: false, imported: 0,
      expires: Date.now() + approvalMs, retry: 0, busy: false }
    window.addEventListener('focus', this.refresh)
    window.addEventListener('pagehide', this.disconnect)
    this.publish('Requesting approval…')
    void this.refresh('pair')
  }

  disconnect = () => this.end('Disconnected. Imported records stay on this device.')

  private end(message: string) {
    const c = this.connection
    this.connection = undefined
    window.clearTimeout(this.timer)
    window.removeEventListener('focus', this.refresh)
    window.removeEventListener('pagehide', this.disconnect)
    if (c) void this.send(c.id, { version: 1, token: c.token, op: 'disconnect' }).catch(() => {})
    this.publish(message)
  }

  private refresh = async (event?: Event | 'pair') => {
    const c = this.connection
    if (!c || c.busy) return
    if (Date.now() >= c.expires) return this.end('Connection expired. Pair again to continue.')
    c.busy = true
    window.clearTimeout(this.timer)
    let delay = 30_000
    const call = async (request: Request): Promise<Response> => {
      const raw = await this.send(c.id, request)
      if (raw === undefined || JSON.stringify(raw).length > 100_000) throw new Error()
      return responseSchema.parse(raw)
    }
    const base = { version: 1, token: c.token } as const
    try {
      const response = await call({ ...base, op: event === 'pair' ? 'pair' : 'pull' })
      if (this.connection !== c) return
      if (response.status === 'denied') return this.end('Access denied or expired. Disconnect any previous tab and pair again.')
      if (response.status === 'pending') {
        delay = 2000
        this.publish('Open the extension on this tab and approve within 90 seconds.')
        return
      }
      if (response.status !== 'batch' && response.status !== 'empty') throw new Error()
      if (!c.approved) {
        c.approved = true
        c.expires = Date.now() + sessionMs
      }
      if (response.status === 'batch') {
        c.imported += await this.repo.commit(response)
        if (this.connection !== c) return
        const ack = await call({ ...base, op: 'ack', receipt: response.receipt })
        if (ack.status !== 'acked') throw new Error()
        delay = 1500
      }
      if (this.connection !== c) return
      c.retry = 0
      this.publish(`Connected · ${c.imported} imported this session`)
    } catch {
      if (this.connection !== c) return
      if (event === 'pair') return this.end('Cannot pair. Check the ID, profile and extension build.')
      delay = Math.min(30_000, 2000 * 2 ** Math.min(c.retry++, 4))
      this.publish('Sync interrupted. Check the extension and local storage. Retrying…')
    } finally {
      c.busy = false
      if (this.connection === c) this.timer = window.setTimeout(this.refresh,
        Math.min(delay, Math.max(0, c.expires - Date.now())))
    }
  }
}

// Keep one session alive across React route changes, scoped to the repository instance.
const clients = new WeakMap<BrowserImports, BrowserSync>()
export function browserSync(repo: BrowserImports) {
  let client = clients.get(repo)
  if (!client) {
    client = new BrowserSync(repo)
    clients.set(repo, client)
  }
  return client
}
