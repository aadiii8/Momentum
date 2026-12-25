import type { MomentumBackupData } from '@/domain/backup'
import type {
  Activity,
  ActivityEntryType,
  ActivityStatus,
  AppSettings,
  Category,
  CategoryClassification,
  DailyGoal,
  FocusSession,
  FocusSessionMode,
  FocusSessionStatus,
  PauseInterval,
  ThemeMode,
  TimeFormat,
  WeekStartDay,
} from '@/domain/models'

export interface CreateCategoryInput {
  id?: string
  name: string
  color: string
  classification: CategoryClassification
  isDefault?: boolean
  isArchived?: boolean
}

export interface UpdateCategoryInput {
  name?: string
  color?: string
  classification?: CategoryClassification
  isArchived?: boolean
}

export interface DeleteCategoryOptions {
  reassignToCategoryId?: string
}

export interface CategoryUsageCount {
  activitiesCount: number
  focusSessionsCount: number
}

export interface CategoryRepository {
  getById(id: string): Promise<Category | null>
  getAll(options?: { includeArchived?: boolean }): Promise<Category[]>
  getUsageCounts(): Promise<Record<string, CategoryUsageCount>>
  create(input: CreateCategoryInput): Promise<Category>
  update(id: string, patch: UpdateCategoryInput): Promise<Category>
  archive(id: string): Promise<Category>
  delete(id: string, options?: DeleteCategoryOptions): Promise<void>
}

export interface CreateActivityInput {
  id?: string
  title: string
  notes?: string | null
  categoryId: string
  startedAt: number
  endedAt?: number | null
  pauseIntervals?: PauseInterval[]
  durationMs?: number
  dateKey?: string
  timezone?: string
  status?: ActivityStatus
  entryType: ActivityEntryType
}

export interface UpdateActivityInput {
  title?: string
  notes?: string | null
  categoryId?: string
  startedAt?: number
  endedAt?: number | null
  pauseIntervals?: PauseInterval[]
  durationMs?: number
  dateKey?: string
  timezone?: string
  status?: ActivityStatus
}

export interface ActivityRepository {
  getById(id: string): Promise<Activity | null>
  listByDateKey(dateKey: string): Promise<Activity[]>
  /** Include records overlapping the inclusive local dates, even if started earlier. */
  listByDateRange(startDateKey: string, endDateKey: string): Promise<Activity[]>
  listRecent(limit?: number): Promise<Activity[]>
  getActive(): Promise<Activity | null>
  create(input: CreateActivityInput): Promise<Activity>
  update(id: string, patch: UpdateActivityInput): Promise<Activity>
  delete(id: string): Promise<void>
}

export interface CreateFocusSessionInput {
  id?: string
  label: string
  categoryId: string
  mode: FocusSessionMode
  targetDurationMs?: number | null
  startedAt: number
  endedAt?: number | null
  pauseIntervals?: PauseInterval[]
  activeDurationMs?: number
  dateKey?: string
  timezone?: string
  status?: FocusSessionStatus
  notes?: string | null
}

export interface UpdateFocusSessionInput {
  label?: string
  categoryId?: string
  mode?: FocusSessionMode
  targetDurationMs?: number | null
  startedAt?: number
  endedAt?: number | null
  pauseIntervals?: PauseInterval[]
  activeDurationMs?: number
  dateKey?: string
  timezone?: string
  status?: FocusSessionStatus
  notes?: string | null
}

export interface FocusSessionRepository {
  getById(id: string): Promise<FocusSession | null>
  listByDateKey(dateKey: string): Promise<FocusSession[]>
  /** Include records overlapping the inclusive local dates, even if started earlier. */
  listByDateRange(startDateKey: string, endDateKey: string): Promise<FocusSession[]>
  listRecent(limit?: number): Promise<FocusSession[]>
  getActive(): Promise<FocusSession | null>
  create(input: CreateFocusSessionInput): Promise<FocusSession>
  update(id: string, patch: UpdateFocusSessionInput): Promise<FocusSession>
  delete(id: string): Promise<void>
}

export interface DailyGoalTargetsInput {
  productiveTargetMs: number
  focusTargetMs: number
}

export interface DailyGoalRepository {
  getTemplate(): Promise<DailyGoal | null>
  updateTemplate(input: DailyGoalTargetsInput): Promise<DailyGoal>
  getByDateKey(dateKey: string): Promise<DailyGoal | null>
  upsertForDate(dateKey: string, input: DailyGoalTargetsInput): Promise<DailyGoal>
  getEffectiveForDate(dateKey: string): Promise<DailyGoal | null>
  deleteForDate(dateKey: string): Promise<void>
}

export interface UpdateSettingsInput {
  theme?: ThemeMode
  weekStartsOn?: WeekStartDay
  timeFormat?: TimeFormat
  defaultFocusDurationMs?: number
  minSessionThresholdMs?: number
}

export interface SettingsRepository {
  get(): Promise<AppSettings | null>
  update(patch: UpdateSettingsInput): Promise<AppSettings>
}

export interface DataStoreSummary {
  categoriesCount: number
  activitiesCount: number
  focusSessionsCount: number
  dailyGoalsCount: number
  settingsCount: number
}

export interface DataManagementRepository {
  getSummary(): Promise<DataStoreSummary>
  exportAll(): Promise<MomentumBackupData>
  replaceAll(data: MomentumBackupData): Promise<void>
  resetAll(): Promise<void>
}

export type BrowserRetention = import('../../extensions/browser/shared/privacy').Retention
export type WebsiteChange =
  | { action: 'map'; domain: string; projectId: string }
  | { action: 'retain'; days: BrowserRetention }
  | { action: 'delete'; domain?: string }

export interface BrowserImports {
  watchVisits(startMs: number, endMs: number,
    next: (rows: import('@/domain/website-report').WebsiteVisit[]) => void,
    error: () => void): () => void
  expire(): Promise<void>
  websites(change?: WebsiteChange): Promise<{
    days: BrowserRetention
    sites: { domain: string; projectId: string }[]
  }>
  commit(batch: import('../../extensions/browser/shared/sync').Batch): Promise<number>
}

export interface MomentumRepositories {
  browserImports: BrowserImports
  categories: CategoryRepository
  activities: ActivityRepository
  focusSessions: FocusSessionRepository
  dailyGoals: DailyGoalRepository
  settings: SettingsRepository
  dataManagement: DataManagementRepository
}
