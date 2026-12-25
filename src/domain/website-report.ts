import { enumerateDateKeys } from '@/domain/analytics'
import { getLocalDayWindow } from '@/domain/timer'
import type { PauseInterval } from '@/domain/models'

export interface WebsiteVisit {
  domain: string
  startedAt: number
  endedAt: number
  projectId?: string
}

interface ManualRecord {
  startedAt: number
  endedAt: number | null
  pauseIntervals: readonly PauseInterval[]
}

// Merge active portions of qualifying activities and focus sessions into a single timeline.
function activeWindows(records: readonly ManualRecord[]) {
  const spans: { start: number; end: number }[] = []
  for (const record of records) {
    const end = record.endedAt
    if (end === null) continue
    let start = record.startedAt
    for (const pause of [...record.pauseIntervals].sort((a, b) => a.pausedAt - b.pausedAt)) {
      const until = Math.min(end, pause.pausedAt)
      if (start < until) spans.push({ start, end: until })
      start = Math.max(start, pause.resumedAt ?? end)
    }
    if (start < end) spans.push({ start, end })
  }
  const merged: typeof spans = []
  for (const span of spans.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1)
    if (last && last.end >= span.start) last.end = Math.max(last.end, span.end)
    else merged.push(span)
  }
  return merged
}

function totals() {
  return { browserMs: 0, overlapMs: 0, browserOnlyMs: 0 }
}

export function websiteReport(startKey: string, endKey: string, visits: readonly WebsiteVisit[],
  records: readonly ManualRecord[]) {
  const daily = enumerateDateKeys(startKey, endKey).map(dateKey => ({
    dateKey, ...getLocalDayWindow(dateKey), ...totals(),
  }))
  const sites = new Map<string, ReturnType<typeof totals> & { domain: string; projectId?: string }>()
  const total = totals()
  const manual = activeWindows(records)
  let day = 0
  let span = 0
  let coveredUntil = daily[0]!.startMs

  // The earliest visit owns a collision across profiles. Break equal starts by domain.
  const ordered = [...visits].sort((a, b) => a.startedAt - b.startedAt ||
    (a.domain < b.domain ? -1 : a.domain > b.domain ? 1 : 0))
  for (const visit of ordered) {
    let start = Math.max(coveredUntil, visit.startedAt)
    while (start < visit.endedAt && day < daily.length) {
      const bucket = daily[day]!
      if (start >= bucket.endMs) {
        day++
        continue
      }
      const end = Math.min(bucket.endMs, visit.endedAt)
      let overlap = 0
      while (span < manual.length && manual[span]!.start < end) {
        const window = manual[span]!
        overlap += Math.max(0, Math.min(end, window.end) - Math.max(start, window.start))
        if (window.end > end) break
        span++
      }
      const site = sites.get(visit.domain) ?? {
        domain: visit.domain, projectId: visit.projectId, ...totals(),
      }
      sites.set(visit.domain, site)
      for (const row of [total, bucket, site]) {
        row.browserMs += end - start
        row.overlapMs += overlap
        row.browserOnlyMs += end - start - overlap
      }
      coveredUntil = end
      start = end
    }
  }
  return { total, daily, sites: [...sites.values()].sort((a, b) => b.browserMs - a.browserMs) }
}
