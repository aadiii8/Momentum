import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('AnalyticsPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('switches date presets, validates custom ranges, and renders persisted metrics', async () => {
    const user = userEvent.setup()
    const fixedNow = new Date(2026, 11, 18, 16, 0, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fixedNow)

    harness = await createTestHarness('analytics_page_test')

    // Dec 18 (today): 40m coding activity + 25m completed focus
    await harness.repos.activities.create({
      title: 'Today coding',
      categoryId: 'default-coding',
      startedAt: new Date(2026, 11, 18, 9, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 9, 40, 0, 0).getTime(),
      durationMs: 40 * 60_000,
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'manual',
    })

    await harness.repos.focusSessions.create({
      label: 'Focus review',
      categoryId: 'default-work',
      mode: 'countdown',
      targetDurationMs: 25 * 60_000,
      startedAt: new Date(2026, 11, 18, 11, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 18, 11, 25, 0, 0).getTime(),
      activeDurationMs: 25 * 60_000,
      dateKey: '2026-12-18',
      status: 'completed',
    })

    // Dec 15 (within Last 7 Days): 20m stopped focus
    await harness.repos.focusSessions.create({
      label: 'Stopped prep',
      categoryId: 'default-learning',
      mode: 'countdown',
      targetDurationMs: 30 * 60_000,
      startedAt: new Date(2026, 11, 15, 14, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 15, 14, 20, 0, 0).getTime(),
      activeDurationMs: 20 * 60_000,
      dateKey: '2026-12-15',
      status: 'aborted',
    })

    // Dec 1 (within Last 30 Days): 30m personal
    await harness.repos.activities.create({
      title: 'Monthly planning',
      categoryId: 'default-personal',
      startedAt: new Date(2026, 11, 1, 10, 0, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 1, 10, 30, 0, 0).getTime(),
      durationMs: 30 * 60_000,
      dateKey: '2026-12-01',
      status: 'completed',
      entryType: 'manual',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <AnalyticsPage />
      </RepositoryProvider>,
    )

    // Default Last 7 Days: 40 + 25 + 20 = 85m (01:25:00), focus = 45m, 1 completed / 1 stopped
    expect(await screen.findByTestId('analytics-total-tracked')).toHaveTextContent('01:25:00')
    expect(screen.getByTestId('analytics-total-focus')).toHaveTextContent('00:45:00')
    expect(screen.getByTestId('analytics-focus-counts')).toHaveTextContent('1 / 1')

    // Switch to Today: 40 + 25 = 65m (01:05:00), 1 / 0
    await user.click(screen.getByRole('button', { name: 'Today' }))
    await waitFor(() => {
      expect(screen.getByTestId('analytics-total-tracked')).toHaveTextContent('01:05:00')
    })
    expect(screen.getByTestId('analytics-focus-counts')).toHaveTextContent('1 / 0')

    // Switch to Last 30 Days: includes Dec 1 30m => 115m (01:55:00)
    await user.click(screen.getByRole('button', { name: 'Last 30 Days' }))
    await waitFor(() => {
      expect(screen.getByTestId('analytics-total-tracked')).toHaveTextContent('01:55:00')
    })
    expect(screen.getByText('Monthly planning')).toBeInTheDocument()

    // Switch to Custom & test invalid range then valid single historical day
    await user.click(screen.getByRole('button', { name: 'Custom' }))
    const startInput = await screen.findByLabelText('From date')
    const endInput = screen.getByLabelText('To date')

    fireEvent.change(startInput, { target: { value: '2026-12-10' } })
    fireEvent.change(endInput, { target: { value: '2026-12-05' } })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Start date cannot be later than end date.',
    )

    fireEvent.change(startInput, { target: { value: '2026-12-01' } })
    fireEvent.change(endInput, { target: { value: '2026-12-01' } })
    await waitFor(() => {
      expect(screen.getByTestId('analytics-total-tracked')).toHaveTextContent('00:30:00')
    })
  })
})
