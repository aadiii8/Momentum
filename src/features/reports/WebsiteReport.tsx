import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useRepositories } from '@/app/RepositoryContext'
import { Button } from '@/components/ui/button'
import type { RangeAnalyticsSummary } from '@/domain/analytics'
import type { Category } from '@/domain/models'
import { formatDurationHms, getLocalDayWindow } from '@/domain/timer'
import { websiteReport, type WebsiteVisit } from '@/domain/website-report'

type Totals = ReturnType<typeof websiteReport>['total']

function Times({ row }: { row: Totals }) {
  return <>
    <td className="px-3 py-2">{formatDurationHms(row.browserMs)}</td>
    <td className="px-3 py-2">{formatDurationHms(row.overlapMs)}</td>
    <td className="px-3 py-2">{formatDurationHms(row.browserOnlyMs)}</td>
  </>
}

export function WebsiteReport({ summary, projects }: {
  summary: RangeAnalyticsSummary
  projects: Record<string, Category>
}) {
  const { browserImports } = useRepositories()
  const [siteLimit, setSiteLimit] = useState(50)
  const [visits, setVisits] = useState<WebsiteVisit[] | null>()
  const { startDateKey, endDateKey } = summary
  useEffect(() => browserImports.watchVisits(
    getLocalDayWindow(startDateKey).startMs, getLocalDayWindow(endDateKey).endMs,
    setVisits, () => setVisits(null),
  ), [browserImports, startDateKey, endDateKey])

  const report = useMemo(() => visits && websiteReport(startDateKey, endDateKey, visits,
    [...summary.activitiesInRange, ...summary.focusSessionsInRange]),
  [startDateKey, endDateKey, visits, summary])

  if (report === undefined) return <div className="min-h-32" aria-busy="true" />
  if (!report) return <p role="alert" className="text-sm">Could not load website history.</p>
  if (!report.sites.length) return (
    <p className="py-6 text-center text-[13px] text-muted-foreground">
      No imported visits in this range.{' '}
      <Link to="/settings" className="text-primary underline">Manage browser imports</Link>
    </p>
  )
  return (
    <div className="space-y-4 text-[13px]">
      <p className="text-xs text-muted-foreground">
        Overlap is browsing during logged activities or focus sessions included in Reports.
        Browser-only time excludes that overlap. Manual totals and goals stay unchanged.
      </p>
      {(['Websites', 'Daily breakdown'] as const).map(label => (
        <div key={label} className="max-h-96 overflow-auto rounded-[6px] border border-border bg-card">
          <table aria-label={label} className="w-full text-right tabular-nums">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr className="border-b border-border [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                <th className="w-full text-left">{label}</th>
                <th>Browser</th><th>Overlap</th><th className="whitespace-nowrap">Browser only</th>
              </tr>
            </thead>
            <tbody>
              {label === 'Websites' ? <>
                <tr className="border-b border-border font-medium">
                  <th className="px-3 py-2 text-left">All websites</th>
                  <Times row={report.total} />
                </tr>
                {report.sites.slice(0, siteLimit).map(site => {
                  const project = site.projectId && projects[site.projectId]
                  return (
                    <tr key={site.domain} className="border-b border-border last:border-0">
                      <th scope="row" className="min-w-40 break-all px-3 py-2 text-left font-normal">
                        {site.domain}
                        <span className="block text-xs text-muted-foreground">
                          {project && !project.isArchived
                            ? project.name + ' / ' + project.classification : 'Unclassified'}
                        </span>
                      </th>
                      <Times row={site} />
                    </tr>
                  )
                })}
                {siteLimit < report.sites.length && (
                  <tr>
                    <td colSpan={4} className="text-center">
                      <Button variant="ghost" size="sm" onClick={() => setSiteLimit(limit => limit + 50)}>
                        Show more websites ({report.sites.length - siteLimit} remaining)
                      </Button>
                    </td>
                  </tr>
                )}
              </> : report.daily.map(day => (
                <tr key={day.dateKey} className="border-b border-border last:border-0">
                  <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-normal">{day.dateKey}</th>
                  <Times row={day} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
