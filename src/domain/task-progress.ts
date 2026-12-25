import { shiftDateKey } from './analytics'
import { move } from './planner'

export type Counts = { total: number; done: number; late: number; missed: number }
export type Group = Counts & { day: string; project: string; label: number }
const empty = (): Counts => ({ total: 0, done: 0, late: 0, missed: 0 })

export function taskProgress(groups: Group[], first: string, last: string) {
  const total = empty()
  const dates = new Map<string, Counts>(),
    projects = new Map<string, Counts>(),
    categories = new Map<string, Counts>()
  function add(row: Counts, target: Counts) {
    target.total += row.total
    target.done += row.done
    target.late += row.late
    target.missed += row.missed
  }
  function group(map: Map<string, Counts>, key: string, row: Counts) {
    const target = map.get(key) ?? empty()
    add(row, target)
    map.set(key, target)
  }
  const monthly = last > shiftDateKey(first, 41)
  const yearly = Number(last.slice(0, 4)) - Number(first.slice(0, 4)) > 2
  const key = (day: string) => day.slice(0, yearly ? 4 : monthly ? 7 : 10)
  for (let day = first; day <= last;) {
    dates.set(key(day), empty())
    day = yearly
      ? move(key(day) + '-01-01', 'Yearly', 1)
      : monthly
        ? move(key(day) + '-01', 'Monthly', 1)
        : shiftDateKey(day, 1)
  }
  for (const row of groups) {
    add(row, total)
    group(dates, key(row.day), row)
    group(projects, row.project, row)
    group(categories, String(row.label), row)
  }
  const settled = total.done + total.missed
  const onTime = total.done - total.late
  const bars = Array.from(dates, ([date, c]) => ({
    date,
    completed: c.done - c.late,
    late: c.late,
    missed: c.missed,
    pending: c.total - c.done - c.missed,
  }))
  return {
    ...total,
    onTime,
    pending: total.total - settled,
    rate: settled ? Math.round((onTime * 100) / settled) : null,
    settled,
    bars,
    projects,
    categories,
  }
}
