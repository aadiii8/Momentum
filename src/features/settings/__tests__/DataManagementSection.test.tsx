import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RepositoryProvider } from '@/app/RepositoryContext'
import { createBackupEnvelope } from '@/domain/backup'
import { DataManagementSection } from '@/features/settings/DataManagementSection'
import { useSettingsStore } from '@/stores/settings-store'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

function makeJsonFile(content: string, name = 'backup.json'): File {
  const file = new File([content], name, { type: 'application/json' })
  // jsdom File may lack text() in older polyfills; ensure deterministic text().
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', { value: async () => content })
  }
  return file
}

describe('DataManagementSection', () => {
  let harness: TestDbHarness | null = null

  afterEach(() => {
    vi.restoreAllMocks()
    harness?.cleanup()
    harness = null
  })

  it('displays local record counts and triggers JSON export download', async () => {
    harness = await createTestHarness('data_mgmt_ui_export')
    const createObjectUrl = vi.fn(() => 'blob:mock-url')
    const revokeObjectUrl = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl }))
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(
      <RepositoryProvider repositories={harness.repos}>
        <DataManagementSection />
      </RepositoryProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('data-count-categories')).toHaveTextContent('6')
    })
    expect(screen.getByTestId('data-count-activities')).toHaveTextContent('0')

    await userEvent.click(screen.getByRole('button', { name: /Save backup/i }))

    expect(await screen.findByText(/Backup saved/i)).toBeInTheDocument()
    expect(createObjectUrl).toHaveBeenCalledTimes(1)
    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mock-url')
  })

  it('rejects malformed backup JSON without touching existing IndexedDB records', async () => {
    harness = await createTestHarness('data_mgmt_ui_invalid')
    await harness.repos.activities.create({
      title: 'Keep me safe',
      categoryId: 'default-coding',
      startedAt: 1797600000000,
      endedAt: 1797601200000,
      durationMs: 1200_000,
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'manual',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <DataManagementSection />
      </RepositoryProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('data-count-activities')).toHaveTextContent('1')
    })

    const input = screen.getByTestId('import-backup-input')
    fireEvent.change(input, { target: { files: [makeJsonFile('{broken', 'bad.json')] } })

    expect(await screen.findByText(/not valid JSON/i)).toBeInTheDocument()
    expect(await harness.repos.activities.listRecent(10)).toHaveLength(1)
  })

  it('previews a valid backup, cancels safely, restores on confirm, and rehydrates settings store', async () => {
    harness = await createTestHarness('data_mgmt_ui_restore')
    const exported = await harness.repos.dataManagement.exportAll()
    const backupData = structuredClone(exported)
    backupData.settings[0]!.timeFormat = '12h'
    backupData.activities.push({
      id: 'restored-act-1',
      title: 'Restored Task',
      notes: null,
      categoryId: 'default-coding',
      startedAt: 1797600000000,
      endedAt: 1797601800000,
      pauseIntervals: [],
      durationMs: 1800_000,
      dateKey: '2026-12-18',
      timezone: 'UTC',
      status: 'completed',
      entryType: 'manual',
      createdAt: 1797600000000,
      updatedAt: 1797601800000,
    })

    const jsonText = JSON.stringify(createBackupEnvelope(backupData))

    render(
      <RepositoryProvider repositories={harness.repos}>
        <DataManagementSection />
      </RepositoryProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('data-count-activities')).toHaveTextContent('0')
    })

    const input = screen.getByTestId('import-backup-input')
    fireEvent.change(input, { target: { files: [makeJsonFile(jsonText, 'restore.json')] } })

    expect(await screen.findByText(/Replace Local Data with Backup/i)).toBeInTheDocument()
    expect(screen.getByText('restore.json')).toBeInTheDocument()

    // Cancel first — nothing should change.
    await userEvent.click(screen.getByRole('button', { name: /Cancel/i }))
    expect(await harness.repos.activities.listRecent(10)).toHaveLength(0)

    // Re-select and confirm replacement.
    fireEvent.change(input, { target: { files: [makeJsonFile(jsonText, 'restore.json')] } })
    expect(await screen.findByText(/Replace Local Data with Backup/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Replace & Restore/i }))

    expect(await screen.findByText(/Backup restored from restore\.json/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByTestId('data-count-activities')).toHaveTextContent('1')
    })
    expect(useSettingsStore.getState().settings?.timeFormat).toBe('12h')
  })

  it('requires typing RESET before erasing all local data', async () => {
    harness = await createTestHarness('data_mgmt_ui_reset')
    await harness.repos.activities.create({
      title: 'Will be cleared',
      categoryId: 'default-coding',
      startedAt: 1797600000000,
      endedAt: 1797601200000,
      durationMs: 1200_000,
      dateKey: '2026-12-18',
      status: 'completed',
      entryType: 'manual',
    })

    render(
      <RepositoryProvider repositories={harness.repos}>
        <DataManagementSection />
      </RepositoryProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('data-count-activities')).toHaveTextContent('1')
    })

    await userEvent.click(screen.getByRole('button', { name: /Reset Data/i }))
    const confirmButton = screen.getByRole('button', { name: /Erase & Reset/i })
    expect(confirmButton).toBeDisabled()

    await userEvent.type(screen.getByLabelText(/Type RESET to confirm/i), 'RESET')
    expect(confirmButton).toBeEnabled()

    await userEvent.click(confirmButton)
    expect(await screen.findByText(/reset to default baseline/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByTestId('data-count-activities')).toHaveTextContent('0')
    })
  })
})
