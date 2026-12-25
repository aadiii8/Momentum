import { desktop } from '@/services/desktop'
import { TimerController } from './TimerController'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { StatusBanner } from '@/components/ui/status-banner'
import { getMomentumRepositories, type MomentumRepositories } from '@/repositories'
import { useSettingsStore } from '@/stores/settings-store'
import { useTimerStore } from '@/stores/timer-store'

const RepositoryContext = createContext<MomentumRepositories | null>(null)

interface RepositoryProviderProps {
  children: ReactNode
  /** Optional repository injection for isolated Vitest/RTL tests. */
  repositories?: MomentumRepositories
}

/** Initializes local IndexedDB repositories once and provides them to feature hooks. */
export function RepositoryProvider({ children, repositories }: RepositoryProviderProps) {
  // Keep the focus deadline controller alive during a tray countdown without
  // retaining charts, report subscriptions or display-only clocks.
  const [inTray,setInTray] = useState(false)
  useEffect(() => {
    if (!desktop) return
    const close = () => setInTray(true)
    const open = () => setInTray(false)
    window.addEventListener('momentum-tray', close)
    window.addEventListener('focus', open)
    return () => {
      window.removeEventListener('momentum-tray', close)
      window.removeEventListener('focus', open)
    }
  }, [])
  const [resolvedRepos, setResolvedRepos] = useState<MomentumRepositories | null>(null)
  const [initError, setInitError] = useState<string | null>(null)
  const hydrateSettings = useSettingsStore((state) => state.hydrate)
  const hydrateTimer = useTimerStore((state) => state.hydrate)

  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        const repos = repositories ?? (await getMomentumRepositories())
        await Promise.all([hydrateSettings(repos.settings), hydrateTimer(repos)])
        if (!active) {
          return
        }
        setResolvedRepos(repos)
      } catch (error) {
        if (!active) {
          return
        }
        const message =
          error instanceof Error ? error.message : 'Unable to initialize local storage.'
        setInitError(message)
      }
    }

    void bootstrap()

    return () => {
      active = false
    }
  }, [repositories, hydrateSettings, hydrateTimer])

  useEffect(() => {
    if (!resolvedRepos || repositories) return
    const expire = () => void resolvedRepos.browserImports.expire()
      .catch(() => console.warn('Browser history retention check failed.'))
    expire()
    const timer = window.setInterval(expire, 3_600_000)
    return () => window.clearInterval(timer)
  }, [resolvedRepos, repositories])

  if (initError) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <h1 className="text-lg font-semibold">Storage Unavailable</h1>
          <StatusBanner variant="error" message={initError} />
        </div>
      </div>
    )
  }

  if (!resolvedRepos) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">Loading local workspace...</p>
      </div>
    )
  }

  return (
    <RepositoryContext.Provider value={resolvedRepos}>
      <TimerController />
      {!inTray && children}
    </RepositoryContext.Provider>
  )
}

/** Returns initialized Momentum repositories from context. */
export function useRepositories(): MomentumRepositories {
  const repos = useContext(RepositoryContext)
  if (!repos) {
    throw new Error('useRepositories must be used inside RepositoryProvider.')
  }
  return repos
}
