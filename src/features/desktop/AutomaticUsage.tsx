import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { classify, tracking, type Tracking } from '@/services/desktop'
import { useBrowserPanel } from '@/features/reports/BrowserUsage'
import { appName } from '@/domain/recorded-time'
import { useAppIcons } from './useRecorded'
import { applicationOf, unknownBrowser, type Usage } from '@/domain/desktop'
import { formatDurationHms } from '@/domain/timer'
import { websiteReport } from '@/domain/website-report'
import type { RangeAnalyticsSummary } from '@/domain/analytics'
import type { Category } from '@/domain/models'

export function TrackingControls() {
  const [state, set] = useState<Tracking>()
  const [error, fail] = useState(false)
  async function refresh(enabled?: boolean) {
    if (enabled === undefined && document.hidden) return
    try {
      const next=await tracking(enabled)
      if(enabled!==undefined) window.dispatchEvent(new Event('tracking-change'))
      set(prev=>prev?.paired===next.paired && prev.enabled===next.enabled ? prev : next)
      fail(false)
    } catch { fail(true) }
  }
  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => void refresh(), 6000)
    return () => clearInterval(id)
  }, [])
  return <section className="space-y-2 rounded-[6px] border border-border bg-card p-4 text-xs">
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-sm font-medium">Automatic tracking</h2>
      <Button disabled={!state} size="sm" variant="outline" onClick={() => void refresh(!state?.enabled)}>
        {state?.enabled ? 'Pause tracking' : 'Enable tracking'}
      </Button>
    </div>
    <p className="text-muted-foreground">Records foreground app names and connected website domains locally.
      Pauses while idle or in private mode. Closing the window keeps momentum in the tray.</p>
    <p>{state?.paired ? 'Brave connected' : 'Brave disconnected · In the extension, enable tracking and choose Windows desktop → Connect desktop.'}</p>
    <p className="text-muted-foreground">Use Reports to assign apps and websites to projects.
      Automatic history is separate from manual backups and resets.</p>
    {error && <p role="alert">Could not update tracking. Check local storage.</p>}
  </section>
}

function Empty({ error }: { error: boolean }) {
  return <p className="py-3 text-xs text-muted-foreground">
    {error ? 'Unable to read automatic history.' : 'No automatic activity in this range.'}{' '}
    <Link className="text-primary" to="/settings">Tracking settings</Link>
  </p>
}

export function AutomaticReport({ summary, projects, source, timeline, refresh }: {
  timeline: Usage[]; refresh: () => void
  summary: RangeAnalyticsSummary; projects: Record<string, Category>; source: Usage['source']
}) {
  const withPanel = useBrowserPanel(timeline)
  const [failed, fail] = useState(false)
  const [limit, setLimit] = useState(60)
  const report = useMemo(() => {
    const visits = timeline.filter(row => source === 'app' || row.source === 'site').map(row => ({
      domain: source === 'app' ? applicationOf(row) : row.name,
      projectId: (source==='app' && row.source==='site' ? row.browserProject : row.projectId) ?? undefined,
      startedAt: row.startedAt, endedAt: row.endedAt,
    }))
    return websiteReport(summary.startDateKey, summary.endDateKey, visits,
      [...summary.activitiesInRange, ...summary.focusSessionsInRange])
  }, [timeline, source, summary])
  const icons = useAppIcons(source==='app' ? report.sites.slice(0,limit).map(row=>row.domain) : [])
  if (!report.sites.length) return <Empty error={false} />
  const choices = Object.values(projects).filter(p => !p.isArchived)
  async function assign(name: string, id: string) {
    try { await classify(source, name, id); refresh(); fail(false) } catch { fail(true) }
  }
  return <div className="space-y-3 text-xs">
    <p className="text-muted-foreground">Website time is included in browser totals. Overlap shows time also logged by a manual timer or focus session.</p>
    {failed && <p role="alert">Could not save the project rule.</p>}
    {['Usage', 'Daily breakdown'].map(section => <div key={section} className="max-h-96 overflow-auto rounded-[6px] border border-border bg-card">
      <table className="w-full text-right tabular-nums [&_td]:p-2 [&_th]:p-2 [&_tr]:border-b [&_tr]:border-border">
        <thead className="sticky top-0 bg-card text-muted-foreground"><tr>
          <th className="text-left">{section}</th>{section === 'Usage' && <th className="text-left">Project rule</th>}
          <th>Total</th><th>Overlap</th><th>Automatic only</th>
        </tr></thead>
        <tbody>
          {section === 'Usage' && <tr><th colSpan={2} className="text-left">All {source === 'app' ? 'applications' : 'websites'}</th>
            <td>{formatDurationHms(report.total.browserMs)}</td><td>{formatDurationHms(report.total.overlapMs)}</td><td>{formatDurationHms(report.total.browserOnlyMs)}</td></tr>}
          {(section === 'Usage' ? report.sites.slice(0, limit) : report.daily).map(row => (
            <tr key={'domain' in row ? row.domain : row.dateKey}>
              <td className="break-all text-left">{'domain' in row ? source==='site' ? row.domain :
                withPanel(row.domain, <>
                  {icons[row.domain] ? <img alt="" src={icons[row.domain]} width={18} height={18}/> :
                    <span className="monogram">{appName(row.domain)[0]}</span>}
                  {appName(row.domain)}
                </>, 'flex items-center gap-2 text-left') : row.dateKey}</td>
              {'domain' in row && <td className="text-left">
                <select disabled={row.domain===unknownBrowser} className="max-w-52 rounded border border-border bg-card p-1" aria-label={'Project for ' + row.domain}
                  value={choices.some(p => p.id === row.projectId) ? row.projectId : ''}
                  onChange={event => void assign(row.domain, event.target.value)}>
                  <option value="">Unclassified</option>
                  {choices.map(p => <option value={p.id} key={p.id}>{p.name} ({p.classification})</option>)}
                </select>
              </td>}
              <td>{formatDurationHms(row.browserMs)}</td><td>{formatDurationHms(row.overlapMs)}</td>
              <td>{formatDurationHms(row.browserOnlyMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {section === 'Usage' && report.sites.length > limit &&
        <Button variant="ghost" size="sm" onClick={() => setLimit(n => n + 60)}>Show more</Button>}
    </div>)}
  </div>
}
