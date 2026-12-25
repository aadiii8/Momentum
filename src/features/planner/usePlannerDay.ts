import { useEffect, useState } from 'react'
import { currentDay } from '@/services/planner'
import { trackingNow } from '@/domain/tracking-clock'
import { getLocalDayWindow } from '@/domain/timer'

export function usePlannerDay() {
  const [today, setToday] = useState(currentDay)
  useEffect(() => {
    let timer: number
    function refresh() {
      clearTimeout(timer)
      const day = currentDay()
      setToday(day)
      // Recompute the next local midnight, including DST and zone changes on resume.
      timer = window.setTimeout(
        refresh,
        Math.max(100, getLocalDayWindow(day).endMs - trackingNow() + 100),
      )
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}
