import { trackingNow } from '@/domain/tracking-clock'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Pause,
  Play,
  Plus,
  Square,
  Table2,
  Trash2,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useRepositories } from '@/app/RepositoryContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBanner } from '@/components/ui/status-banner'
import { shiftDateKey } from '@/domain/analytics'
import type { Activity, FocusSession } from '@/domain/models'
import {
  buildTimesheetData,
  buildWeekColumns,
  formatCompactDuration,
  formatWeekRangeLabel,
  getWeekStartDateKey,
} from '@/domain/timesheet'
import {
  formatClockTime,
  formatCountdown,
  formatDurationHms,
  validateFocusDurationMinutes,
  type ValidatedManualActivity,
  calculateActiveDurationForRange,
} from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'
import { useFocus } from '@/features/focus/useFocus'
import { FlipClockOverlay } from '@/features/timer/FlipClockOverlay'
import { ActivityFormDialog } from '@/features/tracker/ActivityFormDialog'
import { ActivityRow } from '@/features/tracker/ActivityRow'
import { useTracker } from '@/features/tracker/useTracker'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { useQuickPreview } from './QuickTimer'
import { desktop } from '@/services/desktop'
import { useTimerStore } from '@/stores/timer-store'

const FOCUS_PRESETS = [15, 25, 45, 60] as const

/** Unified Timer + Focus workspace matching the Toggl Timesheet structure in Momentum's dark palette. */
export function TimerPage() {
  const repos = useRepositories()
  const completedFocus = useTimerStore((state) => state.lastCompletedFocusSession)
  const settings = useSettingsStore((state) => state.settings)
  const [searchParams, setSearchParams] = useSearchParams()

  const tracker = useTracker()
  const focus = useFocus()
  const renameActiveTimer = useTimerStore((state) => state.renameActiveTimer)

  const preview=useQuickPreview()
  const weekStartsOn = settings?.weekStartsOn ?? 1
  const todayKey = formatLocalDateKey(trackingNow())

  const initialMode = searchParams.get('mode') === 'focus' ? 'focus' : 'stopwatch'
  const [mode, setMode] = useState<'stopwatch' | 'focus'>(initialMode)
  const [viewMode, setViewMode] = useState<'timesheet' | 'list'>('timesheet')
  const [flipClockOpen, setFlipClockOpen] = useState(false)
  const [weekStartKey, setWeekStartKey] = useState(() => getWeekStartDateKey(todayKey, weekStartsOn))

  // Keep week aligned when weekStartsOn preference changes.
  useEffect(() => {
    setWeekStartKey((prev) => getWeekStartDateKey(prev, weekStartsOn))
  }, [weekStartsOn])

  // Sync mode when an active timer is already running or recovered after reload.
  useEffect(() => {
    if (focus.activeFocusSession) {
      setMode('focus')
    } else if (tracker.activeActivity) {
      setMode('stopwatch')
    }
  }, [focus.activeFocusSession, tracker.activeActivity])

  const [titleInput, setTitleInput] = useState('')
  const [activeTitleDraft, setActiveTitleDraft] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [focusMinutesInput, setFocusMinutesInput] = useState(() =>
    String(focus.defaultFocusMinutes),
  )
  const [durationTouched, setDurationTouched] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const activeTitleValue = tracker.activeActivity?.title ?? focus.activeFocusSession?.label ?? ''
  useEffect(() => {
    setActiveTitleDraft(activeTitleValue === 'Untitled' ? '' : activeTitleValue)
  }, [activeTitleValue])

  useEffect(() => {
    if (!durationTouched && !focus.activeFocusSession) {
      setFocusMinutesInput(String(focus.defaultFocusMinutes))
    }
  }, [focus.defaultFocusMinutes, focus.activeFocusSession, durationTouched])

  useEffect(() => {
    if (!selectedProjectId && tracker.categories.length > 0) {
      setSelectedProjectId(tracker.categories[0]?.id ?? '')
    }
  }, [selectedProjectId, tracker.categories])

  // Week-bounded data for Timesheet & List view.
  const [weekActivities, setWeekActivities] = useState<Activity[]>([])
  const [weekFocusSessions, setWeekFocusSessions] = useState<FocusSession[]>([])
  const [isLoadingWeek, setIsLoadingWeek] = useState(true)

  const weekColumns = useMemo(
    () => buildWeekColumns(weekStartKey, todayKey),
    [weekStartKey, todayKey],
  )
  const weekEndKey = weekColumns[6]?.dateKey ?? shiftDateKey(weekStartKey, 6)

  const loadWeek = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoadingWeek(true)
      }
      try {
        const [acts, sessions] = await Promise.all([
          repos.activities.listByDateRange(weekStartKey, weekEndKey),
          repos.focusSessions.listByDateRange(weekStartKey, weekEndKey),
        ])
        setWeekActivities(acts)
        setWeekFocusSessions(sessions)
      } finally {
        if (!silent) {
          setIsLoadingWeek(false)
        }
      }
    },
    [repos, weekStartKey, weekEndKey],
  )

  const previousCompletion = useRef(completedFocus)
  useEffect(() => {
    const silent = previousCompletion.current !== completedFocus
    previousCompletion.current = completedFocus
    void loadWeek(silent).catch(()=>setFormError('Could not refresh the timesheet.'))
  }, [loadWeek, completedFocus])
  useEffect(()=>{
    const refresh=()=>void loadWeek(true).catch(()=>setFormError('Could not refresh the timesheet.'))
    window.addEventListener('timer-stopped',refresh)
    return ()=>window.removeEventListener('timer-stopped',refresh)
  },[loadWeek])

  // Manual Activity dialog & delete state
  const [manualDialogOpen, setManualDialogOpen] = useState(false)
  const [manualDialogMode, setManualDialogMode] = useState<'create' | 'edit'>('create')
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null)
  const [deleteFocusTarget, setDeleteFocusTarget] = useState<FocusSession | null>(null)

  const activeActivity = tracker.activeActivity
  const activeFocus = focus.activeFocusSession
  const anyActive = Boolean(activeActivity || activeFocus)
  const isTransitioning = tracker.isTransitioning || focus.isTransitioning

  const previewFocusDurationMs = useMemo(() => {
    const parsed = validateFocusDurationMinutes(focusMinutesInput)
    return 'targetDurationMs' in parsed ? parsed.targetDurationMs : 0
  }, [focusMinutesInput])

  const displayTime = useMemo(() => {
    if (activeActivity) {
      return formatDurationHms(tracker.elapsedMs)
    }
    if (activeFocus) {
      return desktop ? formatDurationHms(Math.ceil(focus.remainingMs/1000)*1000) : formatCountdown(focus.remainingMs)
    }
    if (mode === 'focus') {
      return formatCountdown(previewFocusDurationMs)
    }
    return '00:00:00'
  }, [activeActivity, activeFocus, mode, tracker.elapsedMs, focus.remainingMs, previewFocusDurationMs])

  const timesheetRefNow = useMemo(
    () => trackingNow(),
    [weekActivities, weekFocusSessions], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const timesheet = useMemo(
    () => buildTimesheetData(weekActivities, weekFocusSessions, weekColumns, timesheetRefNow),
    [weekActivities, weekFocusSessions, weekColumns, timesheetRefNow],
  )

  const nowMs = useTimerStore((state) => state.nowMs)
  const activeRecord = activeActivity ?? activeFocus
  const weekLiveMs = activeRecord
    ? calculateActiveDurationForRange(activeRecord, weekStartKey, weekEndKey, nowMs)
    : 0

  const completedWeekActivities = useMemo(
    () =>
      weekActivities
        .filter((a) => a.status === 'completed')
        .sort((a, b) => b.startedAt - a.startedAt),
    [weekActivities],
  )

  const completedWeekFocus = useMemo(
    () =>
      weekFocusSessions
        .filter((s) => s.status === 'completed' || s.status === 'aborted')
        .sort((a, b) => b.startedAt - a.startedAt),
    [weekFocusSessions],
  )

  function switchMode(next: 'stopwatch' | 'focus') {
    if (anyActive) {
      return
    }
    setMode(next)
    setFormError(null)
    setSearchParams(next === 'focus' ? { mode: 'focus' } : {}, { replace: true })
  }

  async function startCurrentMode(): Promise<boolean> {
    if (anyActive || isTransitioning) {
      return false
    }
    if (!selectedProjectId) {
      setFormError('Please select a project.')
      return false
    }

    const resolvedTitle = titleInput.trim() || 'Untitled'

    if (mode === 'stopwatch') {
      setFormError(null)
      try {
        await tracker.startTimer({
          title: resolvedTitle,
          categoryId: selectedProjectId,
        })
        setTitleInput('')
        return true
      } catch {
        return false
      }
    }

    const validation = validateFocusDurationMinutes(focusMinutesInput)
    if ('error' in validation) {
      setFormError(validation.error)
      return false
    }
    setFormError(null)
    try {
      await focus.startSession({
        label: resolvedTitle,
        categoryId: selectedProjectId,
        targetDurationMs: validation.targetDurationMs,
      })
      setTitleInput('')
      return true
    } catch {
      return false
    }
  }

  async function handleStartSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await startCurrentMode()
  }

  async function handleOpenFlipClock() {
    if (anyActive) {
      setFlipClockOpen(true)
      return
    }
    const started = await startCurrentMode()
    if (started) {
      setFlipClockOpen(true)
    }
  }

  async function handleActiveRename(nextTitle: string) {
    try {
      await renameActiveTimer(repos, nextTitle)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to rename active timer.')
    }
  }

  async function handlePause() {
    if (isTransitioning) {
      return
    }
    setFormError(null)
    if (activeActivity) {
      await tracker.pauseTimer()
    } else if (activeFocus) {
      await focus.pauseSession()
    }
  }

  async function handleResume() {
    if (isTransitioning) {
      return
    }
    setFormError(null)
    if (activeActivity) {
      await tracker.resumeTimer()
    } else if (activeFocus) {
      await focus.resumeSession()
    }
  }

  async function handleStop() {
    if (isTransitioning) {
      return
    }
    setFormError(null)
    if (activeActivity) {
      // Flush any unsaved inline rename before stopping so final record keeps the name.
      if (activeTitleDraft.trim() !== '' || activeActivity.title !== 'Untitled') {
        await renameActiveTimer(repos, activeTitleDraft)
      }
      await tracker.stopTimer()
      await loadWeek(true)
    } else if (activeFocus) {
      if (activeTitleDraft.trim() !== '' || activeFocus.label !== 'Untitled') {
        await renameActiveTimer(repos, activeTitleDraft)
      }
      await focus.stopSession()
      await loadWeek(true)
    }
  }

  function openCreateManual() {
    tracker.clearFeedback()
    setManualDialogMode('create')
    setEditingActivity(null)
    setManualDialogOpen(true)
  }

  function openEditActivity(activity: Activity) {
    tracker.clearFeedback()
    setManualDialogMode('edit')
    setEditingActivity(activity)
    setManualDialogOpen(true)
  }

  async function handleManualSubmit(values: ValidatedManualActivity) {
    if (manualDialogMode === 'create') {
      await tracker.createManualActivity(values)
    } else if (editingActivity) {
      await tracker.updateManualActivity(editingActivity, values)
    }
    await loadWeek(true)
  }

  async function handleConfirmDeleteActivity() {
    if (!deleteTarget) {
      return
    }
    await tracker.deleteActivity(deleteTarget.id)
    setDeleteTarget(null)
    await loadWeek(true)
  }

  async function handleConfirmDeleteFocus() {
    if (!deleteFocusTarget) {
      return
    }
    await repos.focusSessions.delete(deleteFocusTarget.id)
    setDeleteFocusTarget(null)
    await loadWeek(true)
  }

  async function handleQuickRestart(title: string, categoryId: string, kind: 'activity' | 'focus') {
    if (anyActive) {
      setFormError('Stop the currently running timer before starting another.')
      return
    }
    setFormError(null)
    if (kind === 'activity') {
      setMode('stopwatch')
      await tracker.startTimer({ title, categoryId })
    } else {
      setMode('focus')
      const validation = validateFocusDurationMinutes(focusMinutesInput)
      const targetDurationMs =
        'targetDurationMs' in validation
          ? validation.targetDurationMs
          : focus.defaultFocusMinutes * 60_000
      await focus.startSession({ label: title, categoryId, targetDurationMs })
    }
  }

  const combinedError = formError ?? tracker.error ?? focus.error
  const activeProject = activeActivity
    ? tracker.categoryMap[activeActivity.categoryId]
    : activeFocus
      ? focus.categoryMap[activeFocus.categoryId]
      : undefined
  const activeTitle = activeActivity?.title ?? activeFocus?.label ?? 'Untitled'
  const activeStatus = activeActivity?.status ?? activeFocus?.status ?? 'idle'

  return (
    <section className="space-y-4">
      {desktop?<div className="timer-stage">
        <h1>{activeFocus?'Focus':activeActivity?'Stopwatch':preview.mode==='focus'?'Focus':'Stopwatch'}</h1>
        <div className="timer-face" data-testid="unified-timer-display">{anyActive?displayTime:preview.clock}</div>
      </div>:<form noValidate onSubmit={(e)=>void handleStartSubmit(e)} className="timer-stage">
            {/* Mode toggle: Stopwatch vs Focus */}
            {!anyActive ? (
              <div
                role="group"
                aria-label="Timer mode"
                className="inline-flex rounded-[5px] border border-border bg-[#0d0d0d] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => switchMode('stopwatch')}
                  className={cn(
                    'rounded-[4px] px-2.5 py-1 text-[11px] font-medium transition-colors',
                    mode === 'stopwatch'
                      ? 'bg-[#242424] text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Stopwatch
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('focus')}
                  className={cn(
                    'rounded-[4px] px-2.5 py-1 text-[11px] font-medium transition-colors',
                    mode === 'focus'
                      ? 'bg-[#242424] text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Focus
                </button>
              </div>
            ) : null}

            {/* Live tabular clock */}
            <div
              data-testid="unified-timer-display"
              className="timer-face"
            >
              {displayTime}
            </div>

          <div className="w-full max-w-[400px] min-w-0">
            {anyActive ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    activeStatus === 'running' ? 'bg-primary' : 'bg-amber-400',
                  )}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Active timer name"
                  value={activeTitleDraft}
                  onChange={(e) => setActiveTitleDraft(e.target.value)}
                  onBlur={() => void handleActiveRename(activeTitleDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      e.currentTarget.blur()
                    }
                  }}
                  placeholder="Untitled — add a name anytime..."
                  maxLength={120}
                  className="min-w-0 flex-1 bg-transparent text-[14px] font-medium text-foreground placeholder:text-muted-foreground/70 outline-none"
                />
                {activeProject ? (
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-[4px] border border-border bg-[#0d0d0d] px-2 py-0.5 text-[11px] text-muted-foreground shrink-0">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: activeProject.color }}
                    />
                    {activeProject.name}
                  </span>
                ) : null}
                <Badge variant={activeFocus ? 'default' : 'outline'} className="shrink-0">
                  {activeFocus ? 'Focus' : 'Timer'} · {activeStatus === 'running' ? 'Running' : 'Paused'}
                </Badge>
              </div>
            ) : (
              <input
                type="text"
                aria-label="What are you working on?"
                value={titleInput}
                onChange={(e) => {
                  setTitleInput(e.target.value)
                  if (formError) {
                    setFormError(null)
                  }
                }}
                placeholder="What are you working on?"
                maxLength={120}
                className="w-full text-center bg-transparent text-[14px] text-foreground placeholder:text-muted-foreground outline-none"
              />
            )}
          </div>

            {/* Focus duration presets when in Focus mode & idle */}
            {!anyActive && mode === 'focus' ? (
              <div className="flex items-center gap-1">
                {FOCUS_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setDurationTouched(true)
                      setFocusMinutesInput(String(mins))
                      setFormError(null)
                    }}
                    className={cn(
                      'rounded-[4px] border px-2 py-1 text-[11px] font-medium tabular-nums transition-colors',
                      focusMinutesInput === String(mins)
                        ? 'border-primary/60 bg-primary/15 text-foreground'
                        : 'border-border bg-[#0d0d0d] text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {mins}m
                  </button>
                ))}
                <Input
                  aria-label="Focus duration (minutes)"
                  type="number"
                  min={1}
                  max={240}
                  step={1}
                  value={focusMinutesInput}
                  onChange={(e) => {
                    setDurationTouched(true)
                    setFocusMinutesInput(e.target.value)
                    setFormError(null)
                  }}
                  className="h-8 w-16 px-2 text-center font-mono text-[12px] tabular-nums"
                />
              </div>
            ) : null}

          <div className="flex flex-wrap justify-center gap-2">
                  {!anyActive ? (
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger
                  aria-label="Project"
                  className="h-8 w-[150px] border-border bg-[#0d0d0d] text-[12px]"
                >
                  <SelectValue placeholder="+ Project" />
                </SelectTrigger>
                <SelectContent>
                  {tracker.categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            {/* Primary controls + fullscreen Focus Flip Clock trigger */}
            {!anyActive ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="submit"
                  size="sm"
                  className="min-w-24"
                  aria-label={mode === 'focus' ? 'Start Focus' : 'Start Timer'}
                  disabled={tracker.categories.length === 0}
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> Start
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 px-2.5 text-[12px]"
                  aria-label="Open focus flip clock"
                  title="Start in fullscreen flip clock mode"
                  disabled={tracker.categories.length === 0}
                  onClick={() => void handleOpenFlipClock()}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Focus view</span>
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {activeStatus === 'running' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    className="rounded-full"
                    aria-label="Pause"
                    onClick={() => void handlePause()}
                  >
                    <Pause className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="icon-sm"
                    className="rounded-full"
                    aria-label="Resume"
                    onClick={() => void handleResume()}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="icon-sm"
                  className="rounded-full"
                  aria-label="Stop"
                  onClick={() => void handleStop()}
                >
                  <Square className="h-3 w-3 fill-current" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="rounded-full"
                  aria-label="Open focus flip clock"
                  title="Expand fullscreen flip clock"
                  onClick={() => setFlipClockOpen(true)}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
      </form>}

      {combinedError ? <StatusBanner variant="error" message={combinedError} /> : null}

      {/* Week control strip (Image 4: < Dec 14 - 20, 2026 >  Week total ...  [List | Timesheet]) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-[5px] border border-border bg-card">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setWeekStartKey((prev) => shiftDateKey(prev, -7))}
              className="px-2 py-1.5 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="flex items-center gap-1.5 border-x border-border px-3 py-1 text-[12px] font-medium tabular-nums">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              {formatWeekRangeLabel(weekStartKey)}
            </span>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setWeekStartKey((prev) => shiftDateKey(prev, 7))}
              className="px-2 py-1.5 text-muted-foreground hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <span>Week total</span>
            <span
              data-testid="week-total-display"
              className="font-mono font-semibold tabular-nums text-foreground"
            >
              {formatDurationHms(timesheet.weekTotalMs + weekLiveMs)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openCreateManual}
            disabled={tracker.categories.length === 0}
          >
            <Plus className="h-3.5 w-3.5" />
            Log manual
          </Button>

          <div
            role="group"
            aria-label="Timer view mode"
            className="inline-flex rounded-[5px] border border-border bg-[#0d0d0d] p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors',
                viewMode === 'list'
                  ? 'bg-[#242424] text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timesheet')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors',
                viewMode === 'timesheet'
                  ? 'bg-[#242424] text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Table2 className="h-3.5 w-3.5" />
              Timesheet
            </button>
          </div>
        </div>
      </div>

      {/* Main content area */}
      {isLoadingWeek ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-8 text-center text-[13px] text-muted-foreground">
          Loading entries...
        </div>
      ) : viewMode === 'timesheet' ? (
        <div className="overflow-x-auto rounded-[6px] border border-border bg-card">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-[10px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                <th className="w-[260px] px-4 py-2.5 font-semibold">Task / Project</th>
                {weekColumns.map((col) => (
                  <th
                    key={col.dateKey}
                    className={cn(
                      'px-2 py-2.5 text-center font-semibold tabular-nums',
                      col.isToday && 'text-primary',
                    )}
                  >
                    <div>{col.dayLabel}</div>
                    <div className="mt-0.5 text-[11px] font-medium">{col.dayNumber}</div>
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[13px]">
              {timesheet.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[13px] text-muted-foreground">
                    No entries logged for this week yet. Start a timer above or click &ldquo;Log manual&rdquo;.
                  </td>
                </tr>
              ) : (
                timesheet.rows.map((row) => {
                  const project = tracker.categoryMap[row.categoryId]
                  return (
                    <tr key={row.key} className="transition-colors hover:bg-white/[0.015]">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              title={`Start ${row.title}`}
                              disabled={anyActive || isTransitioning}
                              onClick={() =>
                                void handleQuickRestart(row.title, row.categoryId, row.kind)
                              }
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-40"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate font-medium text-foreground">
                                  {row.title}
                                </span>
                                {row.kind === 'focus' ? (
                                  <Badge variant="outline" className="text-[10px] px-1 py-0">
                                    Focus
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: project?.color ?? '#666666' }}
                                />
                                <span className="truncate">{project?.name ?? 'Unknown'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </td>

                      {weekColumns.map((col) => {
                        const cellMs = row.durationsByDay[col.dateKey] ?? 0
                        return (
                          <td key={col.dateKey} className="px-2 py-2 text-center">
                            <div
                              className={cn(
                                'mx-auto flex h-7 min-w-[54px] items-center justify-center rounded-[4px] border font-mono text-[11px] tabular-nums',
                                cellMs > 0
                                  ? col.isToday
                                    ? 'border-primary/45 bg-primary/10 text-foreground'
                                    : 'border-border bg-[#121212] text-foreground'
                                  : 'border-border/60 bg-[#0d0d0d] text-muted-foreground/50',
                              )}
                            >
                              {formatCompactDuration(cellMs)}
                            </div>
                          </td>
                        )
                      })}

                      <td className="px-4 py-2.5 text-right font-mono text-[12px] font-medium tabular-nums text-foreground">
                        {formatCompactDuration(row.totalMs)}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
            <tfoot className="border-t border-border bg-[#0d0d0d] text-[11px]">
              <tr>
                <td className="px-4 py-2.5">
                  <Button type="button" variant="outline" size="xs" onClick={openCreateManual}>
                    <Plus className="h-3 w-3" />
                    Add entry
                  </Button>
                </td>
                {weekColumns.map((col) => (
                  <td
                    key={col.dateKey}
                    className={cn(
                      'px-2 py-2.5 text-center font-mono tabular-nums',
                      (timesheet.totalsByDay[col.dateKey] ?? 0) > 0
                        ? 'text-foreground font-medium'
                        : 'text-muted-foreground/50',
                    )}
                  >
                    {formatCompactDuration(timesheet.totalsByDay[col.dateKey] ?? 0)}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right font-mono text-[12px] font-semibold tabular-nums text-foreground">
                  {formatCompactDuration(timesheet.weekTotalMs)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h2 className="text-[13px] font-medium">Activity Entries</h2>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {completedWeekActivities.length}{' '}
                {completedWeekActivities.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>
            {completedWeekActivities.length === 0 ? (
              <div className="px-4 py-6 text-[13px] text-muted-foreground">
                No activity entries logged this week.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {completedWeekActivities.map((activity) => (
                  <ActivityRow
                    key={activity.id}
                    activity={activity}
                    category={tracker.categoryMap[activity.categoryId]}
                    displayDurationMs={calculateActiveDurationForRange(activity, weekStartKey, weekEndKey, timesheetRefNow)}
                    timeFormat={tracker.timeFormat}
                    showDate
                    onEdit={openEditActivity}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h2 className="text-[13px] font-medium">Focus Sessions</h2>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {completedWeekFocus.length}{' '}
                {completedWeekFocus.length === 1 ? 'session' : 'sessions'}
              </span>
            </div>
            {completedWeekFocus.length === 0 ? (
              <div className="px-4 py-6 text-[13px] text-muted-foreground">
                No focus sessions logged this week.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {completedWeekFocus.map((session) => {
                  const project = focus.categoryMap[session.categoryId]
                  const isCompleted = session.status === 'completed'
                  return (
                    <li
                      key={session.id}
                      className="flex flex-col justify-between gap-2 px-4 py-2.5 hover:bg-white/[0.015] sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: project?.color ?? '#666666' }}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13px] font-medium">{session.label}</span>
                            <Badge variant={isCompleted ? 'default' : 'outline'}>
                              {isCompleted ? 'Completed' : 'Stopped'}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {project?.name ?? 'Unknown'} · {session.dateKey} ·{' '}
                            {formatClockTime(session.startedAt, tracker.timeFormat)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[13px] tabular-nums">
                          {formatDurationHms(calculateActiveDurationForRange(session, weekStartKey, weekEndKey, timesheetRefNow))}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="text-red-400 hover:text-red-300"
                          aria-label={`Delete ${session.label}`}
                          onClick={() => setDeleteFocusTarget(session)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      <ActivityFormDialog
        open={manualDialogOpen}
        onOpenChange={setManualDialogOpen}
        mode={manualDialogMode}
        initialActivity={editingActivity}
        categories={tracker.categories}
        categoryMap={tracker.categoryMap}
        isSubmitting={tracker.isSubmitting}
        onSubmit={handleManualSubmit}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
        title="Delete Activity"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Activity"
        isPending={tracker.isSubmitting}
        onConfirm={handleConfirmDeleteActivity}
      />

      <FlipClockOverlay
        open={flipClockOpen && anyActive}
        onMinimize={() => setFlipClockOpen(false)}
        modeLabel={activeFocus ? 'Focus Countdown' : 'Stopwatch'}
        status={activeStatus === 'paused' ? 'paused' : 'running'}
        title={activeTitle}
        onRename={handleActiveRename}
        project={activeProject}
        timeText={displayTime}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
      />

      <ConfirmDialog
        open={deleteFocusTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteFocusTarget(null)
          }
        }}
        title="Delete Focus Session"
        description={
          deleteFocusTarget
            ? `Permanently delete "${deleteFocusTarget.label}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Session"
        onConfirm={handleConfirmDeleteFocus}
      />
    </section>
  )
}
