import { useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import type { Category } from '@/domain/models'
import type { BrowserImports, BrowserRetention, WebsiteChange } from '@/repositories/contracts'
import { browserSync } from '@/services/browser-sync'

type Review = Awaited<ReturnType<BrowserImports['websites']>>
const selectStyle = 'min-w-0 rounded border border-border bg-card px-2 py-1 text-xs'

export function WebsitePrivacy() {
  const { browserImports, categories } = useRepositories()
  const [review, setReview] = useState<Review>()
  const [projects, setProjects] = useState<Category[]>([])
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState<Exclude<WebsiteChange, { action: 'map' }>>()

  async function update(change?: WebsiteChange) {
    if (pending) return
    setPending(true)
    setFailed(false)
    try {
      const client = browserSync(browserImports)
      if (change?.action === 'delete' && client.snapshot().connected) client.disconnect()
      const active = await categories.getAll()
      setReview(await browserImports.websites(change))
      setProjects(active)
      if (change?.action === 'delete') setQuery('')
    } catch {
      setFailed(true)
    } finally {
      setConfirm(undefined)
      setPending(false)
    }
  }

  const sites = review?.sites.filter(site => site.domain.includes(query.trim().toLowerCase()))
  return (
    <details className="text-xs" onToggle={event => {
      if (event.currentTarget.open) void update()
      else setQuery('')
    }}>
      <summary className="cursor-pointer py-1">Website rules and privacy</summary>
      <p className="my-2 text-muted-foreground">
        Imported websites inherit their project's classification. Manage exclusions and the
        extension's own history in its popup. Deleting imports here disconnects this tab.
      </p>
      {failed && <p role="alert">Could not update websites. Please retry.</p>}
      <fieldset disabled={pending} className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {review && <label>Keep imports{' '}
            <select className={selectStyle} value={review.days} onChange={event =>
              setConfirm({ action: 'retain', days: Number(event.target.value) as BrowserRetention })}>
              <option value="0">Forever</option>
              {[7, 30, 90].map(days => <option key={days} value={days}>{days} days</option>)}
            </select>
          </label>}
          <Button size="sm" variant="ghost" onClick={() => void update()}>Refresh websites</Button>
        </div>
        {review && !review.sites.length && <p>No imported websites.</p>}
        {!!review?.sites.length && <>
          <Input aria-label="Filter websites" placeholder="Filter websites" value={query}
            autoComplete="off" onChange={event => setQuery(event.target.value)} />
          <div className="max-h-64 overflow-y-auto">
            {sites?.slice(0, 100).map(({ domain, projectId }) => (
              <div key={domain} className="flex flex-wrap items-center gap-2 border-b border-border py-2">
                <span className="min-w-28 flex-1 break-all">{domain}</span>
                <select aria-label={'Project for ' + domain} className={selectStyle}
                  value={projects.some(p => p.id === projectId) ? projectId : ''}
                  onChange={event => void update({ action: 'map', domain, projectId: event.target.value })}>
                  <option value="">Unclassified</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name} ({p.classification})</option>)}
                </select>
                <Button size="sm" variant="ghost" aria-label={'Delete ' + domain}
                  onClick={() => setConfirm({ action: 'delete', domain })}>Delete</Button>
              </div>
            ))}
            {sites && sites.length > 100 && <p>Showing 100 matches. Narrow the filter to see more.</p>}
          </div>
          <Button size="sm" variant="outline" onClick={() => setConfirm({ action: 'delete' })}>
            Delete all imports
          </Button>
        </>}
      </fieldset>
      <ConfirmDialog open={!!confirm} onOpenChange={open => { if (!open) setConfirm(undefined) }}
        title={confirm?.action === 'retain' ? 'Change import retention?' : 'Delete imported history?'}
        description={confirm?.action === 'retain'
          ? confirm.days ? 'Permanently remove imports ended at least ' + confirm.days +
            ' days ago and apply this limit to future imports. Unused mappings are removed.'
            : 'Keep remaining and future imports indefinitely.'
          : 'Permanently delete imported visits and mappings for ' + (confirm?.domain ?? 'all websites') +
            '. Manual timers and extension history stay untouched. New visits can be imported later.'}
        confirmLabel={confirm?.action === 'retain' ? 'Apply limit' : 'Delete imports'}
        isPending={pending} onConfirm={() => update(confirm)} />
    </details>
  )
}
