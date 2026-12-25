import { shiftDateKey } from '@/domain/analytics'
import type { Activity, FocusSession, WeekStartDay } from '@/domain/models'
import { calculateActiveDurationForDate, doesActivityOverlapDate, getLocalDayWindow } from '@/domain/timer'

export interface WeekDayColumn {
  dateKey: string
  dayLabel: string
  dayNumber: string
  isToday: boolean
}

export interface TimesheetRowItem {
  key: string
  title: string
  categoryId: string
  kind: 'activity' | 'focus'
  durationsByDay: Record<string, number>
  totalMs: number
  lastStartedAt: number
}

export interface TimelineBlock {
  id: string
  kind: 'activity' | 'focus'
  title: string
  categoryId: string
  status: 'running' | 'paused' | 'completed' | 'aborted'
  startedAt: number
  endedAt: number
  durationMs: number
  startMinute: number
  endMinute: number
  column: number
  totalColumns: number
  activityRef?: Activity
  focusRef?: FocusSession
}

const SHORT_WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseDateKeyLocal(dateKey: string): Date {
  const parts = dateKey.split('-')
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0, 0)
}

/** Computes the start dateKey (Monday or Sunday) of the week containing anchorDateKey. */
export function getWeekStartDateKey(anchorDateKey: string, weekStartsOn: WeekStartDay): string {
  const date = parseDateKeyLocal(anchorDateKey)
  const day = date.getDay()
  const diff = (day - weekStartsOn + 7) % 7
  return shiftDateKey(anchorDateKey, -diff)
}

/** Returns 7 ordered day columns starting at weekStartDateKey. */
export function buildWeekColumns(
  weekStartDateKey: string,
  todayDateKey: string,
): WeekDayColumn[] {
  const columns: WeekDayColumn[] = []
  for (let i = 0; i < 7; i++) {
    const dateKey = shiftDateKey(weekStartDateKey, i)
    const dt = parseDateKeyLocal(dateKey)
    columns.push({
      dateKey,
      dayLabel: SHORT_WEEKDAYS[dt.getDay()] ?? 'DAY',
      dayNumber: String(dt.getDate()),
      isToday: dateKey === todayDateKey,
    })
  }
  return columns
}

/** Formats a readable date label such as "Dec 19 2026". */
export function formatDisplayDate(dateKey: string): string {
  const dt = parseDateKeyLocal(dateKey)
  return `${SHORT_MONTHS[dt.getMonth()] ?? ''} ${dt.getDate()}, ${dt.getFullYear()}`
}

/** Formats a compact week range such as "Dec 14 – 20, 2026". */
export function formatWeekRangeLabel(weekStartDateKey: string): string {
  const endKey = shiftDateKey(weekStartDateKey, 6)
  const startDt = parseDateKeyLocal(weekStartDateKey)
  const endDt = parseDateKeyLocal(endKey)
  const startMonth = SHORT_MONTHS[startDt.getMonth()] ?? ''
  const endMonth = SHORT_MONTHS[endDt.getMonth()] ?? ''

  if (startDt.getFullYear() !== endDt.getFullYear()) {
    return `${startMonth} ${startDt.getDate()}, ${startDt.getFullYear()} – ${endMonth} ${endDt.getDate()}, ${endDt.getFullYear()}`
  }
  if (startDt.getMonth() === endDt.getMonth()) {
    return `${startMonth} ${startDt.getDate()} – ${endDt.getDate()}, ${endDt.getFullYear()}`
  }
  return `${startMonth} ${startDt.getDate()} – ${endMonth} ${endDt.getDate()}, ${endDt.getFullYear()}`
}

/** Formats duration compactly for Timesheet cells (e.g., "1h 20m", "27m", "45s"). */
export function formatCompactDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '—'
  }
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds < 60) {
    return `${Math.max(1, totalSeconds)}s`
  }
  const totalMinutes = Math.floor(totalSeconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) {
    return `${minutes}m`
  }
  if (minutes === 0) {
    return `${hours}h`
  }
  return `${hours}h ${minutes}m`
}

/** Groups completed activities and focus sessions into weekly Timesheet rows. */
export function buildTimesheetData(
  activities: readonly Activity[],
  focusSessions: readonly FocusSession[],
  weekColumns: readonly WeekDayColumn[],
  nowMs: number,
): {
  rows: TimesheetRowItem[]
  totalsByDay: Record<string, number>
  weekTotalMs: number
} {
  const rowMap = new Map<string, TimesheetRowItem>()
  const totalsByDay: Record<string, number> = {}
  for (const col of weekColumns) {
    totalsByDay[col.dateKey] = 0
  }

  let weekTotalMs = 0

  const addRecord = (
    kind: 'activity' | 'focus',
    title: string,
    categoryId: string,
    record: Activity | FocusSession,
  ) => {
    const key = `${kind}:${categoryId}:${title.trim().toLowerCase()}`
    let row = rowMap.get(key)
    if (!row) {
      row = {
        key,
        title: title.trim() || 'Untitled',
        categoryId,
        kind,
        durationsByDay: {},
        totalMs: 0,
        lastStartedAt: record.startedAt,
      }
      for (const col of weekColumns) {
        row.durationsByDay[col.dateKey] = 0
      }
      rowMap.set(key, row)
    }

    if (record.startedAt > row.lastStartedAt) {
      row.lastStartedAt = record.startedAt
    }

    for (const col of weekColumns) {
      if (!doesActivityOverlapDate(record, col.dateKey, nowMs)) {
        continue
      }
      const dur = calculateActiveDurationForDate(record, col.dateKey, nowMs)
      if (dur <= 0) {
        continue
      }
      row.durationsByDay[col.dateKey] = (row.durationsByDay[col.dateKey] ?? 0) + dur
      row.totalMs += dur
      totalsByDay[col.dateKey] = (totalsByDay[col.dateKey] ?? 0) + dur
      weekTotalMs += dur
    }
  }

  for (const act of activities) {
    if (act.status !== 'completed') {
      continue
    }
    addRecord('activity', act.title, act.categoryId, act)
  }

  for (const session of focusSessions) {
    if (session.status !== 'completed' && session.status !== 'aborted') {
      continue
    }
    addRecord('focus', session.label, session.categoryId, session)
  }

  const rows = Array.from(rowMap.values())
    .filter((r) => r.totalMs > 0)
    .sort((a, b) => b.lastStartedAt - a.lastStartedAt)

  return { rows, totalsByDay, weekTotalMs }
}

/** Converts a day's activities and focus sessions into non-overlapping positioned timeline blocks. */
export function buildDayTimelineBlocks(
  activities: readonly Activity[],
  focusSessions: readonly FocusSession[],
  dateKey: string,
  nowMs: number,
): TimelineBlock[] {
  const { startMs: dayStartMs, endMs: dayEndMs } = getLocalDayWindow(dateKey)
  const raw: TimelineBlock[] = []

  const pushBlock = (
    kind: 'activity' | 'focus',
    record: Activity | FocusSession,
    title: string,
  ) => {
    if (!doesActivityOverlapDate(record, dateKey, nowMs)) {
      return
    }
    const isFinished = record.status === 'completed' || record.status === 'aborted'
    const effectiveEnd = isFinished && record.endedAt !== null ? record.endedAt : nowMs
    const clampedStart = Math.max(record.startedAt, dayStartMs)
    const clampedEnd = Math.min(effectiveEnd, dayEndMs)
    if (clampedEnd < clampedStart) {
      return
    }

    const startMinute = Math.max(0, Math.min(1440, (clampedStart - dayStartMs) / 60_000))
    const rawEndMinute = Math.max(0, Math.min(1440, (clampedEnd - dayStartMs) / 60_000))
    // Keep very short blocks visible on the timeline (minimum visual span ~10 min).
    const endMinute = Math.min(1440, Math.max(startMinute + 1, rawEndMinute))

    raw.push({
      id: `${kind}-${record.id}`,
      kind,
      title,
      categoryId: record.categoryId,
      status: record.status,
      startedAt: record.startedAt,
      endedAt: effectiveEnd,
      durationMs: calculateActiveDurationForDate(record, dateKey, nowMs),
      startMinute,
      endMinute,
      column: 0,
      totalColumns: 1,
      activityRef: kind === 'activity' ? (record as Activity) : undefined,
      focusRef: kind === 'focus' ? (record as FocusSession) : undefined,
    })
  }

  for (const act of activities) {
    pushBlock('activity', act, act.title)
  }
  for (const session of focusSessions) {
    pushBlock('focus', session, session.label)
  }

  raw.sort((a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute)

  // Greedy overlap lane assignment so simultaneous entries never cover each other.
  let cluster: TimelineBlock[] = []
  let clusterEnd = -1
  let columnEnds: number[] = []

  const flushCluster = () => {
    const colCount = Math.max(1, columnEnds.length)
    for (const item of cluster) {
      item.totalColumns = colCount
    }
    cluster = []
    columnEnds = []
    clusterEnd = -1
  }

  for (const block of raw) {
    if (cluster.length > 0 && block.startMinute >= clusterEnd) {
      flushCluster()
    }
    let assignedCol = -1
    for (let c = 0; c < columnEnds.length; c++) {
      if ((columnEnds[c] ?? 0) <= block.startMinute) {
        assignedCol = c
        break
      }
    }
    if (assignedCol === -1) {
      assignedCol = columnEnds.length
      columnEnds.push(block.endMinute)
    } else {
      columnEnds[assignedCol] = block.endMinute
    }
    block.column = assignedCol
    cluster.push(block)
    clusterEnd = Math.max(clusterEnd, block.endMinute)
  }

  if (cluster.length > 0) {
    flushCluster()
  }

  return raw
}
