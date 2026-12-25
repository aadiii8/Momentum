import { Suspense, useEffect, useState } from 'react'
import { Activity, ChartNoAxesColumn, CircleCheck, Folder, Settings, Timer } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { desktop, options, tracking } from '@/services/desktop'
import { PwaUpdateBanner } from './PwaUpdateBanner'
import { QuickTimer } from '@/features/timer/QuickTimer'
import { AccountLink } from '@/features/settings/Account'
import { useTimerStore } from '@/stores/timer-store'

function Status() {
  const { pathname } = useLocation()
  const [status, setStatus] = useState('')
  useEffect(() => {
    let live = true
    function refresh() {
      Promise.all([tracking(), options()])
        .then(([state, prefs]) => {
          if (live)
            setStatus(
              prefs.private ? 'Private mode' : state.enabled ? 'Tracking enabled' : 'Tracking paused',
            )
        })
        .catch(() => {
          if (live) setStatus('Tracking unavailable')
        })
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('tracking-change', refresh)
    return () => {
      live = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('tracking-change', refresh)
    }
  }, [pathname])
  return <small>{status}</small>
}

export function AppShell() {
  const active = useTimerStore((s) => !!(s.activeActivity || s.activeFocusSession))
  return (
    <div className={desktop?"workspace desktop-shell":"workspace"}>
      {!desktop && <PwaUpdateBanner />}
      <aside>
        <div className="brand">
          <img src="/icon.svg" alt="" width="26" />
          momentum
        </div>
        <nav>
          {desktop && (
            <NavLink to="/today">
              <CircleCheck />
              Today
            </NavLink>
          )}
          <NavLink to="/timer">
            <Timer />
            Timer{active && <i aria-label="Active timer">•</i>}
          </NavLink>
          <NavLink to="/activity">
            <Activity />
            {desktop ? 'Activity' : 'My activity'}
          </NavLink>
          <NavLink to="/projects">
            <Folder />
            Projects
          </NavLink>
          <NavLink to="/reports">
            <ChartNoAxesColumn />
            Reports
          </NavLink>
        </nav>
        <footer>
          {desktop && <><Status /><AccountLink/></>}
          <NavLink to="/settings">
            <Settings />
            Settings
          </NavLink>
        </footer>
      </aside>
      <main>
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      {desktop&&<QuickTimer/>}
    </div>
  )
}
