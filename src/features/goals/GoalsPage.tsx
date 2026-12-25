import { useEffect, useState, type FormEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBanner } from '@/components/ui/status-banner'
import {
  formatMinutesSummary,
  isValidDateKey,
  validateGoalMinutesInput,
} from '@/domain/validation'
import { useGoals } from '@/features/goals/useGoals'

function msToMinutesString(ms: number | undefined): string {
  if (ms === undefined) {
    return ''
  }
  return String(Math.round(ms / 60_000))
}

/** Rize-inspired Goals configuration panels for default daily targets and date overrides. */
export function GoalsPage() {
  const {
    templateGoal,
    selectedDateKey,
    loadedDateKey,
    dateOverride,
    effectiveGoal,
    isLoading,
    isSubmitting,
    error,
    successMessage,
    selectDateKey,
    saveTemplate,
    saveDateOverride,
    removeDateOverride,
  } = useGoals()

  const [templateProdMin, setTemplateProdMin] = useState(() =>
    msToMinutesString(templateGoal?.productiveTargetMs),
  )
  const [templateFocusMin, setTemplateFocusMin] = useState(() =>
    msToMinutesString(templateGoal?.focusTargetMs),
  )
  const [templateFormError, setTemplateFormError] = useState<string | null>(null)

  const [overrideProdMin, setOverrideProdMin] = useState(() =>
    msToMinutesString((dateOverride ?? templateGoal)?.productiveTargetMs),
  )
  const [overrideFocusMin, setOverrideFocusMin] = useState(() =>
    msToMinutesString((dateOverride ?? templateGoal)?.focusTargetMs),
  )
  const [overrideFormError, setOverrideFormError] = useState<string | null>(null)
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false)

  useEffect(() => {
    if (templateGoal) {
      setTemplateProdMin(msToMinutesString(templateGoal.productiveTargetMs))
      setTemplateFocusMin(msToMinutesString(templateGoal.focusTargetMs))
      setTemplateFormError(null)
    }
  }, [templateGoal])

  useEffect(() => {
    if (loadedDateKey !== selectedDateKey) {
      return
    }
    const source = dateOverride ?? templateGoal
    if (source) {
      setOverrideProdMin(msToMinutesString(source.productiveTargetMs))
      setOverrideFocusMin(msToMinutesString(source.focusTargetMs))
      setOverrideFormError(null)
    }
  }, [dateOverride, templateGoal, selectedDateKey, loadedDateKey])

  async function handleSaveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validation = validateGoalMinutesInput(templateProdMin, templateFocusMin)
    if ('error' in validation) {
      setTemplateFormError(validation.error)
      return
    }
    setTemplateFormError(null)
    await saveTemplate(validation)
  }

  async function handleSaveOverride(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isValidDateKey(selectedDateKey)) {
      setOverrideFormError('Please select a valid calendar date.')
      return
    }
    const validation = validateGoalMinutesInput(overrideProdMin, overrideFocusMin)
    if ('error' in validation) {
      setOverrideFormError(validation.error)
      return
    }
    setOverrideFormError(null)
    await saveDateOverride(selectedDateKey, validation)
  }

  async function handleConfirmRemoveOverride() {
    await removeDateOverride(selectedDateKey)
    setConfirmRemoveOpen(false)
  }

  return (
    <section className="space-y-5">
      <div className="border-b border-border pb-4">
        <h1 className="text-[16px] font-semibold tracking-tight">Goals</h1>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          Configure daily productivity and focus-time targets, plus optional date overrides.
        </p>
      </div>

      {error ? <StatusBanner variant="error" message={error} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {isLoading ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading daily goals...
        </div>
      ) : !templateGoal ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Default goal template is unavailable. Try reloading the application.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Default Daily Template</h2>
                <p className="text-[12px] text-muted-foreground">
                  Applies to every day unless a date override is set.
                </p>
              </div>
              <Badge variant="secondary">Global Default</Badge>
            </div>

            <div
              data-testid="template-summary"
              className="grid grid-cols-2 divide-x divide-border border-b border-border bg-[#0f0f12]"
            >
              <div className="px-4 py-3">
                <p className="text-[11px] text-muted-foreground">Productivity Target</p>
                <p className="mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">
                  {formatMinutesSummary(templateGoal.productiveTargetMs)}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-muted-foreground">Focus Target</p>
                <p className="mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">
                  {formatMinutesSummary(templateGoal.focusTargetMs)}
                </p>
              </div>
            </div>

            <form
              noValidate
              onSubmit={(e) => void handleSaveTemplate(e)}
              className="space-y-4 p-4"
            >
              {templateFormError ? (
                <StatusBanner variant="error" message={templateFormError} />
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="template-productive-minutes" className="text-[12px]">
                  Daily productivity target (minutes)
                </Label>
                <Input
                  id="template-productive-minutes"
                  type="number"
                  min={0}
                  max={1440}
                  step={1}
                  value={templateProdMin}
                  onChange={(e) => {
                    setTemplateProdMin(e.target.value)
                    if (templateFormError) {
                      setTemplateFormError(null)
                    }
                  }}
                />
                <p className="text-[11px] text-muted-foreground">
                  0–1440 min · Preview:{' '}
                  <span className="tabular-nums font-medium text-foreground">
                    {Number.isFinite(Number(templateProdMin)) && Number(templateProdMin) >= 0
                      ? formatMinutesSummary(Number(templateProdMin) * 60_000)
                      : '—'}
                  </span>
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="template-focus-minutes" className="text-[12px]">
                  Daily focus-time target (minutes)
                </Label>
                <Input
                  id="template-focus-minutes"
                  type="number"
                  min={0}
                  max={1440}
                  step={1}
                  value={templateFocusMin}
                  onChange={(e) => {
                    setTemplateFocusMin(e.target.value)
                    if (templateFormError) {
                      setTemplateFormError(null)
                    }
                  }}
                />
                <p className="text-[11px] text-muted-foreground">
                  0–1440 min · Preview:{' '}
                  <span className="tabular-nums font-medium text-foreground">
                    {Number.isFinite(Number(templateFocusMin)) && Number(templateFocusMin) >= 0
                      ? formatMinutesSummary(Number(templateFocusMin) * 60_000)
                      : '—'}
                  </span>
                </p>
              </div>

              <Button type="submit" size="sm" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Default Goals'}
              </Button>
            </form>
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Date-Specific Override</h2>
                <p className="text-[12px] text-muted-foreground">
                  Customize targets for a specific calendar date.
                </p>
              </div>
              <Badge variant={dateOverride ? 'default' : 'outline'}>
                {dateOverride ? 'Custom Override' : 'Using Default'}
              </Badge>
            </div>

            {effectiveGoal ? (
              <div
                data-testid="override-summary"
                className="grid grid-cols-2 divide-x divide-border border-b border-border bg-[#0f0f12]"
              >
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted-foreground">
                    Effective Productivity ({selectedDateKey})
                  </p>
                  <p className="mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">
                    {formatMinutesSummary(effectiveGoal.productiveTargetMs)}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted-foreground">
                    Effective Focus ({selectedDateKey})
                  </p>
                  <p className="mt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">
                    {formatMinutesSummary(effectiveGoal.focusTargetMs)}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="space-y-4 p-4">
              <div className="space-y-1.5">
                <Label htmlFor="goal-override-date" className="text-[12px]">
                  Target date
                </Label>
                <Input
                  id="goal-override-date"
                  type="date"
                  value={selectedDateKey}
                  onChange={(e) => selectDateKey(e.target.value)}
                />
              </div>

              <form
                noValidate
                data-loaded-date={loadedDateKey ?? ''}
                onSubmit={(e) => void handleSaveOverride(e)}
                className="space-y-4"
              >
                {overrideFormError ? (
                  <StatusBanner variant="error" message={overrideFormError} />
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="override-productive-minutes" className="text-[12px]">
                    Productivity target for {selectedDateKey} (minutes)
                  </Label>
                  <Input
                    id="override-productive-minutes"
                    type="number"
                    min={0}
                    max={1440}
                    step={1}
                    value={overrideProdMin}
                    onChange={(e) => {
                      setOverrideProdMin(e.target.value)
                      if (overrideFormError) {
                        setOverrideFormError(null)
                      }
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="override-focus-minutes" className="text-[12px]">
                    Focus-time target for {selectedDateKey} (minutes)
                  </Label>
                  <Input
                    id="override-focus-minutes"
                    type="number"
                    min={0}
                    max={1440}
                    step={1}
                    value={overrideFocusMin}
                    onChange={(e) => {
                      setOverrideFocusMin(e.target.value)
                      if (overrideFormError) {
                        setOverrideFormError(null)
                      }
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" size="sm" disabled={isSubmitting}>
                    {isSubmitting
                      ? 'Saving...'
                      : dateOverride
                        ? 'Update Date Override'
                        : 'Save Date Override'}
                  </Button>
                  {dateOverride ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={() => setConfirmRemoveOpen(true)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Revert to Default
                    </Button>
                  ) : null}
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemoveOpen}
        onOpenChange={setConfirmRemoveOpen}
        title="Remove Date Override"
        description={`Remove the custom goal override for ${selectedDateKey} and revert to your global default template?`}
        confirmLabel="Remove Override"
        isPending={isSubmitting}
        onConfirm={handleConfirmRemoveOverride}
      />
    </section>
  )
}
