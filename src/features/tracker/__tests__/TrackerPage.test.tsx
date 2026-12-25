import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { TrackerPage } from '@/features/tracker/TrackerPage'
import { useTimerStore } from '@/stores/timer-store'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('TrackerPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.useRealTimers()
    harness?.cleanup()
    harness = null
  })

  it('starts, pauses, resumes, handles tab switch / suspension wall-clock jumps, and stops an activity', async () => {
    const user = userEvent.setup()
    let fakeNow = new Date(2026, 11, 18, 9, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('tracker_live_flow')

    render(
      <RepositoryProvider repositories={harness.repos}>
        <TrackerPage />
      </RepositoryProvider>,
    )

    // Validation on empty title
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Activity title is required.')

    // Start live timer
    await user.type(screen.getByLabelText('Activity name'), 'Implement timer store')
    await user.type(screen.getByLabelText('Activity description'), 'Phase 1 M1.4')
    await user.click(screen.getByRole('button', { name: 'Start' }))

    expect(await screen.findByText('Running')).toBeInTheDocument()
    expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:00:00')

    // Simulate browser suspension / tab switch (+65 seconds without interval ticks)
    fakeNow += 65_000
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => {
      expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:01:05')
    })

    // Pause, advance 5 minutes while paused (sleep), verify elapsed stays 00:01:05
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(await screen.findByText('Paused')).toBeInTheDocument()
    fakeNow += 5 * 60_000
    fireEvent(window, new Event('focus'))
    expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:01:05')

    // Resume, advance 25 seconds, stop
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(await screen.findByText('Running')).toBeInTheDocument()
    fakeNow += 25_000
    fireEvent(window, new Event('focus'))
    await waitFor(() => {
      expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:01:30')
    })

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Saved "Implement timer store".')).toBeInTheDocument()
    expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:00:00')

    // Verify completed entry appears in Today's Tracked Activities & History with 00:01:30
    expect(screen.getAllByText('Implement timer store').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('00:01:30').length).toBeGreaterThanOrEqual(1)
  })

  it('recovers active timer after full component remount (page refresh)', async () => {
    const user = userEvent.setup()
    let fakeNow = new Date(2026, 11, 18, 11, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('tracker_refresh')

    const { unmount } = render(
      <RepositoryProvider repositories={harness.repos}>
        <TrackerPage />
      </RepositoryProvider>,
    )

    await user.type(await screen.findByLabelText('Activity name'), 'Survive reload')
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByText('Running')).toBeInTheDocument()

    // Unmount and reset Zustand store to simulate full page refresh 4m later
    unmount()
    cleanup()
    useTimerStore.getState().reset()
    fakeNow += 4 * 60_000

    render(
      <RepositoryProvider repositories={harness.repos}>
        <TrackerPage />
      </RepositoryProvider>,
    )

    expect(await screen.findByText('Survive reload')).toBeInTheDocument()
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByTestId('active-timer-display')).toHaveTextContent('00:04:00')
  })

  it('blocks starting an activity timer when a Focus Session is active', async () => {
    harness = await createTestHarness('tracker_focus_conflict')
    await harness.repos.focusSessions.create({
      label: 'Deep Work Block',
      categoryId: 'default-coding',
      mode: 'countdown',
      targetDurationMs: 1_500_000,
      startedAt: Date.now(),
      dateKey: '2026-12-18',
      status: 'running',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <TrackerPage />
      </RepositoryProvider>,
    )

    expect(
      await screen.findByText(/Focus session "Deep Work Block" is currently running/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
  })

  it('creates, edits, validates, and deletes manual activity records', async () => {
    const user = userEvent.setup()
    const fakeNow = new Date(2026, 11, 18, 15, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('tracker_manual_crud')

    render(
      <RepositoryProvider repositories={harness.repos}>
        <TrackerPage />
      </RepositoryProvider>,
    )

    expect(
      await screen.findByText(/No completed activities recorded today yet/i),
    ).toBeInTheDocument()

    // Open Log Manual Activity dialog
    await user.click(screen.getByRole('button', { name: 'Log Manual Activity' }))
    const createDialog = await screen.findByRole('dialog')

    // The AM/PM controls retain canonical local hours for validation.
    for (const label of ['Start', 'End']) {
      await user.selectOptions(within(createDialog).getByLabelText(label + ' minutes'), '0')
      await user.selectOptions(within(createDialog).getByLabelText(label + ' AM/PM'), 'PM')
    }
    fireEvent.change(within(createDialog).getByLabelText('Start time'), {
      target: { value: '2' },
    })
    fireEvent.change(within(createDialog).getByLabelText('End time'), {
      target: { value: '1' },
    })
    await user.type(within(createDialog).getByLabelText('Activity title'), 'Design sync')
    await user.click(within(createDialog).getByRole('button', { name: 'Save Activity' }))

    expect(await within(createDialog).findByRole('alert')).toHaveTextContent(
      'End date and time must be after start date and time.',
    )

    // Fix end time to 15:00 (1 hour span) and save
    fireEvent.change(within(createDialog).getByLabelText('End time'), {
      target: { value: '3' },
    })
    await user.click(within(createDialog).getByRole('button', { name: 'Save Activity' }))

    expect(await screen.findByText('Logged "Design sync".')).toBeInTheDocument()
    expect(screen.getAllByText('01:00:00').length).toBeGreaterThanOrEqual(1)

    // Edit activity title
    const editButtons = screen.getAllByRole('button', { name: 'Edit Design sync' })
    await user.click(editButtons[0]!)
    const editDialog = await screen.findByRole('dialog')
    const editTitle = within(editDialog).getByLabelText('Activity title')
    await user.clear(editTitle)
    await user.type(editTitle, 'Client architecture sync')
    await user.click(within(editDialog).getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByText('Updated "Client architecture sync".')).toBeInTheDocument()

    // Delete activity with confirmation
    const deleteButtons = screen.getAllByRole('button', {
      name: 'Delete Client architecture sync',
    })
    await user.click(deleteButtons[0]!)
    const confirmDialog = await screen.findByRole('dialog')
    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete Activity' }))

    expect(await screen.findByText('Activity deleted.')).toBeInTheDocument()
    expect(screen.queryByText('Client architecture sync')).not.toBeInTheDocument()
  })
})
