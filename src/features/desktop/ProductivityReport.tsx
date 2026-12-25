import { appName } from '@/domain/recorded-time'
import { trackingNow } from '@/domain/tracking-clock'
import { useEffect, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { Button } from '@/components/ui/button'
import { aggregateRangeAnalytics, computeDailyGoalProgress, enumerateDateKeys } from '@/domain/analytics'
import { DEFAULT_MIN_SESSION_THRESHOLD_MS } from '@/domain/defaults'
import type { Category } from '@/domain/models'
import { goalStreak, periods, productivity, score, type Totals } from '@/domain/productivity'
import { formatClockParts, formatDurationHms as duration, getLocalDayWindow } from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'
import { options, usage } from '@/services/desktop'
import { useSettingsStore } from '@/stores/settings-store'

const pct = (t: Totals) => t.total ? score(t) + '%' : '—'

const shades = ['#242424', '#2e2e2e', '#666666', '#666666', '#e5e5e5']
function shade(ms: number, peak: number) {
  return ms > 0 ? shades[Math.ceil(4 * ms / peak)] : shades[0]
}

export function ProductivityReport({ start, end, projects }: {
  start: string; end: string; projects: Record<string, Category>
}) {
  const repos = useRepositories()
  const settings = useSettingsStore(s => s.settings)
  const week = settings?.weekStartsOn ?? 1
  const today = formatLocalDateKey(trackingNow())
  const anchor = end > today ? today : end
  const clock = (n: number) => formatClockParts(n, 0, settings?.timeFormat ?? '12h')
  const [error, fail] = useState(false)
  const [revision, refresh] = useState(0)

  async function load() {
    const ranges = periods(start, anchor, week)
    const keys = enumerateDateKeys(ranges.history, anchor)
    const [policy, data, activities, focusSessions, goals] = await Promise.all([
      options(), usage(getLocalDayWindow(ranges.first).startMs, getLocalDayWindow(anchor).endMs),
      repos.activities.listByDateRange(ranges.history, anchor),
      repos.focusSessions.listByDateRange(ranges.history, anchor),
      Promise.all(keys.map(k => repos.dailyGoals.getEffectiveForDate(k))),
    ])
    const stats = productivity(data, projects, policy, start, anchor, week)
    const manual = aggregateRangeAnalytics({ activities, focusSessions, categories: Object.values(projects),
      startDateKey: ranges.history, endDateKey: anchor,
      minSessionThresholdMs: settings?.minSessionThresholdMs ?? DEFAULT_MIN_SESSION_THRESHOLD_MS, nowMs: trackingNow() })
    const history = manual.dailyTrend.map((day, i) => {
      const goal = computeDailyGoalProgress(goals[i] ?? null, day.productiveMs, day.focusMs)
      const metrics = goal ? [goal.productivity, goal.focus].filter(m => m.targetMs > 0) : []
      return { ...day, goal, met: metrics.length > 0 && metrics.every(m => m.isMet) }
    })
    const streak = goalStreak(history.map(h => h.met), anchor === today)
    return { stats, history, streak, policy }
  }
  const [snapshot, set] = useState<Awaited<ReturnType<typeof load>>>()
  useEffect(() => {
    if (start > anchor) return
    let active = true
    let busy = false
    const update = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const value = await load()
        if (active) { set(value); fail(false) }
      } catch { if (active) fail(true) }
      finally { busy = false }
    }
    void update()
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus',update)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus',update)
    }
  }, [start, anchor, projects, week, revision, repos, settings])

  if (start > anchor) return <p>No recorded activity in future dates.</p>
  if (error) return <p role="alert">Unable to read tracking data. <button onClick={() => refresh(v => v + 1)}>Retry</button></p>
  if (!snapshot) return <div aria-busy="true" className="min-h-40" />
  const { stats, history, streak, policy } = snapshot
  const t = stats.selected
  const best = stats.hours.map((h,i) => ({ ...h, i })).filter(h => h.productive > 0)
    .sort((a,b) => b.productive - a.productive).slice(0,3)
  const dates = [...stats.days].filter(([k]) => k >= stats.ranges.history)
  const productiveStreak = goalStreak(dates.map(([,d]) => d.productive >= policy.deep * 60000), anchor === today)
  const peak = Math.max(...dates.map(([,d]) => d.total))
  const hourly = Math.max(...stats.grid.flat().map(h => h.productive))
  return <section className="space-y-4 text-xs tabular-nums [&_h2]:text-[13px] [&_h2]:font-medium">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2>Automatic activity · {start} – {anchor}</h2>
      <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => refresh(v => v + 1)}>Refresh</Button>
      </div>
    </div>

    <p className="text-muted-foreground">Score is productive time divided by tracked time. Website visits take priority over apps.
      Unclassified time and breaks are neutral. Calendar periods end on {anchor}.</p>
    <div className="grid grid-cols-2 gap-3 border-y border-border py-3 md:grid-cols-4">
      {([['Day', stats.day], ['Week to date', stats.week], ['Month to date', stats.month], ['Selected range', t]] as const)
        .map(([label, value]) => <div key={label}><div className="text-muted-foreground">{label}</div>
          <div className="my-1 text-xl font-medium">{pct(value)}</div>{duration(value.productive)} productive</div>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><h2>Selected range</h2>
        {(['productive','neutral','distracting'] as const).map(kind => <div key={kind} className="flex justify-between">
          <span className="capitalize">{kind}</span><span>{duration(t[kind])}</span></div>)}
        <p>Deep work · {duration(t.deep)}</p>
        <p className="text-muted-foreground">At least {policy.deep} productive minutes. Gaps up to {policy.gap}s are allowed and excluded from time. Other activity ends a run.</p>
        <p>{t.switches} context switches · {t.total ? (t.switches * 3600000 / t.total).toFixed(1) + ' per active hour' : '—'}</p>
      </div>
      <div className="space-y-2"><h2>Comparisons</h2>
        <div className="grid grid-cols-3 gap-2 text-right"><span /><span>Score</span><span>Productive</span>
          {([['Day',stats.day],['Previous day',stats.yesterday],['Week to date',stats.week],['Prior week¹',stats.priorWeek]] as const)
            .map(([name,v]) => <div className="contents" key={name}><span className="text-left">{name}</span>
              <span>{pct(v)}</span><span>{v.total ? duration(v.productive) : '—'}</span></div>)}
        </div>
        <p className="text-muted-foreground">¹ Same weekdays. A dash means no recorded time.</p>
        <p>Most productive hours · {best.map(h => clock(h.i) + ' (' + duration(h.productive) + ')').join(', ') || 'No productive time recorded'}</p>
      </div>
    </div>
    {(policy.dailyLimit > 0 || stats.budgets.length > 0) && policy.rules.some(r => r.kind === 'distracting') &&
      <div className="space-y-2 border-y border-border py-3">
        <h2>Distraction limits · {anchor}</h2>
        {[...(policy.dailyLimit ? [{source:'all', name:'All distractions', spent:stats.day.distracting, limit:policy.dailyLimit}] : []),
          ...stats.budgets].map(b => <div key={b.source + b.name} className="flex items-center justify-between gap-3">
            <span className="truncate">{b.name}</span>
            <span>{duration(b.spent)} / {b.limit} min{b.spent >= b.limit * 60000 ? ' · Limit reached' : ''}</span>
          </div>)}
      </div>}
    <h2>Productive time by local hour</h2>
    <div className="grid gap-1 text-[10px] text-muted-foreground" style={{gridTemplateColumns:'34px repeat(24,minmax(0,1fr))'}}>
      <span />{stats.hours.map((_,i) => <span key={i} className="whitespace-nowrap">{i % 3 === 0 ? clock(i).replace(':00 ', ' ') : ''}</span>)}
      {Array.from({ length:7 }, (_,i) => (i+week)%7).map(d => <div className="contents" key={d}>
        <span>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]}</span>
        {stats.grid[d]!.map((hour,i) => <span key={i} className="h-4 rounded-sm"
          style={{backgroundColor:shade(hour.productive,hourly)}}
          title={clock(i) + ' · ' + duration(hour.productive) + ' productive / ' + duration(hour.total) + ' tracked'} />)}
      </div>)}
    </div>
    <h2>Calendar activity · last 90 days through {anchor}</h2>
    <div className="flex gap-3">
      <div className="grid grid-flow-col grid-rows-7 gap-1" style={{ gridAutoColumns:'14px' }}>
        {dates.map(([day,value], i) => <span key={day} className="h-3.5 rounded-sm"
          style={{backgroundColor:shade(value.total,peak), gridRowStart:i===0 ? (new Date(day+'T12:00:00').getDay()+7-week)%7+1 : undefined}}
          title={day+' · '+duration(value.total)+' · '+pct(value)} />)}
      </div>
      <div className="space-y-2 text-muted-foreground">
        <p>{stats.ranges.history} – {anchor}</p><p>Brighter cells indicate more time.</p>
        <p>Productivity streak · {productiveStreak.current} days with at least {policy.deep} productive minutes</p>
        <p>Goals met · {streak.current} consecutive days</p><p>Best in 90 days · {streak.best} days</p>
      </div>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {(['app','site'] as const).map(source => <div key={source}>
        <h2>{source === 'app' ? 'Application' : 'Website'} usage trends</h2>
        <div className="mt-2 grid max-h-72 grid-cols-[1fr_auto_auto] gap-2 overflow-auto text-right">
          <span /><span>Selected</span><span>Prior range</span>
          {stats.top.filter(r=>r.source===source).map(item=><div className="contents" key={item.name}>
            <span className="truncate text-left" title={item.kind}>{source==='app' ? appName(item.name) : item.name}</span>
            <span>{duration(item.current)}</span><span>{duration(item.prior)}</span>
          </div>)}
        </div>
      </div>)}
    </div>
    <p className="text-muted-foreground">Ranked by usage. Prior range is the preceding equal number of calendar days, starting {stats.ranges.previous}.</p>
    <h2>Daily history · last 90 days</h2>
    <p className="text-muted-foreground">Goals follow manual Reports and Focus, using date overrides or the current template. All active targets must be met. An unfinished today preserves yesterday’s streak.</p>
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-right [&_td]:py-1.5 [&_tr]:border-b [&_tr]:border-border">
        <thead className="sticky top-0 bg-background"><tr><th className="text-left">Date</th><th>Score</th><th>Deep work</th><th>Productivity goal</th><th>Focus goal</th><th>Met</th></tr></thead>
        <tbody>{[...history].reverse().map(h => {
          const d = stats.days.get(h.dateKey)!
          return <tr key={h.dateKey}><td className="text-left">{h.dateKey}</td><td>{pct(d)}</td><td>{duration(d.deep)}</td>
            {[h.goal?.productivity,h.goal?.focus].map((m,i) => <td key={i}>{m?.targetMs ? m.percentage + '%' : '—'}</td>)}
            <td>{h.met ? 'Yes' : h.goal && (h.productiveMs || h.focusMs || h.totalTrackedMs) ? 'No' : '—'}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}
