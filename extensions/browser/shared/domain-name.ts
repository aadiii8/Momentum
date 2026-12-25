import { parse } from 'tldts'

export function domainOf(raw?: string): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    const host = url.hostname.replace(/\.$/, '')
    const result = parse(host, { allowPrivateDomains: true, extractHostname: false })
    if (!result.domain || result.isIp || !(result.isIcann || result.isPrivate)) return null
    return result.domain
  } catch {
    return null
  }
}
