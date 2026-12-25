import { getWeekStartDateKey } from './timesheet'
import { shiftDateKey } from './analytics'
import { formatLocalDateKey } from './validation'

export const periods = ['Daily', 'Weekly', 'Monthly', 'Yearly'] as const
export type Period = (typeof periods)[number]
export function periodStart(anchor: string, period: Period, starts: 0 | 1) {
  if (period === 'Daily') return anchor
  if (period === 'Weekly') return getWeekStartDateKey(anchor, starts)
  if (period === 'Monthly') return anchor.slice(0, 7) + '-01'
  return anchor.slice(0, 4) + '-01-01'
}
export function move(day: string, period: Period, step: number) {
  if (period === 'Daily' || period === 'Weekly')
    return shiftDateKey(day, step * (period === 'Weekly' ? 7 : 1))
  const date = new Date(day + 'T12:00:00')
  date.setMonth(date.getMonth() + step * (period === 'Monthly' ? 1 : 12), 1)
  return formatLocalDateKey(date.getTime())
}
