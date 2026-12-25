import { desktop } from '@/services/desktop'
import { Account } from './Account'
import { DesktopSettings } from '@/features/desktop/DesktopSettings'
import { TrackingControls } from '@/features/desktop/AutomaticUsage'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBanner } from '@/components/ui/status-banner'
import type { TimeFormat, WeekStartDay } from '@/domain/models'
import { validateDurationSettingsInput } from '@/domain/validation'
import { DataManagementSection } from '@/features/settings/DataManagementSection'
import { BrowserConnection } from './BrowserConnection'
import { useSettings } from '@/features/settings/useSettings'
import { cn } from '@/lib/utils'

/** Rize-inspired Settings panels for calendar formatting and default timer thresholds. */
export function SettingsPage() {
  const { settings, isLoading, isSaving, error, successMessage, updatePreference } = useSettings()

  const [defaultFocusMinutes, setDefaultFocusMinutes] = useState(() =>
    settings ? String(Math.round(settings.defaultFocusDurationMs / 60_000)) : '',
  )
  const [minThresholdSeconds, setMinThresholdSeconds] = useState(() =>
    settings ? String(Math.round(settings.minSessionThresholdMs / 1_000)) : '',
  )
  const [durationError, setDurationError] = useState<string | null>(null)

  useEffect(() => {
    if (settings) {
      setDefaultFocusMinutes(String(Math.round(settings.defaultFocusDurationMs / 60_000)))
      setMinThresholdSeconds(String(Math.round(settings.minSessionThresholdMs / 1_000)))
      setDurationError(null)
    }
  }, [settings])

  async function handleTimeFormatChange(timeFormat: TimeFormat) {
    if (!settings || settings.timeFormat === timeFormat) {
      return
    }
    await updatePreference({ timeFormat }, `Time format set to ${timeFormat}.`)
  }

  async function handleWeekStartChange(weekStartsOn: WeekStartDay) {
    if (!settings || settings.weekStartsOn === weekStartsOn) {
      return
    }
    await updatePreference(
      { weekStartsOn },
      `Week start day set to ${weekStartsOn === 1 ? 'Monday' : 'Sunday'}.`,
    )
  }

  async function handleSaveDurationDefaults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateDurationSettingsInput(defaultFocusMinutes, minThresholdSeconds)
    if ('error' in validation) {
      setDurationError(validation.error)
      return
    }
    setDurationError(null)
    await updatePreference(validation, 'Timer defaults updated.')
  }

  return (
    <section className="space-y-5">
      <div className="border-b border-border pb-4">
        <h1 className="text-[16px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          Configure time formatting, calendar start day, and default timer thresholds.
        </p>
      </div>

      {desktop && <Account/>}
      {error ? <StatusBanner variant="error" message={error} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {isLoading || !settings ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading settings...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-[13px] font-medium">Time &amp; Calendar</h2>
              <p className="text-[12px] text-muted-foreground">
                Control how timestamps and weekly periods appear across the workspace.
              </p>
            </div>

            <div className="divide-y divide-border">
              <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label className="text-[13px] font-medium">Time format</Label>
                  <p className="text-[12px] text-muted-foreground">
                    Display timestamps in 24-hour or 12-hour clock.
                  </p>
                </div>
                <div
                  className="inline-flex rounded-[6px] border border-border bg-[#0d0d0d] p-0.5"
                  role="group"
                  aria-label="Time format"
                >
                  <button
                    type="button"
                    disabled={isSaving}
                    aria-pressed={settings.timeFormat === '24h'}
                    onClick={() => void handleTimeFormatChange('24h')}
                    className={cn(
                      'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50',
                      settings.timeFormat === '24h'
                        ? 'bg-[#242424] text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    24-hour (14:30)
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    aria-pressed={settings.timeFormat === '12h'}
                    onClick={() => void handleTimeFormatChange('12h')}
                    className={cn(
                      'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50',
                      settings.timeFormat === '12h'
                        ? 'bg-[#242424] text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    12-hour (2:30 PM)
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label className="text-[13px] font-medium">Week starts on</Label>
                  <p className="text-[12px] text-muted-foreground">
                    First day of the week for upcoming weekly analytics.
                  </p>
                </div>
                <div
                  className="inline-flex rounded-[6px] border border-border bg-[#0d0d0d] p-0.5"
                  role="group"
                  aria-label="Week start day"
                >
                  <button
                    type="button"
                    disabled={isSaving}
                    aria-pressed={settings.weekStartsOn === 1}
                    onClick={() => void handleWeekStartChange(1)}
                    className={cn(
                      'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50',
                      settings.weekStartsOn === 1
                        ? 'bg-[#242424] text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Monday
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    aria-pressed={settings.weekStartsOn === 0}
                    onClick={() => void handleWeekStartChange(0)}
                    className={cn(
                      'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50',
                      settings.weekStartsOn === 0
                        ? 'bg-[#242424] text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Sunday
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-[13px] font-medium">Timer Defaults</h2>
              <p className="text-[12px] text-muted-foreground">
                Set default focus session length and minimum recorded session threshold.
              </p>
            </div>

            <form
              noValidate
              onSubmit={(e) => void handleSaveDurationDefaults(e)}
              className="space-y-4 p-4"
            >
              {durationError ? <StatusBanner variant="error" message={durationError} /> : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="default-focus-duration-input" className="text-[12px]">
                    Default focus duration (minutes)
                  </Label>
                  <Input
                    id="default-focus-duration-input"
                    type="number"
                    min={1}
                    max={240}
                    step={1}
                    value={defaultFocusMinutes}
                    onChange={(e) => {
                      setDefaultFocusMinutes(e.target.value)
                      if (durationError) {
                        setDurationError(null)
                      }
                    }}
                  />
                  <p className="text-[11px] text-muted-foreground">Range: 1–240 minutes.</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="min-session-threshold-input" className="text-[12px]">
                    Minimum session threshold (seconds)
                  </Label>
                  <Input
                    id="min-session-threshold-input"
                    type="number"
                    min={0}
                    max={300}
                    step={1}
                    value={minThresholdSeconds}
                    onChange={(e) => {
                      setMinThresholdSeconds(e.target.value)
                      if (durationError) {
                        setDurationError(null)
                      }
                    }}
                  />
                  <p className="text-[11px] text-muted-foreground">Range: 0–300 seconds.</p>
                </div>
              </div>

              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save Timer Defaults'}
              </Button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-border bg-card px-4 py-3">
            <div>
              <h2 className="text-[13px] font-medium">Daily Goals</h2>
              <p className="text-[12px] text-muted-foreground">
                Configure global productivity and focus targets or date-specific overrides.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/goals">Manage Goals</Link>
            </Button>
          </div>

          {!desktop && <BrowserConnection />}
          {desktop && <><TrackingControls /><DesktopSettings /></>}
          <DataManagementSection />
        </div>
      )}
    </section>
  )
}
