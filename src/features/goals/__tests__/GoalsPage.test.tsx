import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { GoalsPage } from '@/features/goals/GoalsPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('GoalsPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    harness?.cleanup()
    harness = null
  })

  it('loads existing default goals, validates invalid targets, and persists updates', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('goals_template')

    const { unmount } = render(
      <RepositoryProvider repositories={harness.repos}>
        <GoalsPage />
      </RepositoryProvider>,
    )

    const summary = await screen.findByTestId('template-summary')
    expect(within(summary).getByText('4h')).toBeInTheDocument()
    expect(within(summary).getByText('2h')).toBeInTheDocument()

    const prodInput = screen.getByLabelText('Daily productivity target (minutes)')
    const focusInput = screen.getByLabelText('Daily focus-time target (minutes)')

    // Invalid value (> 1440 minutes)
    await user.clear(prodInput)
    await user.type(prodInput, '2000')
    await user.click(screen.getByRole('button', { name: 'Save Default Goals' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('between 0 and 1440 minutes')

    // Valid update
    await user.clear(prodInput)
    await user.type(prodInput, '300')
    await user.clear(focusInput)
    await user.type(focusInput, '150')
    await user.click(screen.getByRole('button', { name: 'Save Default Goals' }))

    expect(await screen.findByText('Default daily goals saved.')).toBeInTheDocument()
    expect(within(summary).getByText('5h')).toBeInTheDocument()
    expect(within(summary).getByText('2h 30m')).toBeInTheDocument()

    // Remount to verify persistence
    unmount()
    cleanup()
    render(
      <RepositoryProvider repositories={harness.repos}>
        <GoalsPage />
      </RepositoryProvider>,
    )

    const reloadedSummary = await screen.findByTestId('template-summary')
    expect(within(reloadedSummary).getByText('5h')).toBeInTheDocument()
    expect(within(reloadedSummary).getByText('2h 30m')).toBeInTheDocument()
  })

  it('creates and removes date-specific goal overrides', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('goals_override')

    render(
      <RepositoryProvider repositories={harness.repos}>
        <GoalsPage />
      </RepositoryProvider>,
    )

    const dateInput = await screen.findByLabelText('Target date')
    fireEvent.change(dateInput, { target: { value: '2026-12-20' } })

    const overrideProd = await screen.findByLabelText(
      'Productivity target for 2026-12-20 (minutes)',
    )
    const overrideForm = overrideProd.closest('form')
    expect(overrideForm).not.toBeNull()
    await screen.findByText('Using Default')
    await waitFor(() => {
      expect(overrideForm).toHaveAttribute('data-loaded-date', '2026-12-20')
    })
    const overrideFocus = screen.getByLabelText('Focus-time target for 2026-12-20 (minutes)')
    fireEvent.change(overrideProd, { target: { value: '90' } })
    fireEvent.change(overrideFocus, { target: { value: '45' } })
    expect(overrideProd).toHaveValue(90)
    expect(overrideFocus).toHaveValue(45)
    await user.click(screen.getByRole('button', { name: 'Save Date Override' }))

    expect(await screen.findByText('Goal override saved for 2026-12-20.')).toBeInTheDocument()
    expect(screen.getByText('Custom Override')).toBeInTheDocument()

    const overrideSummary = screen.getByTestId('override-summary')
    expect(within(overrideSummary).getByText('1h 30m')).toBeInTheDocument()
    expect(within(overrideSummary).getByText('45m')).toBeInTheDocument()

    // Remove override and confirm revert
    await user.click(screen.getByRole('button', { name: 'Revert to Default' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Remove Override' }))

    expect(
      await screen.findByText('Removed override for 2026-12-20; reverted to default template.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Using Default')).toBeInTheDocument()
  })
})
