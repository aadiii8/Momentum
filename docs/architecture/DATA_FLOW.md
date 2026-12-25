# Momentum — Data Flow Specification (Phase 1)

This document traces end-to-end data flows across UI components, Zustand state, pure domain services, repository abstractions, and IndexedDB (Dexie.js).

---

## 1. End-to-End Flow Principles

- **Unidirectional Persistence Flow:** UI events invoke Domain/Service methods -> Domain validates and computes timestamps/durations -> Repository executes transactional Dexie writes -> UI updates reactively from storage and Zustand.
- **No Raw Database Calls in Components:** React components never call Dexie directly or compute persistence-critical math inline.

---

## 2. Timer lifecycle

```mermaid
flowchart LR
    UI["Timer or Flip Clock"] --> Store["Zustand timer store"]
    Controller["TimerController"] -->|deadline reached| Store
    Store --> Service["ActivityTimerService or FocusSessionService"]
    Service --> Domain["Pure transitions and pause calculations"]
    Service --> Repo["Transactional repositories"]
    Repo --> DB[("IndexedDB")]
    DB -->|hydrate on startup| Store
```

The Timer page maps blank input to `Untitled`. Renames update the same record. Stopwatch and Focus share the single-active guard, including while paused. The fullscreen Flip Clock delegates to the same controls. Minimizing it leaves the record unchanged.

## 3. Manual entries and projects

Timer and My activity validate manual entries and save through activity repositories. Projects uses the Category model and existing foreign keys. Settings links to Goals. A date override takes precedence over the default goal template.

## 4. Date ranges

My activity requests one local day, Timer requests a week and Reports requests the selected range. Both timer repositories scan the dateKey index through the last requested date. Earlier starts qualify only when their end or live time exceeds the first midnight. The v1 schema has no end index, so older records require inspection. Each matching record is returned once.

The domain intersects each interval with local midnight boundaries and subtracts only pauses inside the intersection. Reports applies the session threshold to full active duration before splitting. Detailed durations and weekly list durations are clipped to the selected range. Original records stay intact.

## 5. Flow 4: JSON Export, Validated Restore & Reset (Implemented in M1.7)

### Export Flow
`DataManagementSection` -> `useDataManagement.exportBackup()` -> `exportMomentumBackup()` -> `DexieDataManagementRepository.exportAll()` reads all 5 Dexie stores in a single `readonly` transaction -> wraps in versioned envelope `{ app: "momentum", exportVersion: 1, exportedAt, data }` -> `triggerJsonDownload()` downloads `momentum-backup-YYYY-MM-DD.json`.

### Import Flow
`File Input` -> `inspectMomentumBackup(text)` -> `parseAndValidateBackupJson()` (`src/domain/backup.ts`):
- Rejects malformed JSON, wrong `app` identifier, unsupported `exportVersion`, invalid types/enums/dates, out-of-bounds pause intervals, unclosed pauses on finished records, duplicate primary keys across all 5 tables, duplicate normalized category names, inconsistent `nameNormalized`, missing `categoryId` references, zero active categories, multiple active timers across both timer tables, and missing required `app-settings` or `default` goal template.
- Displays a `ConfirmDialog` preview summary (filename, version, export timestamp, record counts, active timer notice) with destructive replacement warning.
- Upon confirmation -> `DexieDataManagementRepository.replaceAll()` re-validates defensively and runs inside a single Dexie `rw` transaction (`clear()` + `bulkAdd()` across all 5 tables) so any failure rolls back atomically with zero mutation to existing data.
- Re-hydrates `useSettingsStore` and `useTimerStore` and refreshes store counts.

### Reset Flow
`Reset Data` -> `ConfirmDialog` requiring exact `"RESET"` confirmation text -> `DexieDataManagementRepository.resetAll()` atomically clears all 5 tables and executes `seedDefaultsInTransaction()` -> re-hydrates `useSettingsStore` and `useTimerStore` and refreshes store counts.

---

## 6. Recovery and refresh

RepositoryProvider mounts TimerController after hydration. The shared clock ticks in memory while running and resynchronizes on visibility, focus and pageshow. A suspended or closed app catches up when execution resumes or the app reloads. Completion uses start plus target plus closed pauses. The store blocks concurrent transitions and the Dexie transaction checks the running status before writing. Mounted views refresh on completion without polling storage each second.

## 7. Flow 6: Settings & Dark-Only Theme Enforcement

- Momentum enforces a minimalist dark theme (`#0b0b0d` canvas, `#121215` panels, `#1f1f25` borders, `#7b6cf6` accent, `color-scheme: dark`) directly in `index.html` and `src/index.css` for zero flash, while keeping `settings.theme = 'dark'` in IndexedDB for schema compatibility. Other preferences (`timeFormat`, `weekStartsOn`, `defaultFocusDurationMs`, `minSessionThresholdMs`) persist immediately via `SettingsRepository`.
