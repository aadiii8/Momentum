import { enumerateDateKeys, getDateRangeForPreset, shiftDateKey } from '@/domain/analytics'
import { automaticTimeline, type Usage } from '@/domain/desktop'
import type { Category, WeekStartDay } from '@/domain/models'
import { getLocalDayWindow } from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'

export type Kind = 'productive' | 'neutral' | 'distracting'
export type Rule = { source: Usage['source']; name: string; kind: Kind | 'exclude'; limit: number }
export interface Policy {
  private: boolean; startup: boolean; tray: boolean; idle: number
  notifications: boolean; dailyLimit: number; continuous: number
  retention: number; deep: number; gap: number; rules: Rule[]
}

export function usageKind(row: Usage, projects: Record<string, Category>, policy: Policy): Kind {
  const explicit = policy.rules.find(r => r.name === row.name && r.source === row.source)
  if (explicit && explicit.kind !== 'exclude') return explicit.kind
  const id = row.projectId ?? row.browserProject
  const project = id && projects[id]
  return project && !project.isArchived && project.classification === 'productive' ? 'productive' : 'neutral'
}

function empty() {
  return { productive: 0, neutral: 0, distracting: 0, total: 0, switches: 0, deep: 0 }
}
export type Totals = ReturnType<typeof empty>

export function score(t: Totals) {
  return t.total ? Math.round(100 * t.productive / t.total) : null
}

export function periods(start: string, end: string, weekStart: WeekStartDay) {
  const week = getDateRangeForPreset('thisWeek', end, weekStart).startDateKey
  const previous = shiftDateKey(start, -enumerateDateKeys(start, end).length)
  const month = end.slice(0, 8) + '01'
  const history = shiftDateKey(end, -89)
  return { week, month, previous, history, first: previous < history ? previous : history }
}

function segmentTotals(days: Map<string, Totals>, first: string, last: string) {
  const total = empty()
  for (const [key, row] of days) {
    if (key < first || key > last) continue
    for (const metric of Object.keys(total) as (keyof Totals)[]) total[metric] += row[metric]
  }
  return total
}

export function productivity(records: Usage[], projects: Record<string, Category>, policy: Policy,
  start: string, end: string, weekStart: WeekStartDay) {
  const ranges = periods(start, end, weekStart)
  const days = new Map(enumerateDateKeys(ranges.first, end).map(key => [key, empty()]))
  const hours = Array.from({ length: 24 }, empty)
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, empty))
  const budgets = policy.rules.filter(r => r.kind === 'distracting' && r.limit > 0)
    .map(r => ({ ...r, spent: 0 }))
  const names = new Map<string, { name: string; source: Usage['source']; current: number; prior: number; kind: Kind }>()
  const timeline = automaticTimeline(records,true)
  let previous: Usage | undefined
  let run: { day: Totals; ms: number }[] = []
  let runMs = 0
  function finish() {
    if (runMs >= policy.deep * 60000) for (const { day, ms } of run) day.deep += ms
    run = []
    runMs = 0
  }
  for (const row of timeline) {
    const kind = usageKind(row, projects, policy)
    const gap = previous ? row.startedAt - previous.endedAt : Infinity
    if (kind !== 'productive' || gap > policy.gap * 1000) finish()
    const first = days.get(formatLocalDateKey(row.startedAt))
    if (first && previous && gap <= 5000 && (row.name !== previous.name || row.source !== previous.source || row.browser !== previous.browser)) first.switches++
    previous = row
    let from = row.startedAt
    while (from < row.endedAt) {
      const time = new Date(from)
      const key = formatLocalDateKey(from)
      const hour = time.getHours()
      // Advance in real elapsed time, including both copies of a repeated local hour.
      const until = Math.min(row.endedAt, from + 3600000 - time.getMinutes() * 60000 -
        time.getSeconds() * 1000 - time.getMilliseconds(), getLocalDayWindow(key).endMs)
      if (until <= from) break
      const ms = until - from
      from = until
      const day = days.get(key)
      if (!day) continue
      if (key === end && kind === 'distracting') {
        const budget = budgets.find(b => b.source === row.source && b.name === row.name)
        if (budget) budget.spent += ms
      }
      day[kind] += ms
      day.total += ms
      if (kind === 'productive') {
        run.push({ day, ms })
        runMs += ms
      }
      if (key < ranges.previous) continue
      // App and site trends are two views of the same time. Only the
      // foreground owner contributes to daily, hourly and classification totals.
      if (row.browser) {
        const id = 'app:' + row.browser
        const app = names.get(id) ?? { name: row.browser, source: 'app' as const, current: 0, prior: 0,
          kind: usageKind({ ...row, source:'app', name:row.browser, projectId:row.browserProject ?? null }, projects, policy) }
        names.set(id, app)
        app[key < start ? 'prior' : 'current'] += ms
      }
      const id = row.source + ':' + row.name
      const item = names.get(id) ?? { name: row.name, source: row.source, current: 0, prior: 0, kind }
      names.set(id, item)
      if (key < start) { item.prior += ms; continue }
      item.current += ms
      hours[hour]![kind] += ms
      hours[hour]!.total += ms
      grid[time.getDay()]![hour]![kind] += ms
      grid[time.getDay()]![hour]!.total += ms
    }
  }
  finish()
  const sum = (a: string, b: string) => segmentTotals(days, a, b)
  return {
    days, hours, grid, ranges, budgets,
    top: [...names.values()].sort((a, b) => b.current - a.current || b.prior - a.prior),
    selected: sum(start, end), day: sum(end, end), yesterday: sum(shiftDateKey(end, -1), shiftDateKey(end, -1)),
    week: sum(ranges.week, end), priorWeek: sum(shiftDateKey(ranges.week, -7), shiftDateKey(end, -7)),
    month: sum(ranges.month, end),
  }
}

export function goalStreak(met: boolean[], skipOpenDay: boolean) {
  let current = 0
  let best = 0
  for (const [i, hit] of met.entries()) {
    if (!hit && skipOpenDay && i === met.length - 1) break
    current = hit ? current + 1 : 0
    best = Math.max(best, current)
  }
  return { current, best }
}
