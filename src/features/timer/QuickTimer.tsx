import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useLocation } from 'react-router-dom'
import { Maximize2, Pause, Play, Square } from 'lucide-react'
import { useRepositories } from '@/app/RepositoryContext'
import { useTimerStore } from '@/stores/timer-store'
import { useSettingsStore } from '@/stores/settings-store'
import {
  calculateActiveDurationMs,
  calculateRemainingDurationMs,
  formatDurationHms,
  validateFocusDurationMinutes,
} from '@/domain/timer'
import { DEFAULT_FOCUS_DURATION_MS } from '@/domain/defaults'
import type { Category } from '@/domain/models'
import { plan, type Option } from '@/services/planner'
import { FlipClockOverlay } from './FlipClockOverlay'

export const useQuickPreview = create(() => ({ mode: 'stopwatch', clock: '00:00:00' }))

export function QuickTimer() {
  const repos = useRepositories()
  const { pathname, search } = useLocation()
  const activity = useTimerStore((s) => s.activeActivity)
  const focus = useTimerStore((s) => s.activeFocusSession)
  const busy = useTimerStore((s) => s.isTransitioning)
  const now = useTimerStore((s) => (s.activeActivity || s.activeFocusSession ? s.nowMs : 0))
  const active = activity ?? focus
  const paused = active?.status === 'paused'
  const defaultMs = useSettingsStore(
    (s) => s.settings?.defaultFocusDurationMs ?? DEFAULT_FOCUS_DURATION_MS,
  )
  const [mode, switchMode] = useState('stopwatch')
  const [minutes, setMinutes] = useState<string>()
  const [title, rename] = useState('')
  const [project, select] = useState('')
  const [projects, setProjects] = useState<Category[]>([])
  const [task, link] = useState(0)
  const [tasks, setTasks] = useState<Option[]>([])
  const [fullscreen, expand] = useState(false)
  const [error, fail] = useState('')
  const [draft, setDraft] = useState('')
  const activeName = activity?.title ?? focus?.label ?? 'Untitled'
  const isFocus = !!focus || (!activity && mode === 'focus')
  const categoryId =
    active?.categoryId ?? projects.find((p) => p.id === project)?.id ?? projects[0]?.id ?? ''
  const duration = minutes ?? String(Math.round(defaultMs / 60000))
  const parsed = validateFocusDurationMinutes(duration)
  const ms = activity
    ? calculateActiveDurationMs(activity, now)
    : focus
      ? calculateRemainingDurationMs(focus, now)
      : isFocus && 'targetDurationMs' in parsed
        ? parsed.targetDurationMs
        : 0
  const clock = formatDurationHms(isFocus ? Math.ceil(ms / 1000) * 1000 : ms)
  useEffect(() => {
    if (!active) useQuickPreview.setState({ mode, clock })
  }, [mode, active, clock])
  useEffect(() => {
    if (search.includes('mode=focus')) switchMode('focus')
  }, [search])
  useEffect(() => {
    setDraft(activeName === 'Untitled' ? '' : activeName)
    if (!active) expand(false)
  }, [activeName, active?.id])
  useEffect(() => {
    let live = true
    const refresh = () =>
      void repos.categories
        .getAll()
        .then((rows) => {
          if (live) setProjects(rows.filter((r) => !r.isArchived))
        })
        .catch(() => fail('Projects unavailable'))
    refresh()
    window.addEventListener('projects-updated', refresh)
    return () => {
      live = false
      window.removeEventListener('projects-updated', refresh)
    }
  }, [repos])
  useEffect(() => {
    if (active) return
    let live = true
    const refresh = () =>
      void plan<Option[]>('pending')
        .then((rows) => {
          if (live) {
            setTasks(rows)
            link((id) => (rows.some((t) => t.id === id) ? id : 0))
          }
        })
        .catch(() => fail('Tasks unavailable'))
    refresh()
    window.addEventListener('tasks-updated', refresh)
    return () => {
      live = false
      window.removeEventListener('tasks-updated', refresh)
    }
  }, [!!active, pathname])
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => fail(''), 3200)
    return () => clearTimeout(t)
  }, [error])
  async function act(action: 'start' | 'pause' | 'resume' | 'stop' | 'rename' | 'flip') {
    if (busy) return
    const s = useTimerStore.getState()
    fail('')
    try {
      if (!active) {
        if (action !== 'start' && action !== 'flip') return
        if (!categoryId) throw Error('Select a project first.')
        if (isFocus && 'error' in parsed) throw Error(parsed.error)
        const name = title.trim() || 'Untitled'
        const row =
          isFocus && 'targetDurationMs' in parsed
            ? await s.startFocusSession(repos, {
                label: name,
                targetDurationMs: parsed.targetDurationMs,
                categoryId,
              })
            : await s.startActivity(repos, { title: name, categoryId })
        rename('')
        link(0)
        if (task)
          await plan('link', { session: row.id, id: task })
            .then(() => window.dispatchEvent(new Event('task-linked')))
            .catch(() => fail('Timer started, but the task could not be linked.'))
      } else if (action === 'rename') {
        if ((draft.trim() || 'Untitled') !== activeName)
          await s.renameActiveTimer(repos, draft.trim() || 'Untitled')
      } else if (action === 'pause') await (focus ? s.pauseFocusSession : s.pauseActivity)(repos)
      else if (action === 'resume') await (focus ? s.resumeFocusSession : s.resumeActivity)(repos)
      else if (action === 'stop') {
        await (focus ? s.stopFocusSession : s.stopActivity)(repos)
        window.dispatchEvent(new Event('timer-stopped'))
      }
      if (action === 'flip') expand(true)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update timer.')
    }
  }
  return (
    <>
      <form
        className="quick-timer"
        onSubmit={(e) => {
          e.preventDefault()
          void act(active ? 'rename' : 'start')
        }}
      >
        {error && <div role="alert">{error}</div>}
        <input
          className="quick-title"
          aria-label="Quick timer title"
          maxLength={120}
          placeholder={isFocus&&!active?'Focus on…':'What are you working on?'}
          value={active ? draft : title}
          onChange={(e) => (active ? setDraft(e.target.value) : rename(e.target.value))}
          onBlur={() => {
            if (active) void act('rename')
          }}
        />
        {!active && (
          <select
            aria-label="Timer task"
            className="quick-task"
            value={task}
            onChange={(e) => {
              const t = tasks.find((row) => row.id === +e.target.value)
              link(t?.id ?? 0)
              rename(t?.title.slice(0, 120) ?? '')
              if (t?.project) select(t.project)
            }}
          >
            <option value="0">Task</option>
            {tasks
              .filter((t) => !t.project || projects.some((p) => p.id === t.project))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} · {t.day}
                </option>
              ))}
          </select>
        )}
        <select
          aria-label="Timer project"
          value={categoryId}
          disabled={!!active}
          onChange={(e) => {
            select(e.target.value)
            link(0)
          }}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Timer mode"
          value={isFocus ? 'focus' : 'stopwatch'}
          disabled={!!active}
          onChange={(e) => switchMode(e.target.value)}
        >
          <option value="stopwatch">Stopwatch</option>
          <option value="focus">Focus</option>
        </select>
        {isFocus && !active && (
          <label>
            <input
              aria-label="Focus minutes"
              type="number"
              value={duration}
              onChange={(e) => setMinutes(e.target.value)}
            />{' '}
            min
          </label>
        )}
        <time>{clock}</time>
        <button
          type="button"
          id="quick-flip"
          title="Fullscreen Flip Clock"
          disabled={busy}
          onClick={() => void act('flip')}
        >
          <Maximize2 />
        </button>
        {active && (
          <button
            type="button"
            title={paused ? 'Resume' : 'Pause'}
            disabled={busy}
            onClick={() => void act(paused ? 'resume' : 'pause')}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        )}
        <button
          className="quick-main"
          type="button"
          title={active ? 'Stop' : isFocus ? 'Start focus' : 'Start timer'}
          disabled={busy}
          onClick={() => void act(active ? 'stop' : 'start')}
        >
          {active ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button type="submit" hidden />
      </form>
      {active && fullscreen && (
        <FlipClockOverlay
          open
          onMinimize={() => expand(false)}
          modeLabel={isFocus ? 'Focus Countdown' : 'Stopwatch'}
          status={paused ? 'paused' : 'running'}
          title={activeName}
          onRename={(name) => useTimerStore.getState().renameActiveTimer(repos, name)}
          project={projects.find((p) => p.id === categoryId)}
          timeText={clock}
          onPause={() => act('pause')}
          onResume={() => act('resume')}
          onStop={() => act('stop')}
        />
      )}
    </>
  )
}
