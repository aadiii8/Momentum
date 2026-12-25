import { useEffect, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useRepositories } from '@/app/RepositoryContext'
import { daysOfUsage, progressTrend } from '@/domain/progress-trend'
import { type Group } from '@/domain/task-progress'
import { options, usage } from '@/services/desktop'
import { plan } from '@/services/planner'
import { getLocalDayWindow } from '@/domain/timer'

function summary(p: {completed: number; pending: number; missed: number}) {
  return `${p.completed} completed · ${p.pending} pending · ${p.missed} missed`
}

interface Props {
  first: string
  last: string
  project?: string
  label?: number
  version?: number
  groups?: Group[]
}
export default function ProgressTrend({ first, last, project = '', label = 0, version, groups }: Props) {
  const { categories } = useRepositories()
  const [data, set] = useState<Group[]>()
  const [times, record] = useState<ReturnType<typeof daysOfUsage>>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    let live = true
    fail(false)
    record(undefined)
    Promise.all([
      usage(getLocalDayWindow(first).startMs, getLocalDayWindow(last).endMs),
      categories.getAll({ includeArchived: true }),
      options(),
    ])
      .then(([rows, projects, policy]) => {
        if (live) record(daysOfUsage(rows, Object.fromEntries(projects.map((p) => [p.id, p])), policy, project))
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [categories, first, last, project])
  useEffect(() => {
    if (groups) return
    let live = true
    set(undefined)
    plan<{ groups: Group[] }>('analytics', { first, last, project, label })
      .then((r) => {
        if (live) set(r.groups)
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [groups, first, last, project, label, version])
  const tasks = groups ?? data
  const points = times && tasks ? progressTrend(first, last, tasks, times) : []
  const totals = points.reduce((sum, p) => ({
    completed: sum.completed + p.completed, pending: sum.pending + p.pending, missed: sum.missed + p.missed
  }), {completed: 0, pending: 0, missed: 0})
  const series = project ? 'Project productivity' : 'Overall productivity'
  const has = points.some((p) => p.tasks !== null || p.productivity !== null)
  return (
    <section className="progress-trend" aria-label="Tasks and productivity">
      <header>
        <h2>Progress</h2>
        <span>Tasks completed</span>
        <span title="Productive share of foreground time. Task categories only filter tasks.">{series}</span>
      </header>
      {has && !failed && <div className="mb-2 tabular-nums text-neutral-300">{summary(totals)}</div>}
      {failed ? (
        <p>Progress unavailable.</p>
      ) : has ? (
        <ResponsiveContainer width="100%" height={148}>
          <LineChart data={points} margin={{ top: 10, left: 0, right: 18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#242424" />
            <XAxis
              dataKey="date"
              interval="preserveStartEnd"
              minTickGap={14}
              tickFormatter={(d) =>
                new Date(d + (d.length === 7 ? '-01' : '') + 'T12:00').toLocaleDateString(
                  'en-US',
                  d.length === 7 ? { month: 'short' } : { day: 'numeric', month: 'short' },
                )
              }
              fontSize={10}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              width={39}
              ticks={[0, 50, 100]}
              unit="%"
              fontSize={10}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              labelFormatter={(date) => {
                const point = points.find((p) => p.date === date)
                return point ? <>{date}<br/>{summary(point)}</> : date
              }}
              cursor={{ stroke: '#555' }}
              contentStyle={{ background: '#121212', border: '1px solid #333', borderRadius: 4 }}
              isAnimationActive={false}
            />
            <Line
              name="Tasks completed"
              dataKey="tasks"
              unit="%"
              stroke="#f2f2f2"
              strokeWidth={1.8}
              dot={{ r: 2, fill: '#eee' }}
              isAnimationActive={false}
            />
            <Line
              name={series}
              dataKey="productivity"
              unit="%"
              stroke="#999"
              strokeDasharray="4 3"
              strokeWidth={1.7}
              dot={{ r: 2, fill: '#090909' }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p>{times && tasks ? 'No tasks or foreground time in this period.' : ''}</p>
      )}
    </section>
  )
}
