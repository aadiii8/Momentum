import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect, useRef } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { calculateRemainingDurationMs } from '@/domain/timer'
import { useLiveTimerClock } from '@/features/tracker/useLiveTimerClock'
import { useTimerStore } from '@/stores/timer-store'

/** Keep the single display clock and deadline check mounted across route changes. */
export function TimerController() {
  const repos = useRepositories()
  const session = useTimerStore((s) => s.activeFocusSession)
  const activityStatus = useTimerStore((s) => s.activeActivity?.status)
  const now = useTimerStore((s) => s.nowMs)
  const busy = useTimerStore((s) => s.isTransitioning)
  const complete = useTimerStore((s) => s.completeFocusSession)
  const closed = useRef(false)
  useEffect(() => {
    if (!isTauri()) return
    const release = () => {
      closed.current = true
      const state = useTimerStore.getState()
      if (!state.isTransitioning && state.activeFocusSession?.status !== 'running') {
        void invoke('release_window').catch(() => {})
      }
    }
    const reopen = () => { closed.current = false }
    window.addEventListener('momentum-tray', release)
    window.addEventListener('focus', reopen)
    if (closed.current) release()
    return () => {
      window.removeEventListener('momentum-tray', release)
      window.removeEventListener('focus', reopen)
    }
  }, [busy, session?.status])

  const attempt = useRef<string | null>(null)
  useLiveTimerClock(session?.status ?? activityStatus ?? 'idle')

  useEffect(() => {
    if (busy || session?.status !== 'running' || calculateRemainingDurationMs(session, now) > 0) return
    // Retry storage failures only on a subsequent clock tick.
    const key = `${session.id}:${now}`
    if (attempt.current === key) return
    attempt.current = key
    void complete(repos).catch(() => {
      // The store exposes persistence errors to the UI.
    })
  }, [busy, session, now, complete, repos])

  return null
}
