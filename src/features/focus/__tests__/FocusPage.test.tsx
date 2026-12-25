import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { FocusPage } from '@/features/focus/FocusPage'
import { useTimerStore } from '@/stores/timer-store'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('FocusPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('uses Settings default focus duration, validates invalid durations, and completes at zero', async () => {
    const user = userEvent.setup()
    let fakeNow = new Date(2026, 11, 18, 9, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('focus_page_complete')
    await harness.repos.settings.update({ defaultFocusDurationMs: 45 * 60_000 })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <FocusPage />
      </RepositoryProvider>,
    )

    const durationInput = await screen.findByLabelText('Duration (minutes)')
    await waitFor(() => expect(durationInput).toBeEnabled())
    expect(durationInput).toHaveValue(45)
    expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('45:00')

    // Invalid duration validation
    await user.clear(durationInput)
    await user.type(durationInput, '0')
    await user.click(screen.getByRole('button', { name: 'Start Focus' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('between 1 and 240 minutes')

    // Choose 15m preset and start session
    await user.click(screen.getByRole('button', { name: '15m' }))
    expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('15:00')
    await user.type(screen.getByLabelText('Session title (optional)'), 'API Refactor')
    await user.click(screen.getByRole('button', { name: 'Start Focus' }))

    await waitFor(() => {
      expect(screen.getByTestId('focus-status-label')).toHaveTextContent('Running')
    })
    expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('15:00')

    // Pause at +5m (remaining 10:00), sleep 10m while paused -> still 10:00
    fakeNow += 5 * 60_000
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => {
      expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('10:00')
    })

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => {
      expect(screen.getByTestId('focus-status-label')).toHaveTextContent('Paused')
    })

    fakeNow += 10 * 60_000
    fireEvent(window, new Event('focus'))
    expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('10:00')

    // Resume and jump +10m (suspension/sleep) -> reaches 00:00 and auto-completes once
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await waitFor(() => {
      expect(screen.getByTestId('focus-status-label')).toHaveTextContent('Running')
    })

    fakeNow += 10 * 60_000
    fireEvent(document, new Event('visibilitychange'))

    expect(
      await screen.findByText('Completed focus session "API Refactor".'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('focus-status-label')).toHaveTextContent('Completed')
    expect(await screen.findByText('API Refactor')).toBeInTheDocument()
    expect(screen.getByText('00:15:00')).toBeInTheDocument()
  })

  it('stops early with actual duration and recovers active session after remount', async () => {
    const user = userEvent.setup()
    let fakeNow = new Date(2026, 11, 18, 14, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('focus_page_stop_reload')

    const { unmount } = render(
      <RepositoryProvider repositories={harness.repos}>
        <FocusPage />
      </RepositoryProvider>,
    )

    await user.type(await screen.findByLabelText('Session title (optional)'), 'Reload Block')
    await user.click(screen.getByRole('button', { name: 'Start Focus' }))
    await waitFor(() => {
      expect(screen.getByTestId('focus-status-label')).toHaveTextContent('Running')
    })

    // Simulate reload 4m later
    unmount()
    cleanup()
    useTimerStore.getState().reset()
    fakeNow += 4 * 60_000

    render(
      <RepositoryProvider repositories={harness.repos}>
        <FocusPage />
      </RepositoryProvider>,
    )

    expect(await screen.findByText('Reload Block')).toBeInTheDocument()
    expect(screen.getByTestId('focus-countdown-display')).toHaveTextContent('21:00')

    // Stop early -> persists Stopped (aborted) session with 00:04:00 active duration
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Stopped "Reload Block".')).toBeInTheDocument()
    expect(screen.getByText('Stopped')).toBeInTheDocument()
    expect(screen.getByText('00:04:00')).toBeInTheDocument()
  })

  it('blocks starting a focus session when an Activity Timer is active', async () => {
    harness = await createTestHarness('focus_page_conflict')
    await harness.repos.activities.create({
      title: 'Live Coding Task',
      categoryId: 'default-coding',
      startedAt: Date.now(),
      dateKey: '2026-12-18',
      status: 'running',
      entryType: 'timer',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <FocusPage />
      </RepositoryProvider>,
    )

    expect(
      await screen.findByText(/Activity timer "Live Coding Task" is currently running/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start Focus' })).toBeDisabled()
  })
})
