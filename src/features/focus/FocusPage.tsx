import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pause, Play, Square } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBanner } from '@/components/ui/status-banner'
import {
  formatClockTime,
  formatCountdown,
  formatDurationHms,
  validateFocusDurationMinutes,
} from '@/domain/timer'
import { useFocus } from '@/features/focus/useFocus'
import { cn } from '@/lib/utils'

const PRESET_MINUTES = [15, 25, 45, 60] as const

/** Rize-inspired Focus Sessions workspace with wall-clock countdown and session history. */
export function FocusPage() {
  const {
    categories,
    categoryMap,
    activeFocusSession,
    blockingActivity,
    lastCompletedFocusSession,
    remainingMs,
    elapsedMs,
    defaultFocusMinutes,
    recentSessions,
    timeFormat,
    isLoading,
    isTransitioning,
    error,
    successMessage,
    startSession,
    pauseSession,
    resumeSession,
    stopSession,
  } = useFocus()

  const [labelInput, setLabelInput] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [durationMinutesRaw, setDurationMinutesRaw] = useState(() => String(defaultFocusMinutes))
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedCategoryId && categories.length > 0) {
      setSelectedCategoryId(categories[0]?.id ?? '')
    }
  }, [categories, selectedCategoryId])

  useEffect(() => {
    setDurationMinutesRaw(String(defaultFocusMinutes))
  }, [defaultFocusMinutes])

  const parsedTarget = useMemo(
    () => validateFocusDurationMinutes(durationMinutesRaw),
    [durationMinutesRaw],
  )

  const activeCategory = activeFocusSession
    ? categoryMap[activeFocusSession.categoryId]
    : undefined

  const statusLabel = activeFocusSession
    ? activeFocusSession.status === 'running'
      ? 'Running'
      : 'Paused'
    : lastCompletedFocusSession
      ? 'Completed'
      : 'Ready'

  async function handleStartSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ('error' in parsedTarget) {
      setFormError(parsedTarget.error)
      return
    }
    if (!selectedCategoryId) {
      setFormError('Please select a category.')
      return
    }
    setFormError(null)
    try {
      await startSession({
        label: labelInput,
        categoryId: selectedCategoryId,
        targetDurationMs: parsedTarget.targetDurationMs,
      })
      setLabelInput('')
    } catch {
      // Handled by store error banner.
    }
  }

  return (
    <section className="space-y-5">
      <div className="border-b border-border pb-4">
        <h1 className="text-[16px] font-semibold tracking-tight">Focus Sessions</h1>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          Run uninterrupted countdown focus blocks with pause accounting and reload recovery.
        </p>
      </div>

      {error ? <StatusBanner variant="error" message={error} /> : null}
      {formError ? <StatusBanner variant="error" message={formError} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {blockingActivity ? (
        <StatusBanner
          variant="info"
          message={`Activity timer "${blockingActivity.title}" is currently ${blockingActivity.status}. Stop it before starting a focus session.`}
        />
      ) : null}

      <div className="overflow-hidden rounded-[6px] border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                activeFocusSession?.status === 'running'
                  ? 'bg-primary'
                  : activeFocusSession?.status === 'paused'
                    ? 'bg-amber-400'
                    : lastCompletedFocusSession
                      ? 'bg-emerald-400'
                      : 'bg-[#3d3d3d]',
              )}
              aria-hidden="true"
            />
            <span data-testid="focus-status-label" className="text-[12px] font-medium text-muted-foreground">
              {statusLabel}
            </span>
          </div>

          <span className="text-[11px] tabular-nums text-muted-foreground">
            {activeFocusSession?.targetDurationMs
              ? `Target: ${formatCountdown(activeFocusSession.targetDurationMs)}`
              : !('error' in parsedTarget)
                ? `Target: ${formatCountdown(parsedTarget.targetDurationMs)}`
                : 'Invalid duration'}
          </span>
        </div>

        {activeFocusSession ? (
          <div className="flex flex-col justify-between gap-4 px-4 py-5 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeCategory?.color ?? '#666666' }}
                  aria-hidden="true"
                />
                <span className="text-[14px] font-semibold text-foreground">
                  {activeFocusSession.label}
                </span>
                <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {activeCategory?.name ?? 'Category'}
                </span>
              </div>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                Elapsed: {formatDurationHms(elapsedMs)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div
                data-testid="focus-countdown-display"
                className="font-mono text-[28px] font-semibold tracking-tight tabular-nums text-foreground"
              >
                {formatCountdown(remainingMs)}
              </div>

              <div className="flex items-center gap-2">
                {activeFocusSession.status === 'running' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTransitioning}
                    onClick={() => void pauseSession()}
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isTransitioning}
                    onClick={() => void resumeSession()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isTransitioning}
                  onClick={() => void stopSession()}
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form noValidate onSubmit={(e) => void handleStartSubmit(e)} className="space-y-4 p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid flex-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="focus-category-select" className="text-[12px]">
                    Category
                  </Label>
                  <Select
                    value={selectedCategoryId}
                    onValueChange={setSelectedCategoryId}
                    disabled={isLoading || blockingActivity !== null}
                  >
                    <SelectTrigger id="focus-category-select" aria-label="Focus category">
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
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="focus-title-input" className="text-[12px]">
                    Session title (optional)
                  </Label>
                  <Input
                    id="focus-title-input"
                    placeholder="What are you focusing on?"
                    value={labelInput}
                    disabled={isLoading || blockingActivity !== null}
                    onChange={(e) => setLabelInput(e.target.value)}
                    maxLength={120}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="focus-duration-input" className="text-[12px]">
                    Duration (minutes)
                  </Label>
                  <Input
                    id="focus-duration-input"
                    type="number"
                    min={1}
                    max={240}
                    step={1}
                    value={durationMinutesRaw}
                    disabled={isLoading || blockingActivity !== null}
                    onChange={(e) => {
                      setDurationMinutesRaw(e.target.value)
                      if (formError) {
                        setFormError(null)
                      }
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 lg:justify-end">
                <div
                  data-testid="focus-countdown-display"
                  className="font-mono text-[22px] font-semibold tabular-nums text-muted-foreground"
                >
                  {!('error' in parsedTarget)
                    ? formatCountdown(parsedTarget.targetDurationMs)
                    : '--:--'}
                </div>

                <Button
                  type="submit"
                  size="sm"
                  disabled={isLoading || isTransitioning || blockingActivity !== null}
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Focus
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <span className="text-[11px] text-muted-foreground">Presets</span>
              <div
                className="inline-flex rounded-[6px] border border-border bg-[#0d0d0d] p-0.5"
                role="group"
                aria-label="Focus duration presets"
              >
                {PRESET_MINUTES.map((mins) => {
                  const isSelected = durationMinutesRaw.trim() === String(mins)
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={isLoading || blockingActivity !== null}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setDurationMinutesRaw(String(mins))
                        if (formError) {
                          setFormError(null)
                        }
                      }}
                      className={cn(
                        'rounded-[4px] px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors disabled:opacity-50',
                        isSelected
                          ? 'bg-[#242424] text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {mins}m
                    </button>
                  )
                })}
              </div>
            </div>
          </form>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading focus sessions...
        </div>
      ) : (
        <div className="overflow-hidden rounded-[6px] border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="text-[13px] font-medium">Focus Session History</h2>
              <p className="text-[12px] text-muted-foreground">
                Completed and stopped countdown focus blocks.
              </p>
            </div>
            <span className="text-[12px] tabular-nums text-muted-foreground">
              {recentSessions.length} {recentSessions.length === 1 ? 'session' : 'sessions'}
            </span>
          </div>

          {recentSessions.length === 0 ? (
            <div className="px-4 py-5 text-[13px] text-muted-foreground">
              No focus sessions recorded yet. Choose a duration above to start your first block.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentSessions.map((session) => {
                const cat = categoryMap[session.categoryId]
                const isCompleted = session.status === 'completed'
                return (
                  <li
                    key={session.id}
                    className="flex flex-col justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat?.color ?? '#666666' }}
                        aria-hidden="true"
                      />
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {session.label}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {cat?.name ?? 'Uncategorized'}
                        </span>
                        <Badge variant={isCompleted ? 'default' : 'outline'}>
                          {isCompleted ? 'Completed' : 'Stopped'}
                        </Badge>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-[13px] font-medium tabular-nums text-foreground">
                        {formatDurationHms(session.activeDurationMs)}
                        {session.targetDurationMs ? (
                          <span className="ml-1.5 text-[11px] text-muted-foreground">
                            / {formatCountdown(session.targetDurationMs)}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] tabular-nums text-muted-foreground">
                        {session.dateKey} · {formatClockTime(session.startedAt, timeFormat)} –{' '}
                        {session.endedAt !== null
                          ? formatClockTime(session.endedAt, timeFormat)
                          : 'Active'}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
