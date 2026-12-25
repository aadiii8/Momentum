export interface Usage {
  source: 'app' | 'site'
  name: string
  startedAt: number
  endedAt: number
  projectId: string | null
  // Derived from the overlapping foreground executable, never persisted.
  browser?: string
  browserProject?: string | null
}

export const unknownBrowser = 'Browser (unknown)'
export const browsers = new Set(['brave','chrome','msedge','firefox','opera','vivaldi','chromium','arc','opera_gx','librewolf','waterfox','zen','browser',unknownBrowser])

// Split at changes of ownership. The website is more specific than the browser.
// Earlier segments regain ownership when a nested segment ends.
export function automaticTimeline(rows: Usage[], attributeBrowser = false): Usage[] {
  const points = rows.flatMap(row => row.endedAt <= row.startedAt ? [] : [
    { at: row.startedAt, row, start: true }, { at: row.endedAt, row, start: false },
  ]).sort((a, b) => a.at - b.at || a.row.name.localeCompare(b.row.name))
  const active = { site: new Set<Usage>(), app: new Set<Usage>() }
  const result: Usage[] = []
  let previous = 0
  for (const { at, row, start } of points) {
    const app = active.app.values().next().value
    // A browser blur event can arrive late. A site only supersedes browser time.
    const owner = app && !browsers.has(app.name) ? app : active.site.values().next().value ?? app
    if (owner && previous < at) {
      const browser = attributeBrowser && owner.source === 'site'
        ? app?.name ?? owner.browser ?? unknownBrowser : undefined
      const last = result.at(-1)
      if (last && last.endedAt === previous && last.name === owner.name && last.source === owner.source && last.browser === browser &&
          last.projectId === owner.projectId && (!browser || last.browserProject === (app?.projectId ?? null))) {
        last.endedAt = at
      } else {
        result.push({ ...owner, startedAt: previous, endedAt: at,
          ...(browser && {browser, browserProject: app?.projectId ?? null}) })
      }
    }
    if (start) active[row.source].add(row)
    else active[row.source].delete(row)
    previous = at
  }
  return result
}

export const applicationOf = (row: Usage) =>
  row.source === 'app' ? row.name : row.browser ?? unknownBrowser

// Only called for an open browser panel. Input is already range-clipped and deduplicated.
export function websiteBreakdown(timeline: Usage[], browser: string) {
  const totals = new Map<string, number>()
  let unclassified = 0
  for (const row of timeline) {
    if (applicationOf(row) !== browser) continue
    const ms = row.endedAt - row.startedAt
    if (row.source === 'app') unclassified += ms
    else totals.set(row.name, (totals.get(row.name) ?? 0) + ms)
  }
  const sites = [...totals].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]))
  return { sites, unclassified }
}
