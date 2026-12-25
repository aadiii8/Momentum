import { renderHook, act } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { setTrackingTime } from '@/domain/tracking-clock'
import { usePlannerDay } from './usePlannerDay'

it('ignores game clock changes and refreshes on midnight and resume without intervals', () => {
  vi.useFakeTimers()
  try {
    const base = new Date(2026, 2, 7, 23, 59, 59).getTime()
    setTrackingTime(base)
    const hook = renderHook(() => usePlannerDay())
    expect(hook.result.current).toBe('2026-03-07')
    act(() => {
      vi.setSystemTime(base + 86400000 * 10)
      window.dispatchEvent(new Event('focus'))
    })
    expect(hook.result.current).toBe('2026-03-07')
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(hook.result.current).toBe('2026-03-08')
    act(() => {
      setTrackingTime(new Date(2026, 2, 11, 11).getTime())
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(hook.result.current).toBe('2026-03-11')
    hook.unmount()
  } finally {
    vi.useRealTimers()
  }
})
