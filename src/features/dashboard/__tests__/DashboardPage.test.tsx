import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { formatLocalDateKey } from '@/domain/validation'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('DashboardPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('displays empty states and zero metrics when no records exist', async () => {
    harness = await createTestHarness('dashboard_empty')

    render(
      <MemoryRouter>
        <RepositoryProvider repositories={harness.repos}>
          <DashboardPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByTestId('kpi-tracked-today')).toHaveTextContent('00:00:00')
    expect(screen.getByTestId('kpi-productive-today')).toHaveTextContent('00:00:00')
    expect(screen.getByTestId('kpi-neutral-today')).toHaveTextContent('00:00:00')
    expect(screen.getByTestId('kpi-break-today')).toHaveTextContent('00:00:00')
    expect(screen.getByTestId('kpi-focus-today')).toHaveTextContent('00:00:00')
    expect(screen.getByText(/No tracked time today yet/i)).toBeInTheDocument()
    expect(screen.getByText(/No completed activities yet/i)).toBeInTheDocument()
    expect(screen.getByText(/No focus sessions yet/i)).toBeInTheDocument()
    expect(screen.getByText('Default Template')).toBeInTheDocument()
  })

  it('renders accurate daily totals, goal progress with date override, breakdown, and recent history', async () => {
    const fixedNow = new Date(2026, 11, 18, 15, 0, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fixedNow)
    const todayKey = formatLocalDateKey(fixedNow)

    harness = await createTestHarness('dashboard_populated')

    // Set a date-specific goal override for today
    await harness.repos.dailyGoals.upsertForDate(todayKey, {
      productiveTargetMs: 60 * 60_000, // 1h
      focusTargetMs: 30 * 60_000, // 30m
    })

    // 30m productive activity + 15m break activity + 25m completed focus + 5m neutral stopped focus
    await harness.repos.activities.create({
      title: 'Implement analytics engine',
      categoryId: 'default-coding',
      startedAt: new Date(2026, 11, 18, 9, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 9, 30, 0, 0).getTime(),
      durationMs: 30 * 60_000,
      dateKey: todayKey,
      status: 'completed',
      entryType: 'manual',
    })

    await harness.repos.activities.create({
      title: 'Lunch break',
      categoryId: 'default-entertainment',
      startedAt: new Date(2026, 11, 18, 12, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 12, 15, 0, 0).getTime(),
      durationMs: 15 * 60_000,
      dateKey: todayKey,
      status: 'completed',
      entryType: 'manual',
    })

    await harness.repos.focusSessions.create({
      label: 'Deep coding sprint',
      categoryId: 'default-coding',
      mode: 'countdown',
      targetDurationMs: 25 * 60_000,
      startedAt: new Date(2026, 11, 18, 10, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 10, 25, 0, 0).getTime(),
      activeDurationMs: 25 * 60_000,
      dateKey: todayKey,
      status: 'completed',
    })

    await harness.repos.focusSessions.create({
      label: 'Errand planning',
      categoryId: 'default-personal',
      mode: 'countdown',
      targetDurationMs: 15 * 60_000,
      startedAt: new Date(2026, 11, 18, 13, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 13, 5, 0, 0).getTime(),
      activeDurationMs: 5 * 60_000,
      dateKey: todayKey,
      status: 'aborted',
    })

    render(
      <MemoryRouter>
        <RepositoryProvider repositories={harness.repos}>
          <DashboardPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    // Total = 30 + 15 + 25 + 5 = 75m (01:15:00)
    expect(await screen.findByTestId('kpi-tracked-today')).toHaveTextContent('01:15:00')
    expect(screen.getByTestId('kpi-productive-today')).toHaveTextContent('00:55:00')
    expect(screen.getByTestId('kpi-neutral-today')).toHaveTextContent('00:05:00')
    expect(screen.getByTestId('kpi-break-today')).toHaveTextContent('00:15:00')
    expect(screen.getByTestId('kpi-focus-today')).toHaveTextContent('00:25:00')
    expect(screen.getByText('1 session')).toBeInTheDocument()

    expect(screen.getByText('Date Override')).toBeInTheDocument()
    expect(screen.getByText('92%')).toBeInTheDocument() // 55m / 60m
    expect(screen.getByText('100%')).toBeInTheDocument() // 30m focus / 30m goal

    expect(screen.getByText('Implement analytics engine')).toBeInTheDocument()
    expect(screen.getByText('Deep coding sprint')).toBeInTheDocument()
  })

  it('shows live active timer elapsed readout separately from persisted completed totals without polling IndexedDB', async () => {
    const startMs = new Date(2026, 11, 18, 10, 0, 0, 0).getTime()
    const nowMs = startMs + 125_000 // 00:02:05 elapsed
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs)

    harness = await createTestHarness('dashboard_live_timer')

    await harness.repos.activities.create({
      title: 'Live Architecture Review',
      categoryId: 'default-coding',
      startedAt: startMs,
      endedAt: null,
      durationMs: 0,
      dateKey: formatLocalDateKey(startMs),
      status: 'running',
      entryType: 'timer',
    })

    const listSpy = vi.spyOn(harness.repos.activities, 'listByDateRange')

    render(
      <MemoryRouter>
        <RepositoryProvider repositories={harness.repos}>
          <DashboardPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByTestId('kpi-tracked-today')).toHaveTextContent('00:00:00')
    expect(screen.getByTestId('dashboard-live-timer-banner')).toBeInTheDocument()
    expect(screen.getByTestId('kpi-live-active-today')).toHaveTextContent('+ 00:02:05 live')
    expect(listSpy).toHaveBeenCalledTimes(1)
  })
})
