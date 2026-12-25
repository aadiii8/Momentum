import { lazy, memo, Suspense } from 'react'
const ProgressTrend = memo(lazy(() => import('@/features/reports/ProgressTrend')))
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { usePlannerDay } from './usePlannerDay'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
  X,
} from 'lucide-react'
import { useRepositories } from '@/app/RepositoryContext'
import { useSettingsStore } from '@/stores/settings-store'
import type { Category } from '@/domain/models'
import { move, periods, periodStart, type Period } from '@/domain/planner'
import { currentDay, plan } from '@/services/planner'
import { shiftDateKey } from '@/domain/analytics'
import { getLocalDayWindow } from '@/domain/timer'
import { duration, recordedTime } from '@/domain/recorded-time'
import { usage } from '@/services/desktop'
import { trackingNow } from '@/domain/tracking-clock'

type Label = { id: number; name: string }
type Info = { notes: string; start: string; target: string; label: number }
type Task = {
  title: string
  id: number
  period: Period
  day: string
  project: string
  label: number
  notes: string
  due: string
  goal: number
  repeat: number
  status: string
  unscheduled: number
  deadline: string | null
  completedDay: string | null
  done: number | null
  carried: number
  sessions: number
}
type List = {
  daily: { total: number; done: number }[]
  tasks: Task[]
  goals: Task[]
  labels: Label[]
  late: Task[]
  info: Info[]
}
const blank: Info = { notes: '', start: '', target: '', label: 0 }
const dateLabel = (day: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(day + 'T12:00:00').toLocaleDateString('en-US', opts)
function range(day: string, p: Period) {
  if (p === 'Yearly') return day.slice(0, 4)
  if (p === 'Weekly')
    return (
      dateLabel(day, { month: 'short', day: 'numeric' }) +
      ' – ' +
      dateLabel(shiftDateKey(day, 6), { month: 'short', day: 'numeric', year: 'numeric' })
    )
  return dateLabel(day, {
    month: 'long',
    year: 'numeric',
    ...(p === 'Daily' ? { weekday: 'short', day: 'numeric' } : {}),
  })
}

function ProjectTime({ project, first, last }: { project: Category; first: string; last: string }) {
  const repos = useRepositories()
  const [value, set] = useState('')
  useEffect(() => {
    let live = true
    const start = getLocalDayWindow(first).startMs,
      end = getLocalDayWindow(last).endMs
    set('')
    Promise.all([
      repos.activities.listByDateRange(first, last),
      repos.focusSessions.listByDateRange(first, last),
      usage(start, end),
    ])
      .then(([a, f, u]) => {
        if (!live) return
        const spans = recordedTime(
          start,
          end,
          u,
          [...a, ...f],
          { [project.id]: project },
          undefined,
          trackingNow(),
        )
        set(duration(spans.reduce((sum, s) => sum + (s.project ? s.end - s.start : 0), 0)))
      })
      .catch(() => {
        if (live) set('Unavailable')
      })
    return () => {
      live = false
    }
  }, [repos, first, last, project])
  return <span>Tracked this period · {value}</span>
}

function Categories({
  labels,
  initial,
  close,
  save,
  error,
}: {
  labels: Label[]
  initial: number
  close: () => void
  save: (action: string, obj: object) => Promise<boolean>
  error: string
}) {
  const [id, select] = useState(initial)
  const [name, set] = useState(labels.find((l) => l.id === initial)?.name ?? '')
  const [remove, ask] = useState<'one' | 'all'>()
  const [busy, lock] = useState(false)
  async function commit(action: string, args: object) {
    lock(true)
    if (await save(action, args)) close()
    else lock(false)
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {remove ? 'Delete ' + (remove === 'all' ? 'all categories' : name) + '?' : 'Task categories'}
          </DialogTitle>
          <DialogDescription>
            {remove
              ? 'Category assignments will be removed. Tasks, projects and completion history will stay intact.'
              : 'Choose an existing category to edit, or create one for this task.'}
          </DialogDescription>
        </DialogHeader>
        {remove ? (
          <div className="flex justify-end gap-3">
            <button onClick={() => ask(undefined)}>Cancel</button>
            <Button
              disabled={busy}
              onClick={() =>
                void commit(remove === 'all' ? 'clearLabels' : 'removeLabel', { id, confirmed: true })
              }
            >
              Confirm deletion
            </Button>
          </div>
        ) : (
          <form
            className="category-editor"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) void commit('label', { id, name })
            }}
          >
            <select
              aria-label="Manage category"
              value={id}
              onChange={(e) => {
                const n = +e.target.value
                select(n)
                set(labels.find((l) => l.id === n)?.name ?? '')
              }}
            >
              <option value={0}>New category</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <input
              autoFocus
              aria-label="Category name"
              placeholder="Category name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => set(e.target.value)}
            />
            <div className="flex items-center gap-4 text-xs">
              {!!id && (
                <button type="button" onClick={() => ask('one')}>
                  Delete
                </button>
              )}
              {!!labels.length && (
                <button type="button" onClick={() => ask('all')}>
                  Delete all categories
                </button>
              )}
              <Button className="ml-auto" size="sm" disabled={busy || !name.trim()}>
                {id ? 'Save' : 'Create'}
              </Button>
            </div>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  )
}

export default function Planner({ project, back }: { project?: Category; back?: () => void }) {
  const repos = useRepositories()
  const starts = useSettingsStore((s) => s.settings?.weekStartsOn ?? 1)
  const [projects, setProjects] = useState<Category[]>([])
  const [period, choose] = useState<Period>('Daily')
  const [anchor, jump] = useState(currentDay)
  const today = usePlannerDay()
  const previousDay = useRef(today)
  const [filter, filterBy] = useState(project?.id ?? '')
  const [label, byLabel] = useState(0)
  const [offset, page] = useState(0)
  const [data, set] = useState<List>()
  const [version, reload] = useState(0)
  const day = periodStart(anchor, period, starts)
  const graphStart = period === 'Daily' ? periodStart(anchor, 'Weekly', starts) : day
  const graphEnd = shiftDateKey(move(graphStart, period === 'Daily' ? 'Weekly' : period, 1), -1)
  const [editor, editCategory] = useState<number>()
  useEffect(() => {
    const refresh = () => reload((n) => n + 1)
    window.addEventListener('task-linked', refresh)
    return () => window.removeEventListener('task-linked', refresh)
  }, [])
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const [expanded, expand] = useState(false)
  const [filters, show] = useState(false)
  const [draft, change] = useState<Partial<Task>>({})
  const [info, update] = useState<Info>()
  const input = useRef<HTMLTextAreaElement>(null)
  const [saved, notify] = useState('')
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => notify(''), 1600)
    return () => clearTimeout(timer)
  }, [saved])
  useEffect(() => {
    void repos.categories
      .getAll({ includeArchived: true })
      .then(setProjects)
      .catch((e) => fail(String(e)))
  }, [repos])
  useEffect(() => {
    const old = previousDay.current
    previousDay.current = today
    jump((a) => (a === old ? today : a))
  }, [today])
  useEffect(() => {
    let live = true
    plan<List>('list', {
      day,
      period,
      anchor,
      last: shiftDateKey(move(day, period, 1), -1),
      project: filter,
      label,
      offset,
    })
      .then((d) => {
        if (live) set(d)
      })
      .catch((e) => {
        if (live) fail(String(e))
      })
    return () => {
      live = false
    }
  }, [day, period, anchor, filter, label, version, offset, today])
  async function save(action: string, fields: object) {
    if (busy) return false
    lock(true)
    fail('')
    try {
      const result = await plan<number | null>(action, fields)
      if (action === 'label' && result) change((d) => ({ ...d, label: result }))
      if (action === 'removeLabel' || action === 'clearLabels') {
        const removed = (fields as { id: number }).id
        if (action === 'clearLabels' || label === removed) byLabel(0)
        if (action === 'clearLabels' || tag === removed) change((d) => ({ ...d, label: 0 }))
        if (info && (action === 'clearLabels' || info.label === removed)) update({ ...info, label: 0 })
      }
      if (['done', 'save', 'delete', 'carry'].includes(action))
        window.dispatchEvent(new Event('tasks-updated'))
      if (action === 'carry') notify('Carried to the next period')
      if (action === 'info') notify('Project saved')
      reload((n) => n + 1)
      return true
    } catch (e) {
      fail(String(e))
      return false
    } finally {
      lock(false)
    }
  }
  const tasks = data?.tasks ?? [],
    labels = data?.labels ?? []
  const done = tasks.filter((t) => t.done).length
  const percent = tasks.length ? Math.round((100 * done) / tasks.length) : 0
  const details = info ?? data?.info[0] ?? blank
  const target = draft.project ?? filter
  const tag = draft.label ?? (label || (project ? details.label : 0))
  const reset = () => {
    change({})
    expand(false)
  }
  function navigate(date: string, p = period) {
    if (date) {
      jump(date)
      choose(p)
      reset()
      page(0)
    }
  }
  const projectOptions = projects
    .filter((p) => !p.isArchived || p.id === target || p.id === filter)
    .map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    ))
  const tags = labels.map((l) => (
    <option key={l.id} value={l.id}>
      {l.name}
    </option>
  ))
  const late = data?.late ?? []
  return (
    <section className="planner">
      {back && (
        <button onClick={back}>
          <ChevronLeft />
          Projects
        </button>
      )}
      <header className="line">
        <h1>{project?.name ?? (day === today && period === 'Daily' ? 'Today' : 'Plan')}</h1>
        <div className="periods">
          {periods.map((p) => (
            <button key={p} aria-pressed={p === period} onClick={() => navigate(anchor, p)}>
              {p}
            </button>
          ))}
        </div>
      </header>
      {project && (
        <>
          <div className="line">
            <ProjectTime project={project} first={day} last={shiftDateKey(move(day, period, 1), -1)} />
            <span>{labels.find((l) => l.id === details.label)?.name}</span>
          </div>
          <details>
            <summary>Project details</summary>
            <textarea
              aria-label="Project description"
              placeholder="Description"
              value={details.notes}
              onChange={(e) => update({ ...details, notes: e.target.value })}
            />
            <div className="line">
              <select
                aria-label="Project category"
                value={details.label}
                onChange={(e) => update({ ...details, label: +e.target.value })}
              >
                <option value="0">Category</option>
                {tags}
              </select>
              <label>
                Start{' '}
                <input
                  type="date"
                  value={details.start}
                  onChange={(e) => update({ ...details, start: e.target.value })}
                />
              </label>
              <label>
                Target{' '}
                <input
                  type="date"
                  value={details.target}
                  onChange={(e) => update({ ...details, target: e.target.value })}
                />
              </label>
              <button
                className="solid"
                onClick={() => void save('info', { ...details, project: project.id })}
              >
                Save details
              </button>
            </div>
          </details>
        </>
      )}
      <div className="line dates">
        <button aria-label="Previous period" onClick={() => navigate(move(day, period, -1))}>
          <ChevronLeft />
        </button>
        <label>
          {range(day, period)}
          <input
            aria-label="View date"
            type="date"
            value={anchor}
            onChange={(e) => navigate(e.target.value)}
          />
        </label>
        <button aria-label="Next period" onClick={() => navigate(move(day, period, 1))}>
          <ChevronRight />
        </button>
        {anchor !== today && <button onClick={() => navigate(today)}>Today</button>}
        <button className="ml-auto" aria-expanded={filters} onClick={() => show(!filters)}>
          <ListFilter />
          Filter{label || (!project && filter) ? ' •' : ''}
        </button>
      </div>
      {filters && (
        <div className="line">
          {!project && (
            <select
              aria-label="Filter project"
              value={filter}
              onChange={(e) => {
                filterBy(e.target.value)
                page(0)
              }}
            >
              <option value="">All projects</option>
              {projectOptions}
            </select>
          )}
          <select
            aria-label="Filter category"
            value={label}
            onChange={(e) => {
              byLabel(+e.target.value)
              page(0)
            }}
          >
            <option value="0">All categories</option>
            {tags}
          </select>
        </div>
      )}
      <div className="line progress-line">
        {done} of {tasks.length} complete
        <progress max="100" value={percent} />
        {percent}%
      </div>
      {period !== 'Daily' && !!data?.daily[0]?.total && (
        <p className="mb-4 text-xs text-muted-foreground">
          Daily assignments · {data.daily[0].done} of {data.daily[0].total} complete ·{' '}
          {Math.round((data.daily[0].done * 100) / data.daily[0].total)}%
        </p>
      )}
      {saved && (
        <small
          role="status"
          className="fixed bottom-5 right-5 bg-card border border-border rounded px-3 py-2"
        >
          {saved}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      <form
        className="composer"
        onSubmit={async (e) => {
          e.preventDefault()
          const dest = draft.day || anchor,
            p = draft.period || period
          if (
            await save('save', {
              ...draft,
              day: periodStart(dest, p, starts),
              period: draft.unscheduled ? '' : p,
              project: target,
              label: tag,
              repeat: !!draft.repeat,
              goal: p === 'Daily' ? draft.goal : 0,
            })
          ) {
            if (label && label !== tag) byLabel(0)
            if (!project && filter && target !== filter) filterBy('')
            navigate(dest, p)
            input.current?.focus()
          }
        }}
      >
        <div className="line">
          <Plus />
          <textarea
            ref={input}
            rows={1}
            required
            aria-label="Task title"
            placeholder="Add a task or paste a list…"
            value={draft.title ?? ''}
            onChange={(e) => change({ ...draft, title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
            Details
          </button>
          <button className="solid" disabled={busy || !draft.title?.trim()}>
            {draft.id ? 'Save' : 'Add'}
          </button>
          {draft.id && (
            <button type="button" aria-label="Cancel edit" onClick={reset}>
              <X />
            </button>
          )}
        </div>
        <div className="line">
          {!project && (
            <select
              aria-label="Assign project"
              value={target}
              onChange={(e) => change({ ...draft, project: e.target.value })}
            >
              <option value="">No project</option>
              {projectOptions}
            </select>
          )}
          <select
            aria-label="Assign category"
            value={tag}
            onChange={(e) => {
              if (e.target.value === 'new') {
                fail('')
                editCategory(0)
              } else change({ ...draft, label: +e.target.value })
            }}
          >
            <option value="0">No category</option>
            {tags}
            <option value="new">+ New category</option>
          </select>
          <button
            type="button"
            title="Edit categories"
            onClick={() => {
              fail('')
              editCategory(tag)
            }}
          >
            <Pencil />
            Edit
          </button>
          <label className="check">
            <input
              type="checkbox"
              disabled={!!draft.unscheduled}
              checked={!!draft.repeat}
              onChange={(e) => change({ ...draft, repeat: +e.target.checked })}
            />{' '}
            Repeat {(draft.period ?? period).toLowerCase()}
          </label>
        </div>
        {expanded && (
          <>
            <textarea
              placeholder="Description"
              aria-label="Task description"
              value={draft.notes ?? ''}
              onChange={(e) => change({ ...draft, notes: e.target.value })}
            />
            <div className="line">
              <select
                aria-label="Planning period"
                value={draft.unscheduled ? 'None' : (draft.period ?? period)}
                onChange={(e) =>
                  change({
                    ...draft,
                    period: e.target.value === 'None' ? 'Daily' : (e.target.value as Period),
                    unscheduled: +(e.target.value === 'None'),
                    repeat: e.target.value === 'None' ? 0 : draft.repeat,
                  })
                }
              >
                {periods.map((p) => (
                  <option key={p}>{p}</option>
                ))}
                <option value="None">No period</option>
              </select>
              <label>
                Plan{' '}
                <input
                  type="date"
                  required
                  value={draft.day ?? anchor}
                  onChange={(e) => change({ ...draft, day: e.target.value })}
                />
              </label>
              <label>
                Due{' '}
                <input
                  type="date"
                  value={draft.due ?? ''}
                  onChange={(e) => change({ ...draft, due: e.target.value })}
                />
              </label>
              {(draft.period ?? period) === 'Daily' && (
                <select
                  aria-label="Parent goal"
                  value={draft.goal ?? 0}
                  onChange={(e) => change({ ...draft, goal: +e.target.value })}
                >
                  <option value="0">No goal</option>
                  {data?.goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.period} · {g.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </>
        )}
      </form>
      {tasks.map((t, i) => {
        const meta = [
          !project && projects.find((p) => p.id === t.project)?.name,
          labels.find((l) => l.id === t.label)?.name,
          data?.goals.find((g) => g.id === t.goal)?.title,
          t.completedDay ? t.status + ' · ' + t.completedDay : t.status,
          t.deadline && (t.due || t.status !== 'Pending') && 'Due ' + t.deadline,
          t.due && t.due !== t.deadline && 'Entered date ' + t.due,
          t.carried ? 'Carried forward' : '',
          t.sessions ? 'Timer sessions · ' + t.sessions : '',
        ].filter(Boolean)
        return (
          <div key={t.id} className={'task' + (t.done ? ' finished' : '')}>
            <input
              type="checkbox"
              aria-label={t.title}
              disabled={!!t.carried}
              checked={!!t.done}
              onChange={() => void save('done', { id: t.id, done: !t.done })}
            />
            <div className="grow min-w-0">
              <span>{t.title}</span>
              {!!t.repeat && <Repeat2 className="inline ml-2" />}
              {t.notes && <p>{t.notes}</p>}
              {!!meta.length && <small>{meta.join('  ·  ')}</small>}
            </div>
            <div className="tools">
              {[-1, 1].map((n) => (
                <button
                  key={n}
                  aria-label={n < 0 ? 'Move up' : 'Move down'}
                  disabled={!tasks[i + n]}
                  onClick={() => void save('move', { day, period, id: t.id, other: tasks[i + n]!.id })}
                >
                  {n < 0 ? <ArrowUp /> : <ArrowDown />}
                </button>
              ))}
              {!t.done && !t.carried && !t.repeat && !t.unscheduled && (
                <button
                  title="Carry to next period"
                  onClick={() => void save('carry', { period, id: t.id })}
                >
                  <ArrowRight />
                </button>
              )}
              <button
                title="Edit task"
                onClick={() => {
                  change(t)
                  expand(true)
                  input.current?.focus()
                }}
              >
                <Pencil />
              </button>
              <button
                title="Delete task"
                onClick={() => {
                  if (confirm('Delete this task and its completion record?')) {
                    reset()
                    void save('delete', { id: t.id })
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        )
      })}
      {data && !tasks.length && (
        <p className="my-6 text-center text-muted-foreground">
          No tasks for this {period === 'Daily' ? 'day' : period.slice(0, -2).toLowerCase()}.
        </p>
      )}
      {(late.length > 0 || offset > 0) && (
        <details>
          <summary>Not done · overdue</summary>
          {late.slice(0, 20).map((t) => (
            <button className="w-full" key={t.id} onClick={() => navigate(t.day, t.period)}>
              {t.day} · {t.title}
              <ChevronRight />
            </button>
          ))}
          <div className="line">
            {offset > 0 && <button onClick={() => page(offset - 20)}>Newer</button>}
            {late.length > 20 && <button onClick={() => page(offset + 20)}>Older</button>}
          </div>
        </details>
      )}
      {!project && (
        <Suspense fallback={null}>
          <ProgressTrend
            key={graphStart + graphEnd}
            first={graphStart}
            last={graphEnd}
            project={filter}
            label={label}
            version={version}
          />
        </Suspense>
      )}
      {editor !== undefined && (
        <Categories
          labels={labels}
          initial={editor}
          save={save}
          error={error}
          close={() => {
            editCategory(undefined)
            fail('')
          }}
        />
      )}
    </section>
  )
}
