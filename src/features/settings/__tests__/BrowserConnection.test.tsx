// @vitest-environment-options {"url":"http://localhost:4173/settings"}
/// <reference types="chrome" />
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { createTestHarness } from '@/test/test-helpers'
import { BrowserImportRepository } from '@/repositories/dexie/browser-imports'
import { BrowserConnection } from '../BrowserConnection'
import { BrowserRepository } from '../../../../extensions/browser/src/repository'
import { bridge } from '../../../../extensions/browser/src/bridge'
import { Delivery } from '../../../../extensions/browser/src/delivery'

it('pairs Settings with a simulated extension, imports only completed records and leaves v1 unchanged', async () => {
  const harness = await createTestHarness('manual-workspace')
  const imports = new BrowserImportRepository('automatic-workspace')
  const source = new BrowserRepository('extension-profile')
  const api = bridge(new Delivery(source))
  const session: Record<string, unknown> = {}
  const sender = {
    frameId: 0, documentId: 'doc', origin: location.origin, url: location.href,
    tab: { id: 12, url: location.href, incognito: false, active: true } as chrome.tabs.Tab,
  }
  vi.stubGlobal('chrome', {
    storage: { session: {
      set: async (patch: object) => Object.assign(session, structuredClone(patch)),
      get: async () => structuredClone(session),
      remove: async (key: string) => { delete session[key] },
    } },
    tabs: { query: async () => [sender.tab] },
    runtime: {
      sendMessage(_id: string, request: unknown, reply: (value: unknown) => void) {
        void api.external(request, sender).then(reply)
      },
    },
  })
  try {
    const before = await harness.repos.dataManagement.exportAll()
    const t = Date.now() - 10000
    await source.apply('profile', t, 'github.com', true)
    await source.apply('profile', t + 5000, 'youtube.com')
    render(
      <RepositoryProvider repositories={{ ...harness.repos, browserImports: imports }}>
        <BrowserConnection />
      </RepositoryProvider>,
    )
    fireEvent.change(await screen.findByLabelText('Extension ID'), { target: { value: 'b'.repeat(32) } })
    fireEvent.click(screen.getByRole('button', { name: 'Pair extension' }))
    await screen.findByText(/approve within 90 seconds/)
    expect(await imports.intervals.count()).toBe(0)
    expect(await api.internal('approve')).toBe('connected')
    fireEvent.focus(window)
    await screen.findByText(/1 imported this session/, {}, { timeout: 4000 })
    expect(await imports.intervals.toArray()).toMatchObject([{ domain: 'github.com', durationMs: 5000 }])
    expect(await new Delivery(source).pull()).toBeNull()
    expect(await harness.repos.dataManagement.exportAll()).toEqual(before)
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    await waitFor(() => expect(session.pair).toBeUndefined())
    fireEvent.click(screen.getByText('Website rules and privacy'))
    const project = (await harness.repos.categories.getAll())[0]!
    const select = await screen.findByLabelText('Project for github.com')
    fireEvent.change(select, { target: { value: project.id } })
    await waitFor(() => expect(select).toHaveValue(project.id))
    fireEvent.click(screen.getByLabelText('Delete github.com'))
    expect(await imports.intervals.count()).toBe(1)
    fireEvent.click(await screen.findByText('Delete imports'))
    await screen.findByText('No imported websites.')
    expect(await source.intervals.count()).toBe(1)
    expect(await harness.repos.dataManagement.exportAll()).toEqual(before)
  } finally {
    fireEvent(window, new Event('pagehide'))
    cleanup()
    source.close()
    imports.close()
    harness.cleanup()
    vi.unstubAllGlobals()
  }
})
