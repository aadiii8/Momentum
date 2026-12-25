import { desktop } from '@/services/desktop'
import { trackingNow } from '@/domain/tracking-clock'
import { StatusBanner } from '@/components/ui/status-banner'
import { DayCalendar } from './DayCalendar'
import { Link } from 'react-router-dom'
import { useRecorded } from '@/features/desktop/useRecorded'
import { recordedTime } from '@/domain/recorded-time'
import { CalendarDays, ChevronLeft, ChevronRight, Play, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { Button } from '@/components/ui/button'
import { shiftDateKey } from '@/domain/analytics'
import type { Activity, Category, FocusSession } from '@/domain/models'
import { type ValidatedManualActivity } from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'
import { ActivityFormDialog } from '@/features/tracker/ActivityFormDialog'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

export function MyActivityPage() {
  const repos = useRepositories()
  const completedFocus = useTimerStore((state) => state.lastCompletedFocusSession)
  const settings = useSettingsStore((state) => state.settings)
  const timeFormat = settings?.timeFormat ?? '12h'

  const hasTimer = useTimerStore(state => !!(state.activeActivity || state.activeFocusSession))
  const todayKey = formatLocalDateKey(trackingNow())

  const [selectedDateKey, setSelectedDateKey] = useState(todayKey)
  const previousToday = useRef(todayKey)
  useEffect(() => {
    if (previousToday.current === todayKey) return
    if (selectedDateKey === previousToday.current) setSelectedDateKey(todayKey)
    previousToday.current = todayKey
  }, [todayKey,selectedDateKey])
  const [categories, setCategories] = useState<Category[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogMode, setDialogMode] = useState<'create' | 'edit'>('create')
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null)

  const request = useRef(0)

  const loadDay = useCallback(async (silent = false) => {
    const ticket=++request.current
    if (!silent) setIsLoading(true)
    setError(null)
    try {
      const [cats, acts, sessions] = await Promise.all([
        repos.categories.getAll({ includeArchived: true }),
        repos.activities.listByDateRange(selectedDateKey, selectedDateKey),
        repos.focusSessions.listByDateRange(selectedDateKey, selectedDateKey),
      ])
      if(ticket!==request.current)return
      setCategories(cats)
      setActivities(acts)
      setFocusSessions(sessions)
    } catch (err) {
      if(ticket!==request.current)return
      setError(err instanceof Error ? err.message : 'Failed to load daily activity timeline.')
    } finally {
      if(ticket===request.current)setIsLoading(false)
    }
  }, [repos, selectedDateKey])

  const previousCompletion = useRef(completedFocus)
  useEffect(() => {
    const silent = previousCompletion.current !== completedFocus
    previousCompletion.current = completedFocus
    void loadDay(silent)
  }, [loadDay, completedFocus,hasTimer])

  const selectableCategories = useMemo(
    () => categories.filter((c) => !c.isArchived),
    [categories],
  )

  const categoryMap = useMemo(() => {
    const map: Record<string, Category> = {}
    for (const cat of categories) {
      map[cat.id] = cat
    }
    return map
  }, [categories])

  function openCreate() {
    setError(null)
    setSuccessMessage(null)
    setDialogMode('create')
    setEditingActivity(null)
    setDialogOpen(true)
  }

  function openBlock(activity: Activity) {
    if (activity.status === 'completed') {
      setError(null)
      setSuccessMessage(null)
      setDialogMode('edit')
      setEditingActivity(activity)
      setDialogOpen(true)
    }
  }

  async function handleFormSubmit(values: ValidatedManualActivity) {
    setIsSubmitting(true)
    setError(null)
    try {
      if (dialogMode === 'create') {
        await repos.activities.create({
          title: values.title,
          categoryId: values.categoryId,
          notes: values.notes,
          startedAt: values.startedAt,
          endedAt: values.endedAt,
          pauseIntervals: [],
          durationMs: values.endedAt - values.startedAt,
          dateKey: values.dateKey,
          status: 'completed',
          entryType: 'manual',
        })
        setSuccessMessage(`Logged "${values.title}".`)
      } else if (editingActivity) {
        const changed =
          values.startedAt !== editingActivity.startedAt || values.endedAt !== editingActivity.endedAt
        await repos.activities.update(editingActivity.id, {
          title: values.title,
          categoryId: values.categoryId,
          notes: values.notes,
          startedAt: values.startedAt,
          endedAt: values.endedAt,
          pauseIntervals: changed ? [] : editingActivity.pauseIntervals,
          durationMs: changed ? values.endedAt - values.startedAt : editingActivity.durationMs,
          dateKey: values.dateKey,
        })
        setSuccessMessage(`Updated "${values.title}".`)
      }
      await loadDay()
    } finally {
      setIsSubmitting(false)
    }
  }

  const data=useRecorded(selectedDateKey,selectedDateKey,true)
  const spans=useMemo(()=>recordedTime(data.start,data.end,data.rows,[...activities,...focusSessions],
    categoryMap,data.policy,data.now),[activities,focusSessions,categoryMap,data.start,data.end,data.rows,data.policy,data.now])
  const ready = !isLoading && !error && (data.ready || !!data.error)
  const date = new Date(selectedDateKey + 'T12:00')
  const changeDay = (day: string) => {
    if (day && day !== selectedDateKey) {
      setIsLoading(true)
      setSelectedDateKey(day)
    }
  }

  return <section className="activity-view">
    <header>
      <h1>{desktop?'Activity':'My activity'}</h1>
      {!desktop&&<Link to="/timer" className="flex items-center gap-2 hover:text-primary">
        <Play size={14}/>{hasTimer ? "View timer" : "Start timer"}
      </Link>}
    </header>
    <div className="calendar-toolbar">
      <div className="segments">
        <button aria-label="Previous day" onClick={() => changeDay(shiftDateKey(selectedDateKey,-1))}><ChevronLeft size={15}/></button>
        <label className="calendar-picker">
          <CalendarDays size={15}/>{date.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}
          <input type="date" aria-label="Activity date" value={selectedDateKey}
            onClick={event => event.currentTarget.showPicker?.()}
            onChange={event => changeDay(event.target.value)}/>
        </label>
        <button aria-label="Next day" onClick={() => changeDay(shiftDateKey(selectedDateKey,1))}><ChevronRight size={15}/></button>
      </div>
      <Button variant="outline" size="sm" onClick={() => changeDay(todayKey)}>Today</Button>
      <Button className="ml-auto" variant="ghost" size="sm" onClick={openCreate}><Plus size={14}/>Log entry</Button>
    </div>
    {successMessage && <StatusBanner variant="success" message={successMessage} />}
    {(error || data.error) && <p role="alert">{error || data.error}</p>}
    {ready && <DayCalendar key={selectedDateKey} start={data.start} end={data.end} now={data.now}
      clockChanges={data.signals.filter(s=>s.kind==='clock')} spans={spans} timeFormat={timeFormat} edit={openBlock}/>}
      <ActivityFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        mode={dialogMode}
        initialActivity={editingActivity}
        categories={selectableCategories}
        categoryMap={categoryMap}
        isSubmitting={isSubmitting}
        onSubmit={handleFormSubmit}
      />
    </section>
}
