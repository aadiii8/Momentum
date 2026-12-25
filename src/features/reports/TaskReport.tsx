import ProgressTrend from './ProgressTrend'
import { useEffect, useState } from 'react'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRepositories } from '@/app/RepositoryContext'
import { shiftDateKey } from '@/domain/analytics'
import { move, periods, periodStart, type Period } from '@/domain/planner'
import { taskProgress, type Counts, type Group } from '@/domain/task-progress'
import { usePlannerDay } from '@/features/planner/usePlannerDay'
import { useSettingsStore } from '@/stores/settings-store'
import { plan } from '@/services/planner'

const tooltip = { background: '#121212', border: '1px solid #333', borderRadius: 4, fontSize: 12 }
const ink = ['#f2f2f2', '#aaa', '#666', '#343434']
type Data = { groups: Group[]; labels: { id: number; name: string }[] }
function Ranking({
  title,
  rows,
  names,
}: {
  title: string
  rows: Map<string, Counts>
  names: Map<string, string>
}) {
  const [all, expand] = useState(false)
  const list = [...rows].sort((a, b) => b[1].total - a[1].total)
  return (
    <div>
      <h2>{title}</h2>
      {list.slice(0, all ? undefined : 6).map(([id, r]) => (
        <div
          key={id}
          className="task-rank"
          title={
            r.done +
            ' completed (' +
            r.late +
            ' late), ' +
            r.missed +
            ' not done, ' +
            (r.total - r.done - r.missed) +
            ' pending'
          }
        >
          <span className="truncate">
            {names.get(id) ?? (!id || id === '0' ? 'Unassigned' : 'Archived')}
          </span>
          <progress value={r.done} max={r.total} />
          {r.done} / {r.total}
        </div>
      ))}
      {list.length > 6 && <button onClick={() => expand(!all)}>{all ? 'Show less' : 'Show all'}</button>}
    </div>
  )
}

export default function TaskReport() {
  const today = usePlannerDay()
  const repos = useRepositories()
  const starts = useSettingsStore((s) => s.settings?.weekStartsOn ?? 1)
  const [anchor, jump] = useState('')
  const [period, choose] = useState<Period | 'Custom'>('Weekly')
  const [range, setRange] = useState([today, today] as const)
  const [project, filter] = useState('')
  const [label, tag] = useState(0)
  const [projects, setProjects] = useState(new Map<string, string>())
  const [error, fail] = useState('')
  const [data, set] = useState<Data>()
  const first = period === 'Custom' ? range[0] : periodStart(anchor || today, period, starts)
  const last = period === 'Custom' ? range[1] : shiftDateKey(move(first, period, 1), -1)
  const valid = first >= '1900-01-01' && last <= '2199-12-31' && first <= last
  useEffect(() => {
    void repos.categories
      .getAll({ includeArchived: true })
      .then((rows) => setProjects(new Map(rows.map((r) => [r.id, r.name]))))
      .catch((e) => fail(String(e)))
  }, [repos])
  useEffect(() => {
    if (!valid) return
    let live = true
    fail('')
    set(undefined)
    plan<Data>('analytics', { first, last, project, label })
      .then((d) => {
        if (live) set(d)
      })
      .catch((e) => {
        if (live) fail(String(e))
      })
    return () => {
      live = false
    }
  }, [first, last, project, label, today, valid])
  const [labels, remember] = useState<Data['labels']>([])
  useEffect(() => {
    if (data) remember(data.labels)
  }, [data])
  const stats = data && valid ? taskProgress(data.groups, first, last) : null
  const slices = stats
    ? [
        { name: 'On time', value: stats.onTime },
        { name: 'Completed late', value: stats.late },
        { name: 'Not done', value: stats.missed },
        { name: 'Pending', value: stats.pending },
      ]
    : []
  return (
    <div className="task-stats">
      <div className="task-controls">
        <div className="segments">
          {[...periods, 'Custom' as const].map((p) => (
            <button key={p} aria-pressed={p === period} onClick={() => choose(p)}>
              {p}
            </button>
          ))}
        </div>
        <select aria-label="Report project" value={project} onChange={(e) => filter(e.target.value)}>
          <option value="">All projects</option>
          {[...projects].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select aria-label="Report category" value={label} onChange={(e) => tag(+e.target.value)}>
          <option value="0">All categories</option>
          {labels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      <div className="task-controls">
        {period === 'Custom' ? (
          <>
            <input
              type="date"
              aria-label="From"
              value={first}
              onChange={(e) => setRange([e.target.value, last])}
            />
            through
            <input
              type="date"
              aria-label="Through"
              value={last}
              onChange={(e) => setRange([first, e.target.value])}
            />
          </>
        ) : (
          <>
            <button aria-label="Previous period" onClick={() => jump(move(first, period, -1))}>
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              aria-label="Report date"
              value={anchor || today}
              onChange={(e) => jump(e.target.value)}
            />
            <button aria-label="Next period" onClick={() => jump(move(first, period, 1))}>
              <ChevronRight size={16} />
            </button>
            {first !== last && (
              <span>
                {first} – {last}
              </span>
            )}
            {anchor && <button onClick={() => jump('')}>Today</button>}
          </>
        )}
      </div>
      {(!valid || error) && <p role="alert">{!valid ? 'Choose a valid date range.' : error}</p>}
      {data&&valid&&period!=='Daily'&&period!=='Custom'&&<ProgressTrend key={first+last} first={first} last={last} project={project} groups={data.groups}/>}
      {stats &&
        (stats.total === 0 ? (
          <p>No tasks assigned in this range.</p>
        ) : (
          <>
            <div className="task-totals">
              <div className="relative">
                <PieChart width={126} height={126}>
                  <Pie
                    data={slices}
                    dataKey="value"
                    innerRadius={46}
                    outerRadius={59}
                    stroke="#090909"
                    isAnimationActive={false}
                  >
                    {slices.map((s, i) => (
                      <Cell key={s.name} fill={ink[i]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltip}
                    itemStyle={{ color: 'white' }}
                    isAnimationActive={false}
                  />
                </PieChart>
                <div className="absolute inset-0 pointer-events-none grid place-content-center text-center">
                  <strong>{stats.total}</strong>Assigned
                </div>
              </div>
              <div className="grow">
                <h2>{stats.done} completed</h2>
                {slices.map((s, i) => (
                  <div key={s.name} className="task-key">
                    <i style={{ background: ink[i] }} />
                    {s.name}
                    <b>{s.value}</b>
                  </div>
                ))}
              </div>
              <div>
                <strong>{stats.rate === null ? '—' : stats.rate + '%'}</strong> on time
                <p>
                  {stats.onTime} of {stats.settled} resolved · pending excluded
                </p>
              </div>
            </div>
            <h2>Outcomes by assignment date</h2>
            <ResponsiveContainer width="100%" height={152}>
              <BarChart data={stats.bars} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => (String(v).length === 10 ? String(v).slice(5) : String(v))}
                  tickLine={false}
                  minTickGap={16}
                  fontSize={10}
                />
                <YAxis
                  width={30}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  fontSize={10}
                />
                <Tooltip
                  contentStyle={tooltip}
                  itemStyle={{ color: 'white' }}
                  cursor={{ fill: '#161616' }}
                  isAnimationActive={false}
                />
                {(['completed', 'late', 'missed', 'pending'] as const).map((k, i) => (
                  <Bar
                    key={k}
                    name={slices[i]!.name}
                    dataKey={k}
                    stackId="all"
                    maxBarSize={28}
                    fill={ink[i]}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
            {period === 'Monthly' && (
              <div className="task-calendar" aria-label="Daily on-time completion">
                {stats.bars.map((b) => {
                  const resolved = b.completed + b.late + b.missed
                  const title =
                    b.date +
                    ' · ' +
                    b.completed +
                    ' on time, ' +
                    b.late +
                    ' late, ' +
                    b.missed +
                    ' not done, ' +
                    b.pending +
                    ' pending'
                  const light = resolved > 0 && b.completed / resolved >= 0.5
                  return (
                    <span
                      key={b.date}
                      title={title}
                      aria-label={title}
                      style={{
                        background: resolved
                          ? 'hsl(0 0% ' + (19 + (76 * b.completed) / resolved) + '%)'
                          : 'transparent',
                        color: light ? '#090909' : '#ccc',
                      }}
                    >
                      {b.date.slice(-2)}
                    </span>
                  )
                })}
              </div>
            )}
            <details>
              <summary>Exact counts by date</summary>
              <table className="w-full text-right">
                <thead>
                  <tr>
                    <th>Date</th>
                    {slices.map((s) => (
                      <th key={s.name}>{s.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.bars.map((b) => (
                    <tr key={b.date}>
                      <td>{b.date}</td>
                      <td>{b.completed}</td>
                      <td>{b.late}</td>
                      <td>{b.missed}</td>
                      <td>{b.pending}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <div className="rankings">
              <Ranking title="Completed by project" rows={stats.projects} names={projects} />
              <Ranking
                title="Completed by category"
                rows={stats.categories}
                names={new Map(labels.map((l) => [String(l.id), l.name]))}
              />
            </div>
            <p>Carried work counts once, against its first deadline in this range.</p>
          </>
        ))}
    </div>
  )
}
