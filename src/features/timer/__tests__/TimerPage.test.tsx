import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { TimerPage } from '@/features/timer/TimerPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('TimerPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('starts without a name, allows live inline rename, avoids paused banner spam, and opens/minimizes flip clock', async () => {
    const user = userEvent.setup()
    let fakeNow = new Date(2026, 11, 19, 10, 0, 0, 0).getTime()
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)

    harness = await createTestHarness('timer_page_untitled_flip')

    render(
      <MemoryRouter initialEntries={['/timer']}>
        <RepositoryProvider repositories={harness.repos}>
          <TimerPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    // Wait for categories & initial week to load
    await screen.findByText(/No entries logged for this week yet/i)

    // Start timer with EMPTY name
    await user.click(screen.getByRole('button', { name: 'Start Timer' }))
    const activeInput = await screen.findByLabelText('Active timer name')
    expect(activeInput).toHaveValue('')

    // Rename live while running
    await user.type(activeInput, 'Deep API Work')
    fireEvent.blur(activeInput)

    await waitFor(async () => {
      const running = await harness!.repos.activities.getActive()
      expect(running?.title).toBe('Deep API Work')
    })

    // Pause — confirm NO green success banner appears
    fakeNow += 65_000
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await screen.findByRole('button', { name: 'Resume' })
    expect(screen.queryByText(/Activity timer paused/i)).not.toBeInTheDocument()

    // Open fullscreen Flip Clock overlay
    await user.click(screen.getByRole('button', { name: 'Open focus flip clock' }))
    const flipDialog = await screen.findByRole('dialog', { name: /Fullscreen focus flip clock/i })
    expect(within(flipDialog).getByTestId('flip-clock-display')).toBeInTheDocument()
    expect(within(flipDialog).getByLabelText('Active timer name')).toHaveValue('Deep API Work')

    // Resume inside Flip Clock & minimize via Escape
    await user.click(within(flipDialog).getByRole('button', { name: 'Resume' }))
    expect(await within(flipDialog).findByRole('button', { name: 'Pause' })).toBeInTheDocument()
    expect(screen.queryByText(/Activity timer resumed/i)).not.toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Fullscreen focus flip clock/i })).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Open focus flip clock' }))
    const restored = await screen.findByRole('dialog', { name: /Fullscreen focus flip clock/i })
    expect(within(restored).getByLabelText('Active timer name')).toHaveValue('Deep API Work')
    expect(within(restored).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(restored).not.toBeInTheDocument())

    // Stop — should save renamed task into Timesheet cleanly without wiping into loading text
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(await screen.findByText('Deep API Work')).toBeInTheDocument()
    expect(screen.queryByText(/Loading entries\.\.\./i)).not.toBeInTheDocument()
  })

  it('starts directly in fullscreen flip clock from Focus view button when idle', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('timer_page_focus_view')

    render(
      <MemoryRouter initialEntries={['/timer']}>
        <RepositoryProvider repositories={harness.repos}>
          <TimerPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    await screen.findByText(/No entries logged for this week yet/i)

    await user.click(screen.getByRole('button', { name: 'Open focus flip clock' }))
    const flipDialog = await screen.findByRole('dialog', { name: /Fullscreen focus flip clock/i })
    expect(within(flipDialog).getByTestId('flip-clock-display')).toBeInTheDocument()

    // Minimize via button
    await user.click(within(flipDialog).getByRole('button', { name: 'Minimize focus mode' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Fullscreen focus flip clock/i })).not.toBeInTheDocument()
    })
    // Timer remains running in the composer bar
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  })
})
