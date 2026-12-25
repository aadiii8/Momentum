import { WebsitePrivacy } from './WebsitePrivacy'
import { useState, useSyncExternalStore } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { browserSync } from '@/services/browser-sync'
import { appOrigin } from '../../../extensions/browser/shared/sync'

export function BrowserConnection() {
  const client = browserSync(useRepositories().browserImports)
  const { connected, message } = useSyncExternalStore(client.subscribe, client.snapshot)
  const [id, setId] = useState('')
  if (location.origin !== appOrigin) return null
  return (
    <section className="space-y-2 rounded-[6px] border border-border bg-card px-4 py-3">
      <h2 className="text-[13px] font-medium">Browser extension</h2>
      <p className="text-xs text-muted-foreground">
        Import completed domains and times for 15 minutes. Review visits in Reports under Websites.
        Browser records stay separate from manual totals, JSON backups and resets.
      </p>
      {connected ? (
        <Button variant="outline" size="sm" onClick={client.disconnect}>Disconnect</Button>
      ) : (
        <form className="flex items-center gap-2" onSubmit={event => {
          event.preventDefault()
          client.start(id)
        }}>
          <Input aria-label="Extension ID" placeholder="Extension ID from the momentum popup"
            value={id} onChange={event => setId(event.target.value.trim())} required
            pattern="[a-p]{32}" maxLength={32} autoComplete="off" />
          <Button type="submit" variant="outline" size="sm">Pair extension</Button>
        </form>
      )}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    <WebsitePrivacy />
    </section>
  )
}
