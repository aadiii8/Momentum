import { trackingNow } from '@/domain/tracking-clock'
import { useEffect } from 'react'
import { useTimerStore } from '@/stores/timer-store'

/**
 * Drives UI display clock updates while a timer is running and resyncs immediately
 * on tab visibility changes or window focus after browser suspension / laptop sleep.
 */
export function useLiveTimerClock(
  status: 'idle' | 'running' | 'paused' | 'completed' | 'aborted',
): void {
  const syncClock = useTimerStore((state) => state.syncClock)

  useEffect(() => {
    if (status !== 'running') {
      return
    }

    syncClock(trackingNow())

    const intervalId = window.setInterval(() => {
      syncClock(trackingNow())
    }, 1000)

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncClock(trackingNow())
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityOrFocus)
    window.addEventListener('pageshow', handleVisibilityOrFocus)
    window.addEventListener('focus', handleVisibilityOrFocus)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
      window.removeEventListener('pageshow', handleVisibilityOrFocus)
      window.removeEventListener('focus', handleVisibilityOrFocus)
    }
  }, [status, syncClock])
}
