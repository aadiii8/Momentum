import { Badge } from '@/components/ui/badge'
import type { CategoryBreakdownItem } from '@/domain/analytics'
import { formatDurationHms } from '@/domain/timer'

interface CategoryBreakdownListProps {
  items: readonly CategoryBreakdownItem[]
  emptyMessage?: string
}

const CLASSIFICATION_LABELS = {
  productive: 'Productive',
  neutral: 'Neutral',
  break: 'Break',
} as const

/** Compact Rize-inspired ranked category breakdown rows with share bars. */
export function CategoryBreakdownList({
  items,
  emptyMessage = 'No category time recorded in this period.',
}: CategoryBreakdownListProps) {
  if (items.length === 0) {
    return <div className="px-4 py-5 text-[13px] text-muted-foreground">{emptyMessage}</div>
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <li key={item.categoryId} className="space-y-1.5 px-4 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="truncate text-[13px] font-medium text-foreground">
                {item.name}
              </span>
              {item.isArchived ? <Badge variant="secondary">Archived</Badge> : null}
              {item.isMissing ? <Badge variant="outline">Missing</Badge> : null}
              <span className="text-[11px] text-muted-foreground">
                {CLASSIFICATION_LABELS[item.classification]}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono text-[13px] font-medium tabular-nums text-foreground">
                {formatDurationHms(item.durationMs)}
              </span>
              <span className="w-11 text-right text-[11px] tabular-nums text-muted-foreground">
                {item.percentage.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="h-1 w-full overflow-hidden rounded-full bg-[#1a1a20]">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                backgroundColor: item.color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
