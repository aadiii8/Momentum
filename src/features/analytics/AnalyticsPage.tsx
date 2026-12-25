import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBanner } from '@/components/ui/status-banner'
import type { AnalyticsDatePreset } from '@/domain/analytics'
import { formatClockTime, formatCountdown, formatDurationHms } from '@/domain/timer'
import { CategoryBreakdownList } from '@/features/analytics/CategoryBreakdownList'
import { CategoryDistributionChart } from '@/features/analytics/charts/CategoryDistributionChart'
import { DailyTrendChart } from '@/features/analytics/charts/DailyTrendChart'
import { useAnalytics } from '@/features/analytics/useAnalytics'
import { cn } from '@/lib/utils'

const PRESET_OPTIONS: Array<{ id: AnalyticsDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'thisWeek', label: 'This Week' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'last30', label: 'Last 30 Days' },
  { id: 'custom', label: 'Custom' },
]

/** Rize-inspired Analytics view with date range filtering, Recharts trends, and breakdowns. */
export function AnalyticsPage() {
  const {
    preset,
    startDateKey,
    endDateKey,
    customStartDateKey,
    customEndDateKey,
    rangeError,
    summary,
    categoryMap,
    timeFormat,
    isLoading,
    error,
    setPreset,
    setCustomRange,
  } = useAnalytics()

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[16px] font-semibold tracking-tight">Analytics</h1>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Logged time distribution and session trends ({startDateKey} to {endDateKey}).
          </p>
        </div>

        <div
          className="inline-flex flex-wrap rounded-[6px] border border-border bg-[#0d0d10] p-0.5"
          role="group"
          aria-label="Analytics date range"
        >
          {PRESET_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={preset === option.id}
              onClick={() => setPreset(option.id)}
              className={cn(
                'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors',
                preset === option.id
                  ? 'bg-[#22222b] text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' ? (
        <div className="flex flex-wrap items-end gap-3 rounded-[6px] border border-border bg-card px-4 py-3">
          <div className="space-y-1">
            <Label htmlFor="analytics-custom-start" className="text-[11px] text-muted-foreground">
              From date
            </Label>
            <Input
              id="analytics-custom-start"
              type="date"
              value={customStartDateKey}
              onChange={(e) => setCustomRange(e.target.value, customEndDateKey)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="analytics-custom-end" className="text-[11px] text-muted-foreground">
              To date
            </Label>
            <Input
              id="analytics-custom-end"
              type="date"
              value={customEndDateKey}
              onChange={(e) => setCustomRange(customStartDateKey, e.target.value)}
              className="w-40"
            />
          </div>
        </div>
      ) : null}

      {rangeError ? <StatusBanner variant="error" message={rangeError} /> : null}
      {error ? <StatusBanner variant="error" message={error} /> : null}

      {isLoading || !summary ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading analytics...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-card sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Total Tracked</p>
              <p
                data-testid="analytics-total-tracked"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {formatDurationHms(summary.totalTrackedMs)}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                Prod {formatDurationHms(summary.productiveMs)} · Break{' '}
                {formatDurationHms(summary.breakMs)}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Daily Average</p>
              <p
                data-testid="analytics-daily-average"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {formatDurationHms(summary.averageDailyTrackedMs)}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                Across {summary.dayCount} {summary.dayCount === 1 ? 'day' : 'days'}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Total Focus Time</p>
              <p
                data-testid="analytics-total-focus"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {formatDurationHms(summary.totalFocusMs)}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                Completed {formatDurationHms(summary.completedFocusMs)}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Focus Sessions</p>
              <p
                data-testid="analytics-focus-counts"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {summary.completedFocusCount} / {summary.stoppedFocusCount}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Completed / Stopped</p>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="px-4 py-2.5">
              <span className="text-[11px] text-muted-foreground">Productive-classified</span>
              <p className="font-mono text-[14px] font-medium tabular-nums">
                {formatDurationHms(summary.productiveMs)}
              </p>
            </div>
            <div className="px-4 py-2.5">
              <span className="text-[11px] text-muted-foreground">Neutral-classified</span>
              <p className="font-mono text-[14px] font-medium tabular-nums text-muted-foreground">
                {formatDurationHms(summary.neutralMs)}
              </p>
            </div>
            <div className="px-4 py-2.5">
              <span className="text-[11px] text-muted-foreground">Break-classified</span>
              <p className="font-mono text-[14px] font-medium tabular-nums text-amber-400">
                {formatDurationHms(summary.breakMs)}
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-[13px] font-medium">Daily Tracked-Time Trend</h2>
                  <p className="text-[12px] text-muted-foreground">
                    Productive, neutral, and break time per calendar day.
                  </p>
                </div>
              </div>
              <div className="p-4">
                <DailyTrendChart data={summary.dailyTrend} />
              </div>
            </div>

            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Category Distribution</h2>
                <p className="text-[12px] text-muted-foreground">
                  Share of logged time across categories in this range.
                </p>
              </div>
              <div className="p-4">
                <CategoryDistributionChart items={summary.categoryBreakdown} />
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-[13px] font-medium">Category Breakdown</h2>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {summary.categoryBreakdown.length}{' '}
                {summary.categoryBreakdown.length === 1 ? 'category' : 'categories'}
              </span>
            </div>
            <CategoryBreakdownList items={summary.categoryBreakdown} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Activity History</h2>
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {summary.activitiesInRange.length}{' '}
                  {summary.activitiesInRange.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              {summary.activitiesInRange.length === 0 ? (
                <div className="px-4 py-5 text-[13px] text-muted-foreground">
                  No qualifying activities in this date range.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {summary.activitiesInRange.map((activity) => {
                    const cat = categoryMap[activity.categoryId]
                    return (
                      <li
                        key={activity.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: cat?.color ?? '#64748b' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium">{activity.title}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {cat?.name ?? 'Unknown Category'} · {activity.dateKey}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-[13px] tabular-nums">
                            {formatDurationHms(activity.durationMs)}
                          </p>
                          <p className="text-[11px] tabular-nums text-muted-foreground">
                            {formatClockTime(activity.startedAt, timeFormat)}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Focus Session History</h2>
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {summary.focusSessionsInRange.length}{' '}
                  {summary.focusSessionsInRange.length === 1 ? 'session' : 'sessions'}
                </span>
              </div>
              {summary.focusSessionsInRange.length === 0 ? (
                <div className="px-4 py-5 text-[13px] text-muted-foreground">
                  No qualifying focus sessions in this date range.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {summary.focusSessionsInRange.map((session) => {
                    const cat = categoryMap[session.categoryId]
                    const isCompleted = session.status === 'completed'
                    return (
                      <li
                        key={session.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: cat?.color ?? '#64748b' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13px] font-medium">
                                {session.label}
                              </span>
                              <Badge variant={isCompleted ? 'default' : 'outline'}>
                                {isCompleted ? 'Completed' : 'Stopped'}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {cat?.name ?? 'Unknown Category'} · {session.dateKey}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-[13px] tabular-nums">
                            {formatDurationHms(session.activeDurationMs)}
                          </p>
                          <p className="text-[11px] tabular-nums text-muted-foreground">
                            {formatClockTime(session.startedAt, timeFormat)}
                            {session.targetDurationMs
                              ? ` · / ${formatCountdown(session.targetDurationMs)}`
                              : ''}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
