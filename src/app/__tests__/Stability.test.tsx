import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '@/app/App'
import { buildTimesheetData, buildWeekColumns } from '@/domain/timesheet'
import { createTestHarness, type TestDbHarness } from '@/test/test-helpers'

const hour = 3600000
const start = new Date(2026, 11, 14, 12).getTime()
let now: number
let db: TestDbHarness

beforeEach(async () => {
  now = start
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  db = await createTestHarness('stability')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  db.cleanup()
})

function open(path: string) {
  window.history.replaceState({}, '', path)
  return render(<App repositories={db.repos} />)
}

function seedFocus() {
  return db.repos.focusSessions.create({
    label: 'Deadline', categoryId: 'default-work', mode: 'countdown',
    startedAt: start, targetDurationMs: hour, status: 'running', dateKey: '2026-12-14',
    pauseIntervals: [{ pausedAt: start + 1000, resumedAt: start + 61000 }],
    activeDurationMs: 0,
  })
}

it.each(['My activity', 'Reports', 'Projects', 'Settings'])(
  'completes once after suspension while viewing %s', async (section) => {
    const user = userEvent.setup()
    const session = await seedFocus()
    now += 120000
    const update = vi.spyOn(db.repos.focusSessions, 'update')
    open('/timer')
    await screen.findByLabelText('Active timer name', {}, { timeout: 5000 })
    await user.click(screen.getByRole('link', { name: section }))
    await screen.findByRole('heading', { name: section }, { timeout: 5000 })
    now += 2 * hour
    fireEvent(window, new Event('pageshow'))
    fireEvent(window, new Event('focus'))
    await waitFor(async () => {
      expect(await db.repos.focusSessions.getById(session.id)).toMatchObject({
        status: 'completed', endedAt: start + hour + 60000, activeDurationMs: hour,
      })
    })
    if (section === 'Reports') {
      await waitFor(() => expect(screen.getByTestId('report-focus-time')).toHaveTextContent('1h'))
    }
    expect(update).toHaveBeenCalledTimes(1)
  },
)

it('recovers an overdue countdown on a direct Settings reload', async () => {
  const session = await seedFocus()
  now += 4 * hour
  open('/settings')
  await screen.findByRole('heading', { name: 'Settings' })
  await waitFor(async () => {
    expect((await db.repos.focusSessions.getById(session.id))?.endedAt).toBe(start + hour + 60000)
  })
})

async function seedActivity(hours: number) {
  now = start + hours * hour
  return db.repos.activities.create({
    title: 'Long task', categoryId: 'default-work', startedAt: start, endedAt: now,
    dateKey: '2026-12-14', durationMs: (hours - 2) * hour, entryType: 'manual',
    status: 'completed', pauseIntervals: [{ pausedAt: now - 13 * hour, resumedAt: now - 11 * hour }],
  })
}

it.each([24, 48, 72])('splits %i hours at midnight and excludes a cross-midnight pause', async (hours) => {
  await seedActivity(hours)
  const last = '2026-12-' + (14 + hours / 24)
  const rows = await db.repos.activities.listByDateRange(last, last)
  expect(rows).toHaveLength(1)
  const sheet = buildTimesheetData(rows, [], buildWeekColumns('2026-12-14', last), now)
  expect(sheet.weekTotalMs).toBe((hours - 2) * hour)
  expect(sheet.totalsByDay[last]).toBe(11 * hour)
  expect(await db.repos.activities.listByDateRange('2026-12-18', '2026-12-18')).toEqual([])
})

it('shows the final slice on the daily timeline', async () => {
  await seedActivity(72)
  open('/activity')
  await screen.findByText('Long task')
  expect(screen.getByTestId('activity-day-total')).toHaveTextContent('11h')
})

it('recalculates Reports from the entire range to today only', async () => {
  const user = userEvent.setup()
  await seedActivity(72)
  open('/reports')
  expect(await screen.findByTestId('report-logged-time')).toHaveTextContent('70h')
  await user.click(screen.getByRole('button', { name: 'Today' }))
  await screen.findByText('Daily Focus Goal')
  await waitFor(() => expect(screen.getByTestId('report-logged-time')).toHaveTextContent('11h'))
  await user.click(screen.getByText('Detailed'))
  expect(await screen.findByText('11:00:00')).toBeInTheDocument()
})

it('creates and edits a project without changing its category ID', async () => {
  const user = userEvent.setup()
  open('/projects')
  await user.click(await screen.findByRole('button', { name: 'New Project' }))
  await user.type(screen.getByLabelText('Category name'), 'Studio')
  await user.click(screen.getByRole('button', { name: 'Create Category' }))
  const edit = await screen.findByRole('button', { name: 'Edit Studio' })
  const original = (await db.repos.categories.getAll()).find((c) => c.name === 'Studio')
  await user.click(edit)
  await user.type(screen.getByLabelText('Category name'), ' Two')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))
  await screen.findByRole('button', { name: 'Edit Studio Two' })
  expect(await db.repos.categories.getAll()).toContainEqual(expect.objectContaining({
    id: original!.id, name: 'Studio Two',
  }))
})
