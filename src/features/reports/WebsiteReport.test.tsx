import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { BrowserImportRepository } from '@/repositories/dexie/browser-imports'
import { createTestHarness } from '@/test/test-helpers'
import { ReportsPage } from './ReportsPage'

it('shows imported visits separately, follows mappings, filters dates and reacts to deletion', async () => {
  const harness = await createTestHarness('reports-websites')
  const imports = new BrowserImportRepository(crypto.randomUUID())
  const start = new Date(2026, 11, 18).getTime()
  const minute = 60000
  vi.spyOn(Date, 'now').mockReturnValue(start + 12 * 3600000)
  try {
    await harness.repos.activities.create({
      title: 'Work', categoryId: 'default-coding', startedAt: start, endedAt: start + 10 * minute,
      durationMs: 10 * minute, status: 'completed', dateKey: '2026-12-18', entryType: 'manual',
    })
    render(<MemoryRouter>
      <RepositoryProvider repositories={{ ...harness.repos, browserImports: imports }}>
        <ReportsPage />
      </RepositoryProvider>
    </MemoryRouter>)
    const original = (await screen.findByTestId('report-logged-time')).textContent
    fireEvent.click(screen.getByRole('tab', { name: 'Websites' }))
    await screen.findByText(/No imported visits/)
    await imports.commit({ version: 1, status: 'batch', receipt: crypto.randomUUID(), rows: [{
      source: 'browser', version: 1, producerId: crypto.randomUUID(), intervalId: crypto.randomUUID(),
      domain: 'example.org', startedAt: start - 3 * 86400000, endedAt: start + 15 * minute,
      durationMs: 3 * 86400000 + 15 * minute,
    }] })
    await screen.findByText('Unclassified')
    expect(screen.getAllByText('72:15:00')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    const table = within(await screen.findByRole('table', { name: 'Websites' }))
    expect(table.getAllByText('00:15:00')).toHaveLength(2)
    expect(table.getAllByText('00:10:00')).toHaveLength(2)
    expect(table.getAllByText('00:05:00')).toHaveLength(2)
    await imports.websites({ action: 'map', domain: 'example.org', projectId: 'default-coding' })
    await screen.findByText(/Coding .*productive/i)
    await imports.websites({ action: 'delete' })
    await screen.findByText(/No imported visits/)
    fireEvent.click(screen.getByRole('tab', { name: 'Summary' }))
    expect(screen.getByTestId('report-logged-time').textContent).toBe(original)
  } finally {
    cleanup()
    vi.restoreAllMocks()
    harness.cleanup()
    imports.close()
  }
})
