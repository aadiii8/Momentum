import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '@/app/App'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('Momentum App Shell', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    harness?.cleanup()
    harness = null
  })

  it('renders the 4-section navigation shell and redirects root to Timer', async () => {
    harness = await createTestHarness('app_shell_timer')
    window.history.pushState({}, '', '/')
    render(<App repositories={harness.repos} />)

    expect(
      await screen.findByLabelText('What are you working on?', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getAllByText('momentum').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Timer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My activity' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reports' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Projects' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Focus' })).not.toBeInTheDocument()
  })

  it('navigates across Timer, My activity, Reports, Projects, and Settings', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('app_shell_nav')
    window.history.pushState({}, '', '/timer')
    render(<App repositories={harness.repos} />)

    expect(
      await screen.findByLabelText('What are you working on?', {}, { timeout: 5000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'My activity' }))
    expect(
      await screen.findByRole('heading', { name: 'My activity' }, { timeout: 5000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Reports' }))
    expect(
      await screen.findByRole('heading', { name: 'Reports' }, { timeout: 5000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Projects' }))
    expect(
      await screen.findByRole('heading', { name: 'Projects' }, { timeout: 5000 }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Settings' }))
    expect(
      await screen.findByRole('heading', { name: 'Settings' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })
})
