import { it, expect } from 'vitest'
import { daysOfUsage, progressTrend } from './progress-trend'
import type { Policy } from './productivity'

it('compares assignments with deduplicated foreground time and preserves gaps', () => {
  const t = new Date(2026, 1, 2).getTime()
  const policy = {
    rules: [{ name: 'example.org', source: 'site', kind: 'productive', limit: 0 }],
  } as Policy
  const times = daysOfUsage(
    [
      { source: 'app', name: 'brave', projectId: null, startedAt: t - 1000, endedAt: t + 3000 },
      { source: 'site', name: 'example.org', projectId: null, startedAt: t - 1000, endedAt: t + 1000 },
    ],
    {},
    policy,
  )
  const group = { day: '2026-02-02', done: 2, late: 1, missed: 1, total: 4, label: 0, project: '' }
  const days = progressTrend('2026-02-01', '2026-02-07', [group], times)
  expect(days[0]).toMatchObject({ productivity: 100, tasks: null })
  expect(days[1]).toMatchObject({ productivity: 33, tasks: 50 })
  expect(days[2]).toMatchObject({ productivity: null, tasks: null })
  const year = progressTrend('2026-01-01', '2026-12-31', [group], times)
  expect(year[1]).toEqual({ date: '2026-02', completed: 2, pending: 1, missed: 1, tasks: 50, productivity: 50 })
})

it('filters projects after resolving browser overlap, including inherited mappings', () => {
  const t = new Date(2026, 1, 2).getTime()
  const result = daysOfUsage([
    { source: 'app', name: 'brave', projectId: 'a', startedAt: t, endedAt: t + 6000 },
    { source: 'site', name: 'work.org', projectId: 'b', startedAt: t, endedAt: t + 3000 },
    { source: 'site', name: 'docs.org', projectId: null, startedAt: t + 3000, endedAt: t + 5000 },
  ], {}, {rules: []} as unknown as Policy, 'a')
  expect(result.get('2026-02-02')?.total).toBe(3000)
})
