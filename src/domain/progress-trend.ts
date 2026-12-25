import { automaticTimeline, type Usage } from './desktop'
import { usageKind, type Policy } from './productivity'
import type { Category } from './models'
import { formatLocalDateKey } from './validation'
import { getLocalDayWindow } from './timer'
import { taskProgress, type Group } from './task-progress'

type Time = { productive: number; total: number }
export function daysOfUsage(rows: Usage[], projects: Record<string, Category>, policy: Policy, project = '') {
  const days = new Map<string, Time>()
  for (const row of automaticTimeline(rows, true)) {
    if (project && (row.projectId ?? row.browserProject) !== project) continue
    const productive = usageKind(row, projects, policy) === 'productive'
    let at = row.startedAt
    while (at < row.endedAt) {
      const key = formatLocalDateKey(at)
      const end = Math.min(getLocalDayWindow(key).endMs, row.endedAt)
      if (end <= at) break
      const d = days.get(key) ?? { productive: 0, total: 0 }
      d.total += end - at
      if (productive) d.productive += end - at
      days.set(key, d)
      at = end
    }
  }
  return days
}

export function progressTrend(first: string, last: string, groups: Group[], days: Map<string, Time>) {
  const bars = taskProgress(groups, first, last).bars
  const buckets = new Map<string, Time>()
  for (const [day, t] of days) {
    const key = day.slice(0, bars[0]?.date.length ?? 10)
    const row = buckets.get(key) ?? { productive: 0, total: 0 }
    row.productive += t.productive
    row.total += t.total
    buckets.set(key, row)
  }
  return bars.map((b) => {
    const time = buckets.get(b.date)
    const done = b.completed + b.late
    const total = done + b.pending + b.missed
    return {
      date: b.date,
      completed: done,
      pending: b.pending,
      missed: b.missed,
      tasks: total ? Math.round((done * 100) / total) : null,
      productivity: time?.total ? Math.round((time.productive * 100) / time.total) : null,
    }
  })
}
