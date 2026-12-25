import { useLayoutEffect, useRef, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { calendarBlocks, hourMs, type CalendarItem } from '@/domain/activity-calendar'
import { duration, type Span } from '@/domain/recorded-time'
import { formatClockTime } from '@/domain/timer'
import type { Activity, TimeFormat } from '@/domain/models'
import { useAppIcons } from '@/features/desktop/useRecorded'
import { Sites } from '@/features/reports/BrowserUsage'
import { browsers } from '@/domain/desktop'
import './day-calendar.css'

interface Props {
  start: number
  end: number
  now: number
  clockChanges?: { start: number; name: string }[]
  spans: Span[]
  timeFormat: TimeFormat
  edit: (activity: Activity) => void
}

const sizes = [48, 72, 120, 240, 480]

export function DayCalendar({ start, end, now, spans, timeFormat, edit, clockChanges = [] }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const scale = sizes[zoom]!
  const [selection, select] = useState<{ start: number; manual: boolean; top: number }>()
  const dismissal = useRef<number | undefined>(undefined)

  function keepOpen() {
    window.clearTimeout(dismissal.current)
  }

  function dismissSoon() {
    keepOpen()
    // Allow the pointer to cross the gap between the icon and its breakdown.
    dismissal.current = window.setTimeout(() => select(undefined), 150)
  }

  useLayoutEffect(() => keepOpen, [])
  const apps = calendarBlocks(spans, true, scale)
  const logs = calendarBlocks(spans, false, scale)
  const icons = useAppIcons(apps.flatMap(b => b.items.flatMap(i => i.icon ? [i.icon] : [])))
  const selected = selection && (selection.manual ? logs : apps).find(b => b.start === selection.start)
  const [browser,setBrowser]=useState<string>()
  useLayoutEffect(()=>setBrowser(undefined),[selection?.start,selection?.manual])
  const sites = browser && selected && !selection?.manual ? spans.flatMap(s =>
    s.auto && s.start>=selected.start && s.end<=selected.end
      ? [{...s.auto,startedAt:s.start,endedAt:s.end}] : []) : []
  const clock = (ms: number) => formatClockTime(ms, timeFormat)
  const y = (ms: number) => (ms - start) * scale / hourMs
  const height = y(end)
  const day = new Date(start)
  const center = useRef<number | null>(null)
  const initial = spans.at(-1)?.end ?? (now >= start && now < end ? now : start + 10 * hourMs)

  useLayoutEffect(() => {
    const viewport = scroll.current!
    const anchor = center.current ?? (initial - start) / hourMs
    viewport.scrollTop = anchor * scale - viewport.clientHeight / 2
    center.current = null
    // Keep the scroll position on live updates. The parent remounts for a new date.
  }, [scale])

  function resize(delta: number) {
    const viewport = scroll.current!
    center.current = (viewport.scrollTop + viewport.clientHeight / 2) / scale
    select(undefined)
    setZoom(zoom + delta)
  }

  function icon(item: CalendarItem) {
    const src = item.icon && icons[item.icon]
    return src ? <img width={16} height={16} alt="" src={src}/> :
      <span className="monogram" aria-hidden>{item.label[0]?.toUpperCase()}</span>
  }

  const total = spans.reduce((sum, span) => sum + span.end - span.start, 0)
  const manualTotal = logs.reduce((sum, block) => sum + block.total, 0)

  return <div className="day-calendar" onKeyDown={e => { if (e.key === 'Escape') select(undefined) }}>
    <div className="day-heading">
      <div className="scale-controls">
        <button disabled={!zoom} aria-label="Zoom out" onClick={() => resize(-1)}><Minus size={15}/></button>
        <button disabled={zoom === sizes.length-1} aria-label="Zoom in" onClick={() => resize(1)}><Plus size={15}/></button>
      </div>
      <div><strong>{day.getDate()}</strong>{day.toLocaleDateString('en-US',{weekday:'short'})}</div>
    </div>
    <div className="lane-headings">
      <span>Time logs <b>{manualTotal ? duration(manualTotal) : '–'}</b></span>
      <span>Your day <b data-testid="activity-day-total">{duration(total)}</b></span>
    </div>
    <div className="day-scroll" ref={scroll} onScroll={() => select(undefined)}
      onClick={e => { if (!(e.target as HTMLElement).closest('button')) select(undefined) }}>
      <div className="day-grid" style={{height}}>
        {Array.from({length:Math.ceil(height / scale)}, (_, i) =>
          <div className="hour-rule" key={i} style={{top:i*scale}}>
            <time>{clock(start + i*hourMs)}</time>
          </div>)}
        {clockChanges.map(change => {
          const seconds = Number(change.name)
          const label = clock(change.start) + ' · Windows clock moved ' +
            (seconds < 0 ? 'back ' : 'forward ') + duration(Math.abs(seconds) * 1000)
          return <time key={change.start} title={label} aria-label={label}
            className="clock-marker" style={{top:y(change.start)}}>{label}</time>
        })}
        {now >= start && now < end && <div className="now-rule" style={{top:y(now)}}/>}
        {[logs, apps].map((blocks,lane) => blocks.map(block => {
          const manual = lane === 0
          const size = Math.max(24, y(block.end) - y(block.start) - 2)
          const main = block.items[0]!
          const label = clock(block.start) + ' – ' + clock(block.end)
          function show() {
            keepOpen()
            const viewport = scroll.current!
            select({start:block.start, manual, top:Math.max(6, Math.min(
              y(block.start) - viewport.scrollTop + 12,
              viewport.clientHeight - Math.min(340, 90 + block.items.length * 34)))})
          }
          const position = {top:y(block.start),height:size}
          return <div key={lane + ':' + block.start}>
            {!manual && <button className="app-rail" style={position} aria-label={'Usage ' + label}
              onMouseEnter={show} onMouseLeave={dismissSoon}
              onFocus={show} onBlur={dismissSoon} onClick={show}>
              {block.items.slice(0, Math.max(1, Math.floor(size / 21))).map((item,i) =>
                <span key={i}>{icon(item)}</span>)}
            </button>}
            <button className={'calendar-block ' + (manual ? 'manual-block' : 'usage-block')}
              onMouseEnter={manual?undefined:show} onMouseLeave={manual?undefined:dismissSoon}
              style={position} aria-label={main.label + ' ' + label}
              onClick={() => {
                if (manual && block.items.length === 1 && main.activity?.status === 'completed') {
                  select(undefined)
                  edit(main.activity)
                } else show()
              }}>
              <span className="block-line">
                {!manual && icon(main)}
                <span className="truncate">{main.label}</span>
                {block.items.length > 1 && <small>+{block.items.length-1}</small>}
                <time>{duration(block.total)}</time>
              </span>
              {size > 45 && <span className="block-range">{label}</span>}
            </button>
          </div>
        }))}
      </div>
    </div>
    {selection && selected && <div className="day-details" role="region" aria-label="Time breakdown"
      onMouseEnter={keepOpen} onMouseLeave={dismissSoon}
      onFocus={keepOpen} onBlur={dismissSoon}
      style={{top:selection.top + 76}}>
      <header>{clock(selected.start)} – {clock(selected.end)}
        <button onClick={() => select(undefined)} aria-label="Close breakdown"><X size={14}/></button>
      </header>
      <div className="overflow-y-auto">
        {selected.items.map((item,i) => <div key={i}>
          <div className="block-line">
          {icon(item)}
          {item.icon && browsers.has(item.icon) ?
            <button aria-expanded={browser===item.icon} onMouseEnter={()=>setBrowser(item.icon)}
              onClick={()=>setBrowser(item.icon)} className="truncate hover:underline">{item.label}</button> :
          item.activity?.status === 'completed' ?
            <button className="truncate hover:underline" onClick={() => edit(item.activity!)}>{item.label}</button> :
            <span className="truncate">{item.label}</span>}
          <time>{duration(item.ms)}</time>
          </div>
          {item.icon && browser===item.icon && <div className="pl-6 pb-2">
            <Sites browser={item.icon} timeline={sites} compact/>
          </div>}
        </div>)}
      </div>
      {selected.end-selected.start-selected.total>=1000 &&
        <div className="block-line text-muted-foreground">Untracked gaps <time>{duration(selected.end-selected.start-selected.total)}</time></div>}
      <footer>Tracked time <b>{duration(selected.total)}</b></footer>
    </div>}
  </div>
}
