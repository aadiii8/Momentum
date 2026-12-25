# Momentum — System Design (High-Level Design, Phase 1)

This document defines the High-Level Design (HLD) for **Momentum Phase 1 (Web Application)**. The architecture is deliberately modular, local-first, and free of microservices or distributed complexity.

---

## 1. Architectural Principles

1. **Local-First & Offline-Capable:** Browser IndexedDB is the single source of truth for user data; zero backend APIs exist.
2. **UI Separated from Domain & Storage:** React components render state and dispatch user intents; domain services hold time-math and validation rules; repositories encapsulate Dexie queries.
3. **Resilient Wall-Clock Timing:** Timers store UTC start/pause timestamps rather than incrementing counters via `setInterval`, ensuring accuracy across tab throttling, sleep, and page reloads.
4. **Migration-Ready Persistence Seam:** Repository interfaces allow Phase 3 (Tauri + SQLite) to swap storage implementations without rewriting UI or business logic.

---

## 2. Application Architecture Diagram

```mermaid
flowchart TD
    subgraph UI["Presentation Layer (React + Tailwind + shadcn/ui)"]
        Router["React Router Shell"]
        Pages["Pages: Timer, My activity, Reports, Projects, Settings, Goals"]
        Charts["Chart Wrappers (Recharts)"]
    end

    subgraph State["Application & Domain Layer"]
        Zustand["Zustand Store (Active timer, clock, settings)"]
        Services["Domain Services (Timer Engine, Aggregations, Validators, Backup)"]
    end

    subgraph Data["Persistence Abstraction Layer"]
        RepoIfaces["Repository Interfaces (IActivityRepo, IFocusRepo, ICategoryRepo, IGoalRepo, ISettingsRepo)"]
        DexieImpl["Dexie.js Repository Implementation"]
        IDB[("Browser IndexedDB on Local SSD")]
    end

    Router --> Pages
    Pages --> Charts
    Pages --> Zustand
    Pages --> Services
    Zustand --> Services
    Services --> RepoIfaces
    RepoIfaces --> DexieImpl
    DexieImpl --> IDB
```

---

## 3. Frontend Architecture & Module Structure (Target for Phase 1)

When Phase 1 implementation begins, code will be organized into clear layers inside `src/`:
- **`app/`**: App entry, `BrowserRouter` configuration, and `RepositoryProvider` context bootstrap.
- **`features/`**: Feature-sliced UI modules (`timer`, `activity`, `reports`, `projects`, `goals`, `settings` and shared legacy slices), each containing view components and feature hooks.
- **`components/`**: Shared layout components (`AppShell`, `PwaUpdateBanner`) and reusable `shadcn/ui` primitives (`button`, `input`, `label`, `badge`, `dialog`, `select`, `status-banner`, `confirm-dialog`).
- **`domain/`**: Pure TypeScript business logic with zero React or Dexie imports:
  - `models.ts`: Core domain entities (`Category`, `Activity`, `FocusSession`, `DailyGoal`, `AppSettings`, `PauseInterval`).
  - `errors.ts`: Typed `MomentumDataError` error model for validation and persistence errors.
  - `defaults.ts`: Centralized default category seeds, color palette, goal defaults, and settings defaults.
  - `validation.ts`: Record and form validators, `dateKey` helpers, and category normalization.
  - `timer.ts`: Pure timer state machine (`idle | running | paused | completed | aborted`), wall-clock duration & pause interval math, countdown remaining & completion transitions, local midnight window splitting, `MM:SS`/`HH:MM:SS` formatting, and manual activity input validation.
  - `analytics.ts`: Pure deterministic range aggregation (`aggregateRangeAnalytics`), week/date preset calculation (`getDateRangeForPreset`), midnight-split category/classification totals, `minSessionThresholdMs` filtering, archived/missing category fallbacks, and `computeDailyGoalProgress`.
  - `backup.ts`: Zod v4 schema and cross-table integrity validators (`backupEnvelopeSchema`, `validateBackupPayload`, `parseAndValidateBackupJson`, `createBackupEnvelope`, `formatBackupFilename`).
- **`services/`**: Application orchestration layer decoupling UI/stores from repositories:
  - `timer-guards.ts`: Shared `SerializedTimerLock`, cross-table active timer check, and recovery helpers.
  - `activity-timer-service.ts`: Single-flight serialized Activity timer lifecycle (`recoverActiveState`, `start`, `pause`, `resume`, `stop`).
  - `focus-session-service.ts`: Single-flight serialized countdown Focus Session lifecycle (`start`, `pause`, `resume`, `stop`, `complete` with duplicate-write protection).
  - `backup-service.ts`: Versioned JSON export/download, pre-restore validation preview, atomic restore, and full data reset orchestration.
- **`repositories/`**: Persistence abstraction and Dexie implementation:
  - `contracts.ts` & `index.ts`: Storage-agnostic repository interfaces (`CategoryRepository`, `ActivityRepository`, `FocusSessionRepository` with `listRecent`, `DailyGoalRepository`, `SettingsRepository`, `DataManagementRepository`).
  - `dexie/database.ts`: `MomentumDatabase` schema (`momentum_db`, version 1).
  - `dexie/initialize-database.ts`: Transactional opening and idempotent default seeding (`seedDefaultsInTransaction`).
  - `dexie/dexie-errors.ts` & `dexie/shared-guards.ts`: Error mapping, category existence checks, and single-active-timer guards.
  - `dexie/*-repository.ts`: Concrete Dexie CRUD implementations including atomic `DexieDataManagementRepository`.
- **`hooks/`**: Shared hooks (`useNetworkStatus.ts` tracking `navigator.onLine` and browser `online`/`offline` events).
- **`app/`**: Top-level `ErrorBoundary.tsx`, `RepositoryContext.tsx`, and route-level `React.lazy` code-split `AppRouter.tsx` (`<Suspense>` placed inside `AppShell` around `<Outlet />`).
- **`components/layout/`**: `AppShell.tsx` (with online/offline indicator and `<PwaUpdateBanner />`), `PwaUpdateBanner.tsx` (`useRegisterSW` prompt-mode update banner).
- **`stores/`**: Zustand stores (`settings-store.ts` for settings/theme; `timer-store.ts` for unified active Activity & Focus Session state, `isTransitioning` lock, and live display clock synced on `visibilitychange`/focus).

---

## 4. Routing structure

| Route | Section | Purpose |
| --- | --- | --- |
| `/timer` | Timer | Combined Stopwatch and Focus, fullscreen Flip Clock, weekly timesheet and list |
| `/activity` | My activity | Daily timeline and manual activity editing |
| `/reports` | Reports | Date presets, custom ranges, charts, detailed history and daily goal progress |
| `/projects` | Projects | Manage projects backed by existing Category records |

Settings (`/settings`) and Goals (`/goals`) are secondary pages for preferences, data management and daily targets. The root opens Timer. Old Dashboard, Tracker, Focus, Analytics and Categories URLs redirect to their current equivalents.

Start without a title. Timer uses `Untitled` in storage and supports live renaming, including in the Flip Clock. Minimize and reopen the clock without changing timer state. Completed activities remain editable.

## 5. State Management Strategy

Momentum cleanly separates **persisted domain data** from **transient UI/tick state**:

1. **IndexedDB (via Dexie + Repositories) = Source of Truth** for completed activities, focus sessions, categories, daily goals, and settings. Reactive reads can use Dexie's `useLiveQuery` wrapped in repository hooks or repository fetch + store invalidation.
2. **Zustand Store = Ephemeral & Live-Tick Coordination**:
   - Holds the currently running/paused active timer metadata (`activeTimer: { kind, entityId, startedAt, status, pauseIntervals }`) synchronized immediately with IndexedDB on every state transition (`start`, `pause`, `resume`, `stop`).
   - Holds a lightweight UI clock tick (`nowMs`) updated on a 1-second interval only while a timer is `running`, triggering live display recalculation without mutating IndexedDB every second.
   - Holds transient UI state (selected analytics date range, active modal, search query).

---

## 6. Data Flow Diagram

```mermaid
flowchart LR
    User["User Action"] --> UI["React Component"]
    UI -->|"Intent: Start / Save / Edit"| Service["Domain Service & Validator"]
    Service -->|"Validates & Computes Timestamps"| Repo["Dexie Repository"]
    Repo -->|"Atomic Read/Write"| IDB[("IndexedDB")]
    IDB -->|"Updated Records"| Repo
    Repo -->|"Reactive Query / Result"| UI
    Service -->|"Sync Active Timer"| Zustand["Zustand Store"]
    Zustand -->|"1s Display Recalc"| UI
```

---

## 7. Timer Lifecycle & Recovery

`RepositoryProvider` hydrates the stores and mounts `TimerController` alongside the router. The controller owns the existing display clock and delegates expiry to the timer store and FocusSessionService. Route changes leave the controller mounted. See [Data flow](DATA_FLOW.md) for recovery and date boundaries.

### 7.1 Single Active Timer Invariant
To prevent conflicting metrics and accidental duplicate sessions, Momentum enforces **at most one active timer** (`running` or `paused`) across both Manual Activity Tracking and Focus Sessions at any moment. Attempting to start a new timer while one is active prompts the user to stop/save the current timer first.

### 7.2 Wall-Clock Calculation (No Drift)
- When a timer starts, `startedAt` (UTC epoch ms) is written immediately to IndexedDB (`status: 'running'`).
- When paused, a new pause interval `{ pausedAt: now, resumedAt: null }` is appended and persisted (`status: 'paused'`).
- When resumed, the open pause interval's `resumedAt` is set to `now` (`status: 'running'`).
- At any instant `T`, active duration is computed deterministically:
  $$\text{activeDurationMs} = (T - \text{startedAt}) - \sum \text{completedPauseMs} - \text{currentOpenPauseMs}$$
- If the user closes or refreshes the tab, `AppInit` queries IndexedDB for any record with `status IN ('running', 'paused')` and hydrates the Zustand timer state seamlessly.

### 7.3 Timer Lifecycle Diagram

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Running: "Start Timer (persist startedAt)"
    Running --> Paused: "Pause (record pausedAt)"
    Paused --> Running: "Resume (record resumedAt)"
    Running --> Completed: "Stop / Finish (persist endedAt & durationMs)"
    Paused --> Completed: "Stop from Pause (close pause & persist durationMs)"
    Running --> Discarded: "Cancel / Discard Short (< threshold)"
    Paused --> Discarded: "Cancel / Discard"
    Completed --> Idle
    Discarded --> Idle
```

---

## 8. Database Relationship Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ ACTIVITIES : "categorizes"
    CATEGORIES ||--o{ FOCUS_SESSIONS : "categorizes"
    SETTINGS {
        string id PK
        string theme
        number weekStartsOn
        string timeFormat
        number seededAt
        number updatedAt
    }
    CATEGORIES {
        string id PK
        string name
        string color
        string classification
        boolean isDefault
        boolean isArchived
    }
    ACTIVITIES {
        string id PK
        string title
        string categoryId FK
        number startedAt
        number endedAt
        number durationMs
        string dateKey
        string status
        string entryType
    }
    FOCUS_SESSIONS {
        string id PK
        string label
        string categoryId FK
        number startedAt
        number endedAt
        number targetDurationMs
        number activeDurationMs
        string dateKey
        string status
    }
    DAILY_GOALS {
        string id PK
        string dateKey
        number productiveTargetMs
        number focusTargetMs
        boolean isTemplate
    }
```

---

## 9. Offline Functionality

1. **Data Offline:** All reads and writes target local IndexedDB on the user's SSD. No network calls are made during normal usage.
2. **Initial Load & Reopen Offline (Implemented in M1.7):** `vite-plugin-pwa` generates a Workbox `generateSW` service worker (`registerType: 'prompt'`) and `/manifest.webmanifest` with bundled SVG/PNG icons (`icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`). Static app-shell assets are precached with `navigateFallback: '/index.html'`, `cleanupOutdatedCaches: true`, and `runtimeCaching: []` so IndexedDB remains the sole source of truth for user data. `<PwaUpdateBanner />` prompts before applying waiting service worker updates, and the top bar shows `Local` vs `Offline` status via `useNetworkStatus`.
3. **Code Splitting & Initial Load (Implemented in M1.7):** All 7 route pages are lazy-loaded via `React.lazy` + `<Suspense>` inside `AppShell`, and Vite/Rolldown splits `recharts` (`charts`), `dexie`/`zod`/`uuid` (`data`), and React/Router (`react-vendor`) into separate cacheable chunks (main shell `~102 kB` / `28.9 kB` gzip).

---

## 10. Error Handling Strategy

| Failure Scenario | Handling Strategy |
| :--- | :--- |
| **IndexedDB Disabled / Private Mode Restriction** | Detect availability on startup; display a clear non-crashing banner explaining persistence is unavailable in this browser context. |
| **Storage Quota Exceeded (`QuotaExceededError`)** | Catch in repository write wrapper; surface actionable message advising user to export backup and clear old browser site data. |
| **Corrupted or Incompatible Backup JSON** | Validate schema version, required fields, and types in memory *before* opening a Dexie write transaction; abort cleanly with field-level error summary. |
| **Unexpected React Render Error** | Wrap router outlet in a top-level `ErrorBoundary` offering a "Reload App" action and safe access to Settings/Export if needed. |
| **Invalid User Input (e.g., `endTime <= startTime`)** | Pure domain validators reject invalid states prior to persistence and display inline form feedback. |

---

## 11. Data Backup & Recovery

- **Export:** Serializes all 5 Dexie tables (`categories`, `activities`, `focusSessions`, `dailyGoals`, `settings`) into a versioned JSON envelope:
  ```json
  {
    "app": "momentum",
    "exportVersion": 1,
    "exportedAt": "2026-12-18T09:00:00.000Z",
    "data": { ... }
  }
  ```
- **Import:** Runs schema validation, summarizes record counts to the user (`"Found 120 activities, 34 focus sessions..."`), and executes an atomic Dexie `rw` transaction across all tables so an interrupted import never leaves partial/corrupt state.
- **Reset:** Requires explicit confirmation dialog, clears all tables inside a Dexie transaction, and re-runs idempotent default seeding.
