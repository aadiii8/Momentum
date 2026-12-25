import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { CategoriesPage } from '@/features/categories/CategoriesPage'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

describe('CategoriesPage', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    harness?.cleanup()
    harness = null
  })

  it('displays default categories as protected and renders custom empty state', async () => {
    harness = await createTestHarness('categories_display')
    render(
      <RepositoryProvider repositories={harness.repos}>
        <CategoriesPage />
      </RepositoryProvider>,
    )

    expect(await screen.findByText('No custom categories yet')).toBeInTheDocument()
    expect(screen.getByText('Work')).toBeInTheDocument()
    expect(screen.getByText('Coding')).toBeInTheDocument()
    expect(screen.getAllByText('Protected')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: 'Edit Work' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Work' })).not.toBeInTheDocument()
  })

  it('creates, edits, validates duplicates, archives, and restores custom categories', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('categories_crud')
    render(
      <RepositoryProvider repositories={harness.repos}>
        <CategoriesPage />
      </RepositoryProvider>,
    )

    await screen.findByText('No custom categories yet')

    // Create custom category
    await user.click(screen.getByRole('button', { name: 'New Category' }))
    await user.type(screen.getByLabelText('Category name'), 'Design Systems')
    await user.click(screen.getByRole('button', { name: 'Create Category' }))

    expect(await screen.findByText('Design Systems')).toBeInTheDocument()
    expect(screen.queryByText('No custom categories yet')).not.toBeInTheDocument()

    // Duplicate name validation (case-insensitive against default "work")
    await user.click(screen.getByRole('button', { name: 'New Category' }))
    await user.type(screen.getByLabelText('Category name'), '  WORK ')
    await user.click(screen.getByRole('button', { name: 'Create Category' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('already exists')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // Edit custom category
    await user.click(screen.getByRole('button', { name: 'Edit Design Systems' }))
    const editInput = screen.getByLabelText('Category name')
    await user.clear(editInput)
    await user.type(editInput, 'Product Design')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByText('Product Design')).toBeInTheDocument()

    // Archive and restore
    await user.click(screen.getByRole('button', { name: 'Archive Product Design' }))
    const archiveDialog = await screen.findByRole('dialog')
    await user.click(within(archiveDialog).getByRole('button', { name: 'Archive' }))

    expect(await screen.findByText('Archived Categories')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restore Product Design' }))

    await waitFor(() => {
      expect(screen.queryByText('Archived Categories')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Product Design')).toBeInTheDocument()
  })

  it('safely reassigns linked activities before deleting a custom category', async () => {
    const user = userEvent.setup()
    harness = await createTestHarness('categories_reassign')

    const custom = await harness.repos.categories.create({
      name: 'Client Consulting',
      color: '#3b82f6',
      classification: 'productive',
    })
    const activity = await harness.repos.activities.create({
      title: 'Architecture call',
      categoryId: custom.id,
      startedAt: 1_700_000_000_000,
      endedAt: 1_700_000_900_000,
      durationMs: 900_000,
      dateKey: '2026-12-18',
      entryType: 'manual',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <CategoriesPage />
      </RepositoryProvider>,
    )

    expect(await screen.findByText('Client Consulting')).toBeInTheDocument()
    expect(screen.getByText('Used by 1 saved record')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete Client Consulting' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('linked to 1 activity')

    await user.click(within(dialog).getByRole('button', { name: 'Reassign & Delete' }))

    await waitFor(() => {
      expect(screen.queryByText('Client Consulting')).not.toBeInTheDocument()
    })
    const updatedActivity = await harness.repos.activities.getById(activity.id)
    expect(updatedActivity?.categoryId).not.toBe(custom.id)
  })
})
