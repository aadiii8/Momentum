import { expect, it, vi } from 'vitest'
import { setTrackingTime, trackingNow } from './tracking-clock'

it('keeps manual timers on desktop time across a temporary game date change', () => {
  const ticks = vi.spyOn(performance, 'now').mockReturnValue(500)
  const wall = vi.spyOn(Date, 'now').mockReturnValue(90000)
  try {
    setTrackingTime(90000)
    wall.mockReturnValue(90000 + 86400000)
    ticks.mockReturnValue(2500)
    expect(trackingNow()).toBe(92000)
    wall.mockReturnValue(93000)
    ticks.mockReturnValue(3500)
    expect(trackingNow()).toBe(93000)
  } finally {
    vi.restoreAllMocks()
  }
})
