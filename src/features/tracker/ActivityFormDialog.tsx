import { trackingNow } from '@/domain/tracking-clock'
import { useSettingsStore } from '@/stores/settings-store'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import type { Activity, Category } from '@/domain/models'
import {
  formatDurationHms,
  formatTimeInputValue,
  parseLocalDateTimeMs,
  validateManualActivityInput,
  type ValidatedManualActivity,
} from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'

interface ActivityFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  initialActivity?: Activity | null
  categories: readonly Category[]
  categoryMap: Record<string, Category>
  isSubmitting: boolean
  onSubmit: (values: ValidatedManualActivity) => Promise<void>
}

export function ActivityFormDialog({
  open,
  onOpenChange,
  mode,
  initialActivity,
  categories,
  categoryMap,
  isSubmitting,
  onSubmit,
}: ActivityFormDialogProps) {
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [startDateKey, setStartDateKey] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endDateKey, setEndDateKey] = useState('')
  const [endTime, setEndTime] = useState('')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    if (mode === 'edit' && initialActivity) {
      const endMs = initialActivity.endedAt ?? initialActivity.startedAt
      setTitle(initialActivity.title)
      setCategoryId(initialActivity.categoryId)
      setStartDateKey(formatLocalDateKey(initialActivity.startedAt))
      setStartTime(formatTimeInputValue(initialActivity.startedAt))
      setEndDateKey(formatLocalDateKey(endMs))
      setEndTime(formatTimeInputValue(endMs))
      setNotes(initialActivity.notes ?? '')
    } else {
      const nowMs = trackingNow()
      const thirtyMinAgo = nowMs - 30 * 60_000
      setTitle('')
      setCategoryId(categories[0]?.id ?? '')
      setStartDateKey(formatLocalDateKey(thirtyMinAgo))
      setStartTime(formatTimeInputValue(thirtyMinAgo))
      setEndDateKey(formatLocalDateKey(nowMs))
      setEndTime(formatTimeInputValue(nowMs))
      setNotes('')
    }
    setFormError(null)
  }, [open, mode, initialActivity, categories])

  const availableCategories = useMemo(() => {
    if (
      mode === 'edit' &&
      initialActivity &&
      !categories.some((c) => c.id === initialActivity.categoryId)
    ) {
      const archived = categoryMap[initialActivity.categoryId]
      return archived ? [archived, ...categories] : [...categories]
    }
    return [...categories]
  }, [mode, initialActivity, categories, categoryMap])

  const previewDuration = useMemo(() => {
    const startMs = parseLocalDateTimeMs(startDateKey, startTime)
    const endMs = parseLocalDateTimeMs(endDateKey, endTime)
    if (startMs === null || endMs === null || endMs <= startMs) {
      return null
    }
    return formatDurationHms(endMs - startMs)
  }, [startDateKey, startTime, endDateKey, endTime])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateManualActivityInput({
      title,
      categoryId,
      startDateKey,
      startTime,
      endDateKey,
      endTime,
      notes,
    })

    if ('error' in validation) {
      setFormError(validation.error)
      return
    }

    setFormError(null)
    try {
      await onSubmit(validation)
      onOpenChange(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save activity.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Log Manual Activity' : 'Edit Activity'}</DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Record a completed activity with start and end timestamps.'
              : 'Update activity details, category, or historical start and end times.'}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError ? <StatusBanner variant="error" message={formError} /> : null}

          <div className="space-y-1.5">
            <Label htmlFor="manual-activity-title" className="text-[12px]">
              Activity title
            </Label>
            <Input
              id="manual-activity-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                if (formError) {
                  setFormError(null)
                }
              }}
              placeholder="e.g., Code review, System design notes"
              maxLength={120}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="manual-activity-category" className="text-[12px]">
              Category
            </Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger id="manual-activity-category">
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent>
                {availableCategories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.isArchived ? ' (Archived)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="manual-start-date" className="text-[12px]">
                Start date
              </Label>
              <Input
                id="manual-start-date"
                type="date"
                value={startDateKey}
                onChange={(e) => {
                  setStartDateKey(e.target.value)
                  if (formError) {
                    setFormError(null)
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-start-time" className="text-[12px]">
                Start time
              </Label>
              <ClockInput id="manual-start-time" label="Start" value={startTime}
                change={value => { setStartTime(value); setFormError(null) }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="manual-end-date" className="text-[12px]">
                End date
              </Label>
              <Input
                id="manual-end-date"
                type="date"
                value={endDateKey}
                onChange={(e) => {
                  setEndDateKey(e.target.value)
                  if (formError) {
                    setFormError(null)
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-end-time" className="text-[12px]">
                End time
              </Label>
              <ClockInput id="manual-end-time" label="End" value={endTime}
                change={value => { setEndTime(value); setFormError(null) }} />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-[5px] border border-border bg-[#0d0d10] px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">Calculated span</span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {previewDuration ?? 'Invalid range'}
            </span>
          </div>

          {mode === 'edit' && initialActivity && initialActivity.pauseIntervals.length > 0 ? (
            <p className="text-[11px] text-muted-foreground">
              Note: Editing start or end times recalculates duration from the exact new span.
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="manual-activity-notes" className="text-[12px]">
              Description (optional)
            </Label>
            <Input
              id="manual-activity-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional context or notes"
              maxLength={300}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Save Activity'
                  : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ClockInput({ id, label, value, change }: {
  id: string
  label: string
  value: string
  change: (value: string) => void
}) {
  const twelve = useSettingsStore(s => s.settings?.timeFormat !== '24h')
  const [hour = 0, minute = 0] = value.split(':').map(Number)
  const pad = (n: number) => String(n).padStart(2, '0')
  const update = (h: number, m: number) => change(pad(h) + ':' + pad(m))
  const style = 'min-w-0 bg-card text-xs tabular-nums'
  return <div className="flex h-9 items-center gap-1 rounded-md border border-input bg-card px-1">
    <select id={id} className={style} value={twelve ? hour % 12 || 12 : hour}
      onChange={e => update(twelve ? Number(e.target.value) % 12 + (hour >= 12 ? 12 : 0) : Number(e.target.value), minute)}>
      {Array.from({ length: twelve ? 12 : 24 }, (_, i) => {
        const h = twelve ? i + 1 : i
        return <option key={h} value={h}>{twelve ? h : pad(h)}</option>
      })}
    </select>
    <span aria-hidden="true">:</span>
    <select aria-label={label + ' minutes'} className={style} value={minute}
      onChange={e => update(hour, Number(e.target.value))}>
      {Array.from({ length: 60 }, (_, i) => <option key={i} value={i}>{pad(i)}</option>)}
    </select>
    {twelve && <select aria-label={label + ' AM/PM'} className={style} value={hour >= 12 ? 'PM' : 'AM'}
      onChange={e => update(hour % 12 + (e.target.value === 'PM' ? 12 : 0), minute)}>
      <option>AM</option><option>PM</option>
    </select>}
  </div>
}
