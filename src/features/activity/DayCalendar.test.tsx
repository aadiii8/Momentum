import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { recordedTime } from '@/domain/recorded-time'
import { DayCalendar } from './DayCalendar'

afterEach(cleanup)

it('dismisses the hover breakdown after leaving the icon or the breakdown itself', () => {
  vi.useFakeTimers()
  try {
    const start = new Date(2026, 11, 21).getTime()
    const end = start + 86400000
    const spans = recordedTime(start, end, [{
      source: 'app', name: 'brave', startedAt: start, endedAt: start + 60000, projectId: null,
    }], [], {}, undefined, end)
    render(<DayCalendar start={start} end={end} now={end} spans={spans} timeFormat="24h" edit={vi.fn()}/>)
    const rail = screen.getByRole('button', { name: /Usage/ })
    const advance = () => act(() => { vi.advanceTimersByTime(200) })
    fireEvent.mouseEnter(rail)
    expect(screen.getByRole('region')).toBeInTheDocument()
    fireEvent.mouseLeave(rail)
    advance()
    expect(screen.queryByRole('region')).toBeNull()

    fireEvent.mouseEnter(rail)
    fireEvent.mouseLeave(rail)
    const popup = screen.getByRole('region')
    fireEvent.mouseEnter(popup)
    advance()
    expect(popup).toBeInTheDocument()
    fireEvent.mouseLeave(popup)
    advance()
    expect(screen.queryByRole('region')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('aligns usage with the clock and excludes overlapping website and idle time from the breakdown', () => {
  const start = new Date(2026, 11, 21).getTime()
  const end = start + 86400000
  const app = {source:'app' as const, name:'brave', startedAt:start+3600000, endedAt:start+4200000, projectId:null}
  const spans = recordedTime(start,end,[app,
    {...app,source:'site',name:'example.org',endedAt:start+3900000},
    {...app,name:'code',startedAt:start+4320000,endedAt:start+4440000},
  ],[],{},undefined,end)
  render(<DayCalendar start={start} end={end} now={end} spans={spans} timeFormat="24h" edit={vi.fn()}/>)
  expect(screen.getByTestId('activity-day-total')).toHaveTextContent('12m')
  const rail = screen.getByRole('button',{name:/Usage 01:00/})
  expect(rail.style.top).toBe('72px')
  fireEvent.click(rail)
  const details = within(screen.getByRole('region',{name:'Time breakdown'}))
  expect(details.queryByText('example.org')).toBeNull()
  expect(details.getByText('Brave')).toBeInTheDocument()
  expect(details.getByText('Visual Studio Code')).toBeInTheDocument()
  expect(details.getByText('10m')).toBeInTheDocument()
  fireEvent.click(details.getByRole('button',{name:'Brave'}))
  expect(details.getByText('example.org')).toBeInTheDocument()
  expect(details.getAllByText('5m')).toHaveLength(2)
  expect(details.getByText('Unclassified browser time')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Zoom in'}))
  expect(rail.style.top).toBe('120px')
})

it('shows a clock change without adding its offset to usage', () => {
  const start = new Date(2026, 11, 21).getTime()
  const end = start + 86400000
  render(<DayCalendar start={start} end={end} now={end} spans={[]} timeFormat="12h" edit={vi.fn()}
    clockChanges={[{ start:start+3600000, name:'-86400' }]}/>)
  expect(screen.getByText(/1:00 AM .*Windows clock moved back 24h/)).toBeInTheDocument()
  expect(screen.getByTestId('activity-day-total')).toHaveTextContent('0m')
})
