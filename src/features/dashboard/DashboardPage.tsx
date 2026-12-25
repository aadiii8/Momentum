import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { StatusBanner } from '@/components/ui/status-banner'
import { formatClockTime, formatCountdown, formatDurationHms } from '@/domain/timer'
import { CategoryBreakdownList } from '@/features/analytics/CategoryBreakdownList'
import { CategoryDistributionChart } from '@/features/analytics/charts/CategoryDistributionChart'
import { useDashboard } from '@/features/dashboard/useDashboard'

/** Rize-inspired Dashboard presenting today's tracked totals, goal progress, and recent logs. */
export function DashboardPage() {
  const {
    todayDateKey,
    summary,
    goalProgress,
    recentActivities,
    recentFocusSessions,
    categoryMap,
    activeTimer,
    timeFormat,
    isLoading,
    error,
  } = useDashboard()

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[16px] font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Overview of logged time and focus blocks for {todayDateKey}.
          </p>
        </div>

        <div className="flex items-center gap-2 text-[12px]">
          <Link
            to="/tracker"
            className="rounded-[5px] border border-border bg-[#151519] px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-[#1d1d23]"
          >
            Open Tracker
          </Link>
          <Link
            to="/focus"
            className="rounded-[5px] bg-primary px-2.5 py-1 font-medium text-primary-foreground transition-colors hover:bg-[#8a7cf8]"
          >
            Start Focus
          </Link>
        </div>
      </div>

      {error ? <StatusBanner variant="error" message={error} /> : null}
      {activeTimer ? (
        <div
          data-testid="dashboard-live-timer-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-primary/35 bg-[#141320] px-4 py-2.5 text-[12px]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                activeTimer.status === 'running' ? 'bg-primary' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate text-foreground">
              {activeTimer.kind === 'activity' ? 'Activity' : 'Focus'}{' '}
              <span className="font-medium">&ldquo;{activeTimer.title}&rdquo;</span> (
              {activeTimer.status}) — completed totals below exclude this live session.
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono font-medium tabular-nums text-foreground">
              {activeTimer.remainingMs !== null
                ? `${formatCountdown(activeTimer.remainingMs)} left`
                : `${formatDurationHms(activeTimer.liveElapsedTodayMs)} live`}
            </span>
            <Link to={activeTimer.href} className="text-primary hover:underline">
              View
            </Link>
          </div>
        </div>
      ) : null}

      {isLoading || !summary ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading dashboard summary...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-card sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Tracked Today</p>
              <p
                data-testid="kpi-tracked-today"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {formatDurationHms(summary.totalTrackedMs)}
              </p>
              {activeTimer ? (
                <p
                  data-testid="kpi-live-active-today"
                  className="mt-0.5 font-mono text-[11px] tabular-nums text-primary"
                >
                  + {formatDurationHms(activeTimer.liveElapsedTodayMs)} live
                </p>
              ) : null}
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Productive</p>
              <p
                data-testid="kpi-productive-today"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums text-foreground"
              >
                {formatDurationHms(summary.productiveMs)}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Neutral</p>
              <p
                data-testid="kpi-neutral-today"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums text-muted-foreground"
              >
                {formatDurationHms(summary.neutralMs)}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">Break</p>
              <p
                data-testid="kpi-break-today"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums text-amber-400"
              >
                {formatDurationHms(summary.breakMs)}
              </p>
            </div>

            <div className="col-span-2 px-4 py-3 sm:col-span-1">
              <p className="text-[11px] text-muted-foreground">Completed Focus</p>
              <p
                data-testid="kpi-focus-today"
                className="mt-1 font-mono text-[18px] font-semibold tracking-tight tabular-nums"
              >
                {formatDurationHms(summary.completedFocusMs)}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                {summary.completedFocusCount}{' '}
                {summary.completedFocusCount === 1 ? 'session' : 'sessions'}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Daily Goals</h2>
                <p className="text-[12px] text-muted-foreground">
                  Progress toward logged productive and focus targets for {todayDateKey}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {goalProgress ? (
                  <Badge variant={goalProgress.isDateOverride ? 'default' : 'outline'}>
                    {goalProgress.isDateOverride ? 'Date Override' : 'Default Template'}
                  </Badge>
                ) : null}
                <Link
                  to="/goals"
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                >
                  Configure
                </Link>
              </div>
            </div>

            {!goalProgress ? (
              <div className="px-4 py-5 text-[13px] text-muted-foreground">
                No daily goals configured.{' '}
                <Link to="/goals" className="text-primary hover:underline">
                  Set daily targets
                </Link>
                .
              </div>
            ) : (
              <div className="grid gap-4 divide-y divide-border p-4 md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="space-y-2 md:pr-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium">Daily Productivity Goal</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {goalProgress.productivity.percentage}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a20]">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${goalProgress.productivity.percentage}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
                    <span>
                      Logged: {formatDurationHms(goalProgress.productivity.actualMs)} /{' '}
                      {formatDurationHms(goalProgress.productivity.targetMs)}
                    </span>
                    <span>
                      {goalProgress.productivity.isMet
                        ? 'Target reached'
                        : `Remaining: ${formatDurationHms(goalProgress.productivity.remainingMs)}`}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-4 md:pt-0 md:pl-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium">Daily Focus Goal</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {goalProgress.focus.percentage}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a20]">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${goalProgress.focus.percentage}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
                    <span>
                      Logged: {formatDurationHms(goalProgress.focus.actualMs)} /{' '}
                      {formatDurationHms(goalProgress.focus.targetMs)}
                    </span>
                    <span>
                      {goalProgress.focus.isMet
                        ? 'Target reached'
                        : `Remaining: ${formatDurationHms(goalProgress.focus.remainingMs)}`}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-[13px] font-medium">Category Breakdown</h2>
                  <p className="text-[12px] text-muted-foreground">
                    Time logged per category today.
                  </p>
                </div>
                <Link
                  to="/analytics"
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                >
                  Full report
                </Link>
              </div>
              <CategoryBreakdownList
                items={summary.categoryBreakdown}
                emptyMessage="No tracked time today yet. Start an activity or focus session to see category breakdowns."
              />
            </div>

            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Today&apos;s Distribution</h2>
                <p className="text-[12px] text-muted-foreground">
                  Visual comparison across categories logged today.
                </p>
              </div>
              <div className="p-4">
                <CategoryDistributionChart items={summary.categoryBreakdown} />
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Recent Activities</h2>
                <Link
                  to="/tracker"
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                >
                  View all
                </Link>
              </div>
              {recentActivities.length === 0 ? (
                <div className="px-4 py-5 text-[13px] text-muted-foreground">
                  No completed activities yet.{' '}
                  <Link to="/tracker" className="text-primary hover:underline">
                    Track an activity
                  </Link>
                  .
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {recentActivities.map((activity) => {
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
                <h2 className="text-[13px] font-medium">Recent Focus Sessions</h2>
                <Link
                  to="/focus"
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                >
                  View all
                </Link>
              </div>
              {recentFocusSessions.length === 0 ? (
                <div className="px-4 py-5 text-[13px] text-muted-foreground">
                  No focus sessions yet.{' '}
                  <Link to="/focus" className="text-primary hover:underline">
                    Start a focus block
                  </Link>
                  .
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {recentFocusSessions.map((session) => {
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
                          {session.targetDurationMs ? (
                            <p className="text-[11px] tabular-nums text-muted-foreground">
                              / {formatCountdown(session.targetDurationMs)}
                            </p>
                          ) : null}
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
