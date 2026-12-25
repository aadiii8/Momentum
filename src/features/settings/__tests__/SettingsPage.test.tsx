import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('SettingsPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    harness?.cleanup()
    harness = null
  })

  it('enforces minimalist dark theme and persists time format, week start, and timer defaults', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('settings_persist')

    const { unmount } = render(
      <MemoryRouter>
        <RepositoryProvider repositories={harness.repos}>
          <SettingsPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: '12-hour (2:30 PM)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(screen.queryByRole('button', { name: /Light Mode/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '24-hour (14:30)' }))
    expect(await screen.findByText('Time format set to 24h.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '12-hour (2:30 PM)' }))
    expect(await screen.findByText('Time format set to 12h.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sunday' }))
    expect(await screen.findByText('Week start day set to Sunday.')).toBeInTheDocument()

    // Update timer duration defaults
    const focusDurationInput = screen.getByLabelText('Default focus duration (minutes)')
    const thresholdInput = screen.getByLabelText('Minimum session threshold (seconds)')
    await user.clear(focusDurationInput)
    await user.type(focusDurationInput, '50')
    await user.clear(thresholdInput)
    await user.type(thresholdInput, '15')
    await user.click(screen.getByRole('button', { name: 'Save Timer Defaults' }))

    expect(await screen.findByText('Timer defaults updated.')).toBeInTheDocument()

    // Unmount and remount to confirm IndexedDB persistence
    unmount()
    cleanup()
    render(
      <MemoryRouter>
        <RepositoryProvider repositories={harness.repos}>
          <SettingsPage />
        </RepositoryProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: '12-hour (2:30 PM)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Sunday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('Default focus duration (minutes)')).toHaveValue(50)
    expect(screen.getByLabelText('Minimum session threshold (seconds)')).toHaveValue(15)
  })
})
