import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Activity, Category, TimeFormat } from '@/domain/models'
import { formatClockTime, formatDurationHms } from '@/domain/timer'

interface ActivityRowProps {
  activity: Activity
  category?: Category
  displayDurationMs: number
  timeFormat: TimeFormat
  showDate?: boolean
  onEdit: (activity: Activity) => void
  onDelete: (activity: Activity) => void
}

/** Compact Rize-inspired row displaying a completed tracked or manual activity. */
export function ActivityRow({
  activity,
  category,
  displayDurationMs,
  timeFormat,
  showDate = false,
  onEdit,
  onDelete,
}: ActivityRowProps) {
  const startLabel = formatClockTime(activity.startedAt, timeFormat)
  const endLabel =
    activity.endedAt !== null ? formatClockTime(activity.endedAt, timeFormat) : 'Active'

  return (
    <li className="flex flex-col justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center">
      <div className="flex items-start gap-3 min-w-0 sm:items-center">
        <span
          className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full sm:mt-0"
          style={{ backgroundColor: category?.color ?? '#64748b' }}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[13px] font-medium text-foreground">
              {activity.title}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {category?.name ?? 'Uncategorized'}
            </span>
            {activity.entryType === 'manual' ? (
              <span className="rounded border border-border px-1.5 py-0.2 text-[10px] text-muted-foreground">
                Manual
              </span>
            ) : null}
          </div>
          {activity.notes ? (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{activity.notes}</p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 shrink-0 sm:justify-end">
        <div className="text-right">
          <div className="font-mono text-[13px] font-medium tabular-nums text-foreground">
            {formatDurationHms(displayDurationMs)}
          </div>
          <div className="text-[11px] tabular-nums text-muted-foreground">
            {showDate ? `${activity.dateKey} · ` : ''}
            {startLabel} – {endLabel}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onEdit(activity)}
            aria-label={`Edit ${activity.title}`}
          >
            <Pencil className="h-3 w-3" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-red-400 hover:text-red-300"
            onClick={() => onDelete(activity)}
            aria-label={`Delete ${activity.title}`}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>
    </li>
  )
}
