import { expect, it } from 'vitest'
import { websiteReport } from './website-report'

const date = '2026-12-18'
const base = new Date(2026, 11, 18).getTime()
const minute = 60_000
const at = (minutes: number) => base + minutes * minute
const visit = (start: number, end: number, domain = 'example.org') =>
  ({ startedAt: at(start), endedAt: at(end), domain })

it('clips half-open visits and manual overlaps around local midnight', () => {
  const result = websiteReport(date, '2026-12-19',
    [visit(-15, 15), visit(1430, 1460), visit(2880, 2890), visit(-20, 0)],
    [{ ...visit(1435, 1450), pauseIntervals: [] }])
  expect(result.daily.map(d => [d.browserMs / minute, d.overlapMs / minute]))
    .toEqual([[25, 5], [20, 10]])
  expect(result.total.browserOnlyMs).toBe(30 * minute)
})

it('counts the union across duplicate imports, overlapping profiles and simultaneous timers', () => {
  const visits = [visit(10, 30, 'z.org'), visit(0, 15), visit(0, 15), visit(0, 10, 'a.org')]
  const records = [
    { ...visit(0, 20), pauseIntervals: [{ pausedAt: at(4), resumedAt: at(9) }] },
    { ...visit(8, 25), pauseIntervals: [{ pausedAt: at(23), resumedAt: null }] },
  ]
  const result = websiteReport(date, date, visits, records)
  expect(result.sites.map(s => [s.domain, s.browserMs / minute]))
    .toEqual([['z.org', 15], ['a.org', 10], ['example.org', 5]])
  expect(result.total).toEqual({ browserMs: 30 * minute, overlapMs: 19 * minute, browserOnlyMs: 11 * minute })
  expect(websiteReport(date, date, visits.reverse(), records.reverse())).toEqual(result)
})

it.each([[2, 8, '2026-03-08', 23], [10, 1, '2026-11-01', 25]] as const)(
  'uses local midnight across month %i day %i even when clocks change', (month, day, key, nyHours) => {
    const start = new Date(2026, month, day).getTime()
    const end = new Date(2026, month, day + 1).getTime()
    const result = websiteReport(key, key, [{
      domain: 'example.org', startedAt: start - 4 * 86400000, endedAt: end + 86400000,
    }], [])
    expect(result.total.browserMs).toBe(end - start)
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York') {
      expect(result.total.browserMs).toBe(nyHours * 3600000)
    }
  },
)

it('matches a minute-by-minute reference for intersecting intervals', () => {
  const visits = Array.from({ length: 90 }, (_, i) => {
    const start = (i * 137) % 1500 - 30
    return visit(start, start + i % 47, i % 2 ? 'a.org' : 'b.org')
  })
  const records = Array.from({ length: 33 }, (_, i) =>
    ({ ...visit(i * 40, i * 40 + 25), pauseIntervals: [] }))
  const result = websiteReport(date, date, visits, records)
  const minutes = Array.from({ length: 1440 }, (_, i) => at(i))
  const active = minutes.filter(t => visits.some(v => v.startedAt <= t && t < v.endedAt))
  const overlap = active.filter(t => records.some(r => r.startedAt <= t && t < r.endedAt))
  expect(result.total.browserMs).toBe(active.length * minute)
  expect(result.total.overlapMs).toBe(overlap.length * minute)
})
