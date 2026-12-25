/** Represents a paused time span within an activity or focus session. */
export interface PauseInterval {
  pausedAt: number
  resumedAt: number | null
}

export type CategoryClassification = 'productive' | 'neutral' | 'break'

export interface Category {
  id: string
  name: string
  nameNormalized: string
  color: string
  classification: CategoryClassification
  isDefault: boolean
  isArchived: boolean
  createdAt: number
  updatedAt: number
}

export type ActivityStatus = 'running' | 'paused' | 'completed'
export type ActivityEntryType = 'timer' | 'manual'

export interface Activity {
  id: string
  title: string
  notes: string | null
  categoryId: string
  startedAt: number
  endedAt: number | null
  pauseIntervals: PauseInterval[]
  durationMs: number
  dateKey: string
  timezone: string
  status: ActivityStatus
  entryType: ActivityEntryType
  createdAt: number
  updatedAt: number
}

export type FocusSessionMode = 'countdown' | 'open'
export type FocusSessionStatus = 'running' | 'paused' | 'completed' | 'aborted'

export interface FocusSession {
  id: string
  label: string
  categoryId: string
  mode: FocusSessionMode
  targetDurationMs: number | null
  startedAt: number
  endedAt: number | null
  pauseIntervals: PauseInterval[]
  activeDurationMs: number
  dateKey: string
  timezone: string
  status: FocusSessionStatus
  notes: string | null
  createdAt: number
  updatedAt: number
}

export interface DailyGoal {
  id: string
  dateKey: string | null
  productiveTargetMs: number
  focusTargetMs: number
  isTemplate: boolean
  updatedAt: number
}

export type ThemeMode = 'dark' | 'light'
export type WeekStartDay = 0 | 1
export type TimeFormat = '12h' | '24h'

export interface AppSettings {
  id: string
  theme: ThemeMode
  weekStartsOn: WeekStartDay
  timeFormat: TimeFormat
  defaultFocusDurationMs: number
  minSessionThresholdMs: number
  seededAt: number
  updatedAt: number
}
