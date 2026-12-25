import { useRef, useState, type ChangeEvent } from 'react'
import { formatClockTime } from '@/domain/timer'
import { useSettingsStore } from '@/stores/settings-store'
import { Download, RotateCcw, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBanner } from '@/components/ui/status-banner'
import { useDataManagement } from '@/features/settings/useDataManagement'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

/** Settings panel for local JSON backup export, validated atomic import, and full reset. */
export function DataManagementSection() {
  const timeFormat = useSettingsStore(s => s.settings?.timeFormat ?? '12h')
  const isOnline = useNetworkStatus()
  const {
    summary,
    isLoadingSummary,
    isBusy,
    pendingImport,
    error,
    successMessage,
    exportBackup,
    inspectImportFile,
    cancelPendingImport,
    confirmRestore,
    resetAllData,
  } = useDataManagement()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [resetConfirmationText, setResetConfirmationText] = useState('')

  function handleImportClick() {
    fileInputRef.current?.click()
  }

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Clear input immediately so re-selecting the same file still fires onChange.
    event.target.value = ''
    if (!file) {
      return
    }
    await inspectImportFile(file)
  }

  function handleOpenReset() {
    setResetConfirmationText('')
    setResetDialogOpen(true)
  }

  async function handleConfirmReset() {
    await resetAllData()
    setResetDialogOpen(false)
    setResetConfirmationText('')
  }

  return (
    <div className="overflow-hidden rounded-[6px] border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-[13px] font-medium">Data Management &amp; Backup</h2>
          <p className="text-[12px] text-muted-foreground">
            momentum saves your data locally.
          </p>
        </div>
        <span className="text-[11px] text-muted-foreground">
          Status: {isOnline ? 'Online (local storage)' : 'Offline (local storage)'}
        </span>
      </div>

      <div className="divide-y divide-border">
        {error ? (
          <div className="px-4 py-3">
            <StatusBanner variant="error" message={error} />
          </div>
        ) : null}
        {successMessage ? (
          <div className="px-4 py-3">
            <StatusBanner variant="success" message={successMessage} />
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 px-4 py-3 sm:grid-cols-5">
          {[
            ['Categories', summary?.categoriesCount],
            ['Activities', summary?.activitiesCount],
            ['Focus Sessions', summary?.focusSessionsCount],
            ['Daily Goals', summary?.dailyGoalsCount],
            ['Settings', summary?.settingsCount],
          ].map(([label, count]) => (
            <div key={String(label)} className="rounded-[5px] border border-border bg-[#0d0d0d] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">{label}</p>
              <p
                data-testid={`data-count-${String(label).toLowerCase().replace(/\s+/g, '-')}`}
                className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-foreground"
              >
                {isLoadingSummary ? '—' : (count ?? 0)}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium">Manual tracking backup</p>
            <p className="text-[12px] text-muted-foreground">
              Download all categories, activities, focus sessions, goals, and settings as JSON.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy || isLoadingSummary}
            onClick={() => void exportBackup()}
          >
            <Download className="h-3.5 w-3.5" />
            Save backup
          </Button>
        </div>

        <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium">Restore backup</p>
            <p className="text-[12px] text-muted-foreground">
              Validate a momentum JSON backup and preview counts before replacing local data.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              data-testid="import-backup-input"
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleFileSelected(e)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={handleImportClick}
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium text-foreground">Reset application data</p>
            <p className="text-[12px] text-muted-foreground">
              Erase manual workspace records and restore defaults. Browser imports remain separate.
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isBusy}
            onClick={handleOpenReset}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Data
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={pendingImport !== null}
        onOpenChange={(open) => {
          if (!open) {
            cancelPendingImport()
          }
        }}
        title="Replace Local Data with Backup?"
        description="Restoring this backup replaces the manual workspace on this device. Browser imports are unaffected. This action cannot be undone unless you saved a backup first."
        confirmLabel="Replace & Restore"
        confirmVariant="destructive"
        isPending={isBusy}
        onConfirm={confirmRestore}
      >
        {pendingImport ? (
          <div className="space-y-3 text-[12px]">
            <div className="rounded-[5px] border border-border bg-[#0d0d0d] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">File</span>
                <span className="truncate font-mono text-foreground">{pendingImport.filename}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Backup version</span>
                <span className="font-mono text-foreground">v{pendingImport.preview.exportVersion}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Backup date</span>
                <span className="font-mono tabular-nums text-foreground">
                  {new Date(pendingImport.preview.exportedAt).toLocaleDateString()}{' '}
                  {formatClockTime(Date.parse(pendingImport.preview.exportedAt), timeFormat)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ['Categories', pendingImport.preview.categoriesCount],
                ['Activities', pendingImport.preview.activitiesCount],
                ['Focus Sessions', pendingImport.preview.focusSessionsCount],
                ['Daily Goals', pendingImport.preview.dailyGoalsCount],
                ['Settings', pendingImport.preview.settingsCount],
              ].map(([label, count]) => (
                <div
                  key={String(label)}
                  className="flex items-center justify-between rounded-[4px] border border-border bg-card px-2.5 py-1.5"
                >
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-mono font-semibold tabular-nums">{count}</span>
                </div>
              ))}
            </div>

            {pendingImport.preview.hasActiveTimer ? (
              <p className="text-[11px] text-amber-400">
                Note: This backup includes 1 active timer that will be recovered after restore.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={resetDialogOpen}
        onOpenChange={setResetDialogOpen}
        title="Reset All Local Data?"
        description="This permanently deletes all activities, focus sessions, custom categories, goals, and preferences stored in this browser."
        confirmLabel="Erase & Reset"
        confirmVariant="destructive"
        confirmDisabled={resetConfirmationText !== 'RESET'}
        isPending={isBusy}
        onConfirm={handleConfirmReset}
      >
        <div className="space-y-1.5">
          <Label htmlFor="reset-confirmation-input" className="text-[12px]">
            Type <span className="font-mono font-semibold text-foreground">RESET</span> to confirm
          </Label>
          <Input
            id="reset-confirmation-input"
            value={resetConfirmationText}
            onChange={(e) => setResetConfirmationText(e.target.value)}
            placeholder="RESET"
            autoComplete="off"
          />
        </div>
      </ConfirmDialog>
    </div>
  )
}
