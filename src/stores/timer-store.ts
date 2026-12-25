import { trackingNow } from '@/domain/tracking-clock'
import { create } from 'zustand'
import { MomentumDataError } from '@/domain/errors'
import type { Activity, FocusSession } from '@/domain/models'
import type { MomentumRepositories } from '@/repositories/contracts'
import {
  ActivityTimerService,
  type StartActivityTimerInput,
} from '@/services/activity-timer-service'
import {
  FocusSessionService,
  type StartFocusSessionInput,
} from '@/services/focus-session-service'

interface TimerStoreState {
  activeActivity: Activity | null
  activeFocusSession: FocusSession | null
  lastCompletedFocusSession: FocusSession | null
  nowMs: number
  isHydrated: boolean
  isTransitioning: boolean
  error: string | null
  hydrate: (repos: MomentumRepositories, nowFn?: () => number) => Promise<void>
  startActivity: (
    repos: MomentumRepositories,
    input: StartActivityTimerInput,
    nowFn?: () => number,
  ) => Promise<Activity>
  pauseActivity: (repos: MomentumRepositories, nowFn?: () => number) => Promise<Activity>
  resumeActivity: (repos: MomentumRepositories, nowFn?: () => number) => Promise<Activity>
  stopActivity: (repos: MomentumRepositories, nowFn?: () => number) => Promise<Activity>
  startFocusSession: (
    repos: MomentumRepositories,
    input: StartFocusSessionInput,
    nowFn?: () => number,
  ) => Promise<FocusSession>
  pauseFocusSession: (repos: MomentumRepositories, nowFn?: () => number) => Promise<FocusSession>
  resumeFocusSession: (repos: MomentumRepositories, nowFn?: () => number) => Promise<FocusSession>
  stopFocusSession: (repos: MomentumRepositories, nowFn?: () => number) => Promise<FocusSession>
  completeFocusSession: (
    repos: MomentumRepositories,
    nowFn?: () => number,
  ) => Promise<FocusSession | null>
  renameActiveTimer: (repos: MomentumRepositories, nextTitle: string) => Promise<void>
  clearLastCompletedFocus: () => void
  syncClock: (nowMs: number) => void
  clearError: () => void
  reset: () => void
}

const INITIAL_STATE = {
  activeActivity: null,
  activeFocusSession: null,
  lastCompletedFocusSession: null,
  nowMs: 0,
  isHydrated: false,
  isTransitioning: false,
  error: null,
}

function createActivityService(
  repos: MomentumRepositories,
  nowFn?: () => number,
): ActivityTimerService {
  return new ActivityTimerService({
    activities: repos.activities,
    focusSessions: repos.focusSessions,
    now: nowFn,
  })
}

function createFocusService(
  repos: MomentumRepositories,
  nowFn?: () => number,
): FocusSessionService {
  return new FocusSessionService({
    activities: repos.activities,
    focusSessions: repos.focusSessions,
    categories: repos.categories,
    now: nowFn,
  })
}

export const useTimerStore = create<TimerStoreState>((set, get) => ({
  ...INITIAL_STATE,

  hydrate: async (repos, nowFn) => {
    const now = nowFn ?? (() => trackingNow())
    try {
      const recovered = await createActivityService(repos, now).recoverActiveState()
      set({
        activeActivity: recovered.activeActivity,
        activeFocusSession: recovered.activeFocusSession,
        nowMs: now(),
        isHydrated: true,
        error: null,
      })
    } catch (err) {
      set({
        isHydrated: true,
        nowMs: now(),
        error: err instanceof Error ? err.message : 'Failed to recover timer state.',
      })
    }
  },

  startActivity: async (repos, input, nowFn) => {
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const started = await createActivityService(repos, now).start(input)
      set({
        activeActivity: started,
        activeFocusSession: null,
        nowMs: now(),
        isTransitioning: false,
      })
      return started
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start activity timer.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  pauseActivity: async (repos, nowFn) => {
    const current = get().activeActivity
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No active activity to pause.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const updated = await createActivityService(repos, now).pause(current.id)
      set({ activeActivity: updated, nowMs: now(), isTransitioning: false })
      return updated
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pause activity timer.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  resumeActivity: async (repos, nowFn) => {
    const current = get().activeActivity
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No paused activity to resume.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const updated = await createActivityService(repos, now).resume(current.id)
      set({ activeActivity: updated, nowMs: now(), isTransitioning: false })
      return updated
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resume activity timer.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  stopActivity: async (repos, nowFn) => {
    const current = get().activeActivity
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No active activity to stop.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const completed = await createActivityService(repos, now).stop(current.id)
      set({ activeActivity: null, nowMs: now(), isTransitioning: false })
      return completed
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop activity timer.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  startFocusSession: async (repos, input, nowFn) => {
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null, lastCompletedFocusSession: null })
    try {
      const started = await createFocusService(repos, now).start(input)
      set({
        activeFocusSession: started,
        activeActivity: null,
        nowMs: now(),
        isTransitioning: false,
      })
      return started
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start focus session.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  pauseFocusSession: async (repos, nowFn) => {
    const current = get().activeFocusSession
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No active focus session to pause.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const updated = await createFocusService(repos, now).pause(current.id)
      set({ activeFocusSession: updated, nowMs: now(), isTransitioning: false })
      return updated
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pause focus session.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  resumeFocusSession: async (repos, nowFn) => {
    const current = get().activeFocusSession
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No paused focus session to resume.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const updated = await createFocusService(repos, now).resume(current.id)
      set({ activeFocusSession: updated, nowMs: now(), isTransitioning: false })
      return updated
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resume focus session.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  stopFocusSession: async (repos, nowFn) => {
    const current = get().activeFocusSession
    if (!current) {
      const err = new MomentumDataError('VALIDATION_ERROR', 'No active focus session to stop.')
      set({ error: err.message })
      throw err
    }
    if (get().isTransitioning) {
      throw new MomentumDataError('ACTIVE_TIMER_CONFLICT', 'Timer operation already in progress.')
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const stopped = await createFocusService(repos, now).stop(current.id)
      set({ activeFocusSession: null, nowMs: now(), isTransitioning: false })
      return stopped
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stop focus session.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  completeFocusSession: async (repos, nowFn) => {
    const current = get().activeFocusSession
    if (!current || current.status !== 'running' || get().isTransitioning) {
      return null
    }
    const now = nowFn ?? (() => trackingNow())
    set({ isTransitioning: true, error: null })
    try {
      const completed = await createFocusService(repos, now).complete(current.id)
      set({
        activeFocusSession: null,
        lastCompletedFocusSession: completed,
        nowMs: now(),
        isTransitioning: false,
      })
      return completed
    } catch (err) {
      // Do not surface duplicate/premature race errors if state already transitioned cleanly.
      const latest = await repos.focusSessions.getById(current.id)
      if (latest && (latest.status === 'completed' || latest.status === 'aborted')) {
        set({
          activeFocusSession: null,
          lastCompletedFocusSession: latest.status === 'completed' ? latest : null,
          nowMs: now(),
          isTransitioning: false,
        })
        return latest.status === 'completed' ? latest : null
      }
      const msg = err instanceof Error ? err.message : 'Failed to complete focus session.'
      set({ isTransitioning: false, error: msg })
      throw err
    }
  },

  renameActiveTimer: async (repos, nextTitle) => {
    const safeTitle = nextTitle.trim().slice(0, 120) || 'Untitled'
    const currentActivity = get().activeActivity
    const currentFocus = get().activeFocusSession
    if (currentActivity) {
      if (currentActivity.title === safeTitle) {
        return
      }
      const updated = await repos.activities.update(currentActivity.id, { title: safeTitle })
      set({ activeActivity: updated })
    } else if (currentFocus) {
      if (currentFocus.label === safeTitle) {
        return
      }
      const updated = await repos.focusSessions.update(currentFocus.id, { label: safeTitle })
      set({ activeFocusSession: updated })
    }
  },

  clearLastCompletedFocus: () => {
    set({ lastCompletedFocusSession: null })
  },

  syncClock: (nowMs) => {
    set({ nowMs })
  },

  clearError: () => {
    set({ error: null })
  },

  reset: () => {
    set(INITIAL_STATE)
  },
}))
