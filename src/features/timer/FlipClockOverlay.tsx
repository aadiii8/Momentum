import { useEffect, useState, type KeyboardEvent } from 'react'
import { Minimize2, Pause, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Category } from '@/domain/models'
import { cn } from '@/lib/utils'

interface FlipClockOverlayProps {
  open: boolean
  onMinimize: () => void
  modeLabel: string
  status: 'running' | 'paused'
  title: string
  onRename: (nextTitle: string) => Promise<void>
  project?: Category
  timeText: string
  onPause: () => Promise<void>
  onResume: () => Promise<void>
  onStop: () => Promise<void>
}

interface FlipUnitProps {
  value: string
  label: string
}

function FlipUnit({ value, label }: FlipUnitProps) {
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        key={value}
        className="animate-flip-tick relative flex h-28 w-24 items-center justify-center overflow-hidden rounded-[12px] border border-[#242424] bg-[#121212] sm:h-44 sm:w-36 md:h-52 md:w-44"
      >
        <span className="font-mono text-[56px] font-semibold leading-none tracking-tight tabular-nums text-[#f2f2f2] select-none sm:text-[92px] md:text-[112px]">
          {value}
        </span>
        {/* Split-flap horizontal hinge crease */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-0 top-1/2 h-[2px] -translate-y-1/2 bg-[#090909]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/[0.015]"
        />
      </div>
      <span className="text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
        {label}
      </span>
    </div>
  )
}

function splitClockParts(timeText: string): { hours: string; minutes: string; seconds: string } {
  const parts = timeText.split(':')
  if (parts.length === 3) {
    return {
      hours: (parts[0] ?? '00').padStart(2, '0'),
      minutes: (parts[1] ?? '00').padStart(2, '0'),
      seconds: (parts[2] ?? '00').padStart(2, '0'),
    }
  }
  return {
    hours: '00',
    minutes: (parts[0] ?? '00').padStart(2, '0'),
    seconds: (parts[1] ?? '00').padStart(2, '0'),
  }
}

/** Fullscreen minimalist dark Flip Clock focus mode with pause, stop, live rename, and minimize. */
export function FlipClockOverlay({
  open,
  onMinimize,
  modeLabel,
  status,
  title,
  onRename,
  project,
  timeText,
  onPause,
  onResume,
  onStop,
}: FlipClockOverlayProps) {
  const [draftTitle, setDraftTitle] = useState(title === 'Untitled' ? '' : title)

  useEffect(() => {
    setDraftTitle(title === 'Untitled' ? '' : title)
  }, [title])

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        onMinimize()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onMinimize])

  if (!open) {
    return null
  }

  const { hours, minutes, seconds } = splitClockParts(timeText)
  const showHours = hours !== '00' || timeText.split(':').length === 3

  function commitRename() {
    void onRename(draftTitle)
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.currentTarget.blur()
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen focus flip clock"
      className="fixed inset-0 z-50 flex flex-col bg-[#090909] text-foreground"
    >
      {/* Top minimal chrome */}
      <div className="flex h-14 items-center justify-between px-6">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[11px] font-semibold tracking-tight text-muted-foreground">
            momentum
          </span>
          {project ? (
            <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-border bg-[#121212] px-2.5 py-0.5 text-[11px] text-muted-foreground">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: project.color }}
                aria-hidden="true"
              />
              {project.name}
            </span>
          ) : null}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onMinimize}
          aria-label="Minimize focus mode"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          Minimize
        </Button>
      </div>

      {/* Centered Flip Clock stage */}
      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-4 pb-10">
        <div className="w-full max-w-lg text-center">
          <input
            type="text"
            aria-label="Active timer name"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitRename}
            onKeyDown={handleTitleKeyDown}
            placeholder="Untitled — click to name this session..."
            maxLength={120}
            className="w-full bg-transparent text-center text-[18px] font-medium text-foreground placeholder:text-muted-foreground/60 outline-none border-b border-transparent focus:border-border pb-1 transition-colors"
          />
          <div className="mt-2 inline-flex items-center gap-2 text-[11px] text-muted-foreground">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                status === 'running' ? 'bg-primary' : 'bg-amber-400',
              )}
              aria-hidden="true"
            />
            <span>
              {modeLabel} · {status === 'running' ? 'Running' : 'Paused'}
            </span>
          </div>
        </div>

        <div
          data-testid="flip-clock-display"
          className="flex items-center justify-center gap-3 sm:gap-5"
        >
          {showHours ? (
            <>
              <FlipUnit value={hours} label="Hours" />
              <span className="pb-6 font-mono text-[40px] text-[#3d3d3d] sm:text-[64px]">:</span>
            </>
          ) : null}
          <FlipUnit value={minutes} label="Minutes" />
          <span className="pb-6 font-mono text-[40px] text-[#3d3d3d] sm:text-[64px]">:</span>
          <FlipUnit value={seconds} label="Seconds" />
        </div>

        <div className="flex items-center gap-3 pt-2">
          {status === 'running' ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => void onPause()}
              className="min-w-[130px] gap-2"
            >
              <Pause className="h-4 w-4" />
              Pause
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              onClick={() => void onResume()}
              className="min-w-[130px] gap-2"
            >
              <Play className="h-4 w-4 fill-current" />
              Resume
            </Button>
          )}

          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={() => {
              onMinimize()
              void onStop()
            }}
            className="min-w-[130px] gap-2"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Stop
          </Button>
        </div>

        <p className="text-[11px] text-muted-foreground/60">
          Press <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> to minimize
        </p>
      </div>
    </div>
  )
}
