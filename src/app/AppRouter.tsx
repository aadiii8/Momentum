import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'

import { desktop } from '@/services/desktop'
const Today = lazy(() => import('@/features/planner/Planner'))
const TimerPage = lazy(() =>
  import('@/features/timer/TimerPage').then((m) => ({ default: m.TimerPage })),
)
const MyActivityPage = lazy(() =>
  import('@/features/activity/MyActivityPage').then((m) => ({ default: m.MyActivityPage })),
)
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
)
const ProjectsPage = lazy(() =>
  import('@/features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
)
const GoalsPage = lazy(() =>
  import('@/features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)

/** Top-level BrowserRouter route tree for the momentum layout. */
export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to={desktop ? '/today' : '/timer'} replace />} />
          {desktop && <Route path="today" element={<Today />} />}
          <Route path="timer" element={<TimerPage />} />
          <Route path="activity" element={<MyActivityPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="goals" element={<GoalsPage />} />
          {/* Legacy redirects preserving bookmarks */}
          <Route path="dashboard" element={<Navigate to="/timer" replace />} />
          <Route path="tracker" element={<Navigate to="/timer" replace />} />
          <Route path="focus" element={<Navigate to="/timer?mode=focus" replace />} />
          <Route path="analytics" element={<Navigate to="/reports" replace />} />
          <Route path="categories" element={<Navigate to="/projects" replace />} />
          <Route path="*" element={<Navigate to="/timer" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
