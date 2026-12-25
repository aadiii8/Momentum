import { useEffect, useState, type FormEvent } from 'react'
import { Pause, Play, Plus, Square } from 'lucide-react'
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
import type { Activity } from '@/domain/models'
import { formatDurationHms, type ValidatedManualActivity } from '@/domain/timer'
import { ActivityFormDialog } from '@/features/tracker/ActivityFormDialog'
import { ActivityRow } from '@/features/tracker/ActivityRow'
import { useTracker } from '@/features/tracker/useTracker'
import { cn } from '@/lib/utils'

/** Rize-inspired Activity Tracker with wall-clock live timer and manual activity CRUD. */
export function TrackerPage() {
  const {
    categories,
    categoryMap,
    activeActivity,
    blockingFocusSession,
    elapsedMs,
    todayDateKey,
    todayActivities,
    todayTotalMs,
    recentActivities,
    timeFormat,
    isLoading,
    isSubmitting,
    isTransitioning,
    error,
    successMessage,
    clearFeedback,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    createManualActivity,
    updateManualActivity,
    deleteActivity,
  } = useTracker()

  const [titleInput, setTitleInput] = useState('')
  const [notesInput, setNotesInput] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [startFormError, setStartFormError] = useState<string | null>(null)

  const [manualDialogOpen, setManualDialogOpen] = useState(false)
  const [manualDialogMode, setManualDialogMode] = useState<'create' | 'edit'>('create')
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null)

  useEffect(() => {
    if (!selectedCategoryId && categories.length > 0) {
      setSelectedCategoryId(categories[0]?.id ?? '')
    }
  }, [categories, selectedCategoryId])

  const activeCategory = activeActivity ? categoryMap[activeActivity.categoryId] : undefined

  async function handleStartSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (titleInput.trim().length === 0) {
      setStartFormError('Activity title is required.')
      return
    }
    if (!selectedCategoryId) {
      setStartFormError('Please select a category.')
      return
    }
    setStartFormError(null)
    try {
      await startTimer({
        title: titleInput,
        categoryId: selectedCategoryId,
        notes: notesInput,
      })
      setTitleInput('')
      setNotesInput('')
    } catch {
      // Error state is handled in store/hook banner.
    }
  }

  function openCreateManual() {
    clearFeedback()
    setManualDialogMode('create')
    setEditingActivity(null)
    setManualDialogOpen(true)
  }

  function openEditActivity(activity: Activity) {
    clearFeedback()
    setManualDialogMode('edit')
    setEditingActivity(activity)
    setManualDialogOpen(true)
  }

  async function handleManualSubmit(values: ValidatedManualActivity) {
    if (manualDialogMode === 'create') {
      await createManualActivity(values)
    } else if (editingActivity) {
      await updateManualActivity(editingActivity, values)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) {
      return
    }
    await deleteActivity(deleteTarget.id)
    setDeleteTarget(null)
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[16px] font-semibold tracking-tight">Activity Tracker</h1>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Track live tasks with wall-clock precision or log historical activities.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openCreateManual}
          disabled={isLoading || categories.length === 0}
        >
          <Plus className="h-3.5 w-3.5" />
          Log Manual Activity
        </Button>
      </div>

      {error ? <StatusBanner variant="error" message={error} /> : null}
      {startFormError ? <StatusBanner variant="error" message={startFormError} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {blockingFocusSession ? (
        <StatusBanner
          variant="info"
          message={`Focus session "${blockingFocusSession.label}" is currently ${blockingFocusSession.status}. Stop it before starting an activity timer.`}
        />
      ) : null}

      <div className="overflow-hidden rounded-[6px] border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                activeActivity?.status === 'running'
                  ? 'bg-primary'
                  : activeActivity?.status === 'paused'
                    ? 'bg-amber-400'
                    : 'bg-[#3f414a]',
              )}
              aria-hidden="true"
            />
            <span className="text-[12px] font-medium text-muted-foreground">
              {activeActivity?.status === 'running'
                ? 'Running'
                : activeActivity?.status === 'paused'
                  ? 'Paused'
                  : 'Ready to track'}
            </span>
          </div>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            Today total: {formatDurationHms(todayTotalMs)}
          </span>
        </div>

        {activeActivity ? (
          <div className="flex flex-col justify-between gap-4 px-4 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeCategory?.color ?? '#64748b' }}
                  aria-hidden="true"
                />
                <span className="text-[14px] font-semibold text-foreground">
                  {activeActivity.title}
                </span>
                <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {activeCategory?.name ?? 'Category'}
                </span>
              </div>
              {activeActivity.notes ? (
                <p className="text-[12px] text-muted-foreground">{activeActivity.notes}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div
                data-testid="active-timer-display"
                className="font-mono text-[24px] font-semibold tracking-tight tabular-nums text-foreground"
              >
                {formatDurationHms(elapsedMs)}
              </div>

              <div className="flex items-center gap-2">
                {activeActivity.status === 'running' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTransitioning}
                    onClick={() => void pauseTimer()}
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isTransitioning}
                    onClick={() => void resumeTimer()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume
                  </Button>
                )}

                <Button
                  type="button"
                  variant={activeActivity.status === 'running' ? 'default' : 'outline'}
                  size="sm"
                  disabled={isTransitioning}
                  onClick={() => void stopTimer()}
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => void handleStartSubmit(e)}
            className="grid gap-3 p-4 lg:grid-cols-[180px_1fr_1fr_auto_auto] lg:items-center"
          >
            <Select
              value={selectedCategoryId}
              onValueChange={setSelectedCategoryId}
              disabled={isLoading || blockingFocusSession !== null}
            >
              <SelectTrigger aria-label="Activity category">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              aria-label="Activity name"
              placeholder="What are you working on?"
              value={titleInput}
              disabled={isLoading || blockingFocusSession !== null}
              onChange={(e) => {
                setTitleInput(e.target.value)
                if (startFormError) {
                  setStartFormError(null)
                }
              }}
              maxLength={120}
            />

            <Input
              aria-label="Activity description"
              placeholder="Description (optional)"
              value={notesInput}
              disabled={isLoading || blockingFocusSession !== null}
              onChange={(e) => setNotesInput(e.target.value)}
              maxLength={300}
            />

            <div
              data-testid="active-timer-display"
              className="font-mono text-[18px] font-semibold tabular-nums text-muted-foreground lg:px-2"
            >
              00:00:00
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={isLoading || isTransitioning || blockingFocusSession !== null}
            >
              <Play className="h-3.5 w-3.5" />
              Start
            </Button>
          </form>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading activities...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Today&apos;s Tracked Activities</h2>
                <p className="text-[12px] text-muted-foreground">
                  Completed activities overlapping {todayDateKey}.
                </p>
              </div>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {todayActivities.length} {todayActivities.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {todayActivities.length === 0 ? (
              <div className="px-4 py-5 text-[13px] text-muted-foreground">
                No completed activities recorded today yet. Start the timer above or log a manual
                entry.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {todayActivities.map(({ activity, durationForTodayMs }) => (
                  <ActivityRow
                    key={activity.id}
                    activity={activity}
                    category={categoryMap[activity.categoryId]}
                    displayDurationMs={durationForTodayMs}
                    timeFormat={timeFormat}
                    onEdit={openEditActivity}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Recent Activity History</h2>
                <p className="text-[12px] text-muted-foreground">
                  Most recent completed timer and manual activity entries.
                </p>
              </div>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {recentActivities.length} {recentActivities.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {recentActivities.length === 0 ? (
              <div className="px-4 py-5 text-[13px] text-muted-foreground">
                No activity history yet.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {recentActivities.map((activity) => (
                  <ActivityRow
                    key={activity.id}
                    activity={activity}
                    category={categoryMap[activity.categoryId]}
                    displayDurationMs={activity.durationMs}
                    timeFormat={timeFormat}
                    showDate
                    onEdit={openEditActivity}
                    onDelete={setDeleteTarget}
                  />
                ))}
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
        categories={categories}
        categoryMap={categoryMap}
        isSubmitting={isSubmitting}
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
        isPending={isSubmitting}
        onConfirm={handleConfirmDelete}
      />
    </section>
  )
}
