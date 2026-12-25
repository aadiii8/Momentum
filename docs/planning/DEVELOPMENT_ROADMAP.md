# Momentum — Development Roadmap

> Historical planning scope. See [current Phase 1 status](../development/PHASE_TRACKER.md) for shipped navigation, timer behavior and verification.

This roadmap outlines Momentum's long-term progression from Phase 0 through Phase 5, followed by a detailed milestone plan for **Phase 1 (Web Application)**.

> Phase 1 is complete. See the [Phase 2 roadmap](PHASE_2_ROADMAP.md) for current extension scope.

---

## 1. Multi-Phase Platform Roadmap

| Phase | Scope | Key Outcomes |
| :--- | :--- | :--- |
| **Phase 0: Planning & Architecture** *(Current)* | Project initialization, PRD, feature scope, HLD, Dexie schema, ADRs, Git workflow, coding standards | Complete blueprint and clean repo structure (`./Momentum`) with zero premature code |
| **Phase 1: Web Application** *(Next)* | Local-first React + TypeScript + IndexedDB productivity tracker | Manual activity tracking, focus sessions, categories, daily goals, dashboard, analytics, JSON backup/restore |
| **Phase 2: Browser Extension** | Chromium browsers only | M2.6 website reporting implemented. Release verification pending. |
| **Phase 3: Desktop Application (Rust + Tauri)** | Native cross-platform desktop tracking engine + local SQLite storage | OS-level active app/window tracking, system idle detection, IndexedDB-to-SQLite migration |
| **Phase 4: AI Integration** | Intelligent classification & reflection layer | Automated activity categorization, natural-language daily/weekly digests, habit pattern insights |
| **Phase 5: Advanced Intelligence** | Deep behavioral & workflow analytics | Multitasking/split-screen detection, deep-work scoring, burnout & schedule recommendations |

---

## 2. Phase 1 Detailed Milestones (Web Application)

Phase 1 is broken into **7 sequential milestones** so every increment is testable, verifiable, and shippable.

---

### Milestone 1.1: Project Bootstrap & Design System Shell
- **Objective:** Initialize the Vite + React + TypeScript workspace, configure styling/testing tooling, and establish the minimal dark-first application shell and navigation routes.
- **Features:**
  - Vite + React + TypeScript (`strict: true`) setup.
  - Tailwind CSS + shadcn/ui base primitives + dark/light theme tokens.
  - React Router layout shell (Sidebar/Topbar navigation for Dashboard, Tracker, Focus, Analytics, Goals & Categories, Settings).
  - Vitest + React Testing Library test harness verification.
- **Dependencies:** Phase 0 approval.
- **Expected Output:** Buildable, linted, empty shell application with working navigation, theme toggle preview, and a passing smoke test.
- **Acceptance Criteria:**
  - `npm run build`, `npm run typecheck`, and `npm test` succeed with zero errors.
  - Dark mode is active by default with zero unstyled flash; layout adapts cleanly on desktop and mobile widths.
  - All routes render cleanly without console errors.

---

### Milestone 1.2: IndexedDB Data Layer, Repositories & Default Seeding
- **Objective:** Implement the Dexie.js database schema, TypeScript domain models, repository interfaces (SQLite-migration-ready), and first-run default seeding.
- **Features:**
  - Dexie database definition for `activities`, `categories`, `focusSessions`, `dailyGoals`, and `settings`.
  - Repository abstraction layer isolating Dexie queries from UI components.
  - First-launch idempotent seeding of default categories (`Work`, `Learning`, `Coding`, `Entertainment`, `Social`, `Personal`), default `Settings`, and default `DailyGoals`.
  - Domain utilities for UTC timestamps, local `dateKey` (`YYYY-MM-DD`) formatting, and duration calculations.
- **Dependencies:** Milestone 1.1.
- **Expected Output:** Tested persistence layer and domain helpers verified in Vitest using `fake-indexeddb`.
- **Acceptance Criteria:**
  - Schema creates cleanly in IndexedDB; repeated initializations do not duplicate seeded categories.
  - Unit tests verify CRUD operations, timestamp validation, and local date-key bucketing across day boundaries.
  - Zero UI components import Dexie directly (all persistence goes through repository/service modules).

---

### Milestone 1.3: Categories, Goals Configuration & Settings Foundation
- **Objective:** Build user-facing management screens for Categories, Daily Goals, and core Settings (theme, week start, time format).
- **Features:**
  - Category list, create/edit modal, productivity classification (`productive` / `neutral` / `break`), and safe delete/reassignment flow.
  - Daily productivity target & daily focus-time goal configuration UI.
  - Theme selection (Dark/Light) and locale preferences (`weekStartsOn`, `timeFormat`) persisted via `Settings`.
- **Dependencies:** Milestone 1.2.
- **Expected Output:** Functional Categories, Goals, and Settings pages wired to IndexedDB.
- **Acceptance Criteria:**
  - Custom categories persist across page reloads and enforce non-empty unique names.
  - Deleting a category with existing records prompts reassignment (or blocks orphan references).
  - Theme and goal changes persist immediately and survive browser restarts.

---

### Milestone 1.4: Manual Activity Tracking & Live Timer Engine
- **Objective:** Implement the resilient wall-clock timer engine (Zustand + persisted active state) and complete manual activity CRUD.
- **Features:**
  - Start/stop live activity timer with category and task title.
  - Single-active-timer guard preventing simultaneous conflicting active timers.
  - Timer recovery on page reload using stored `startedAt` / pause segments.
  - Manual activity creation (past entries), editing (title, category, start/end times, notes), and deletion.
  - Search/filter by category and keyword on the activity list.
- **Dependencies:** Milestone 1.3.
- **Expected Output:** Complete Tracker view where users can track live activities or manage historical logs.
- **Acceptance Criteria:**
  - Reloading the browser mid-timer preserves accurate elapsed duration calculated from wall-clock timestamps.
  - Editing timestamps recalculates `durationMs` cleanly and rejects invalid ranges (`endTime <= startTime`).
  - Unit and component tests cover timer state transitions, reload recovery, and edit validation.

---

### Milestone 1.5: Focus Sessions & Pause/Resume Lifecycle
- **Objective:** Deliver dedicated Focus Sessions with pause/resume interval accounting, countdown/open-ended modes, session history, and focus statistics.
- **Features:**
  - Start Focus Session (target duration preset or open-ended stopwatch, linked category & optional goal label).
  - Pause and resume without counting paused gaps toward `activeDurationMs`.
  - Stop/complete session and persist full session record + pause segments.
  - Focus Session history view and summary stats (today's focus time, completed count, average length).
- **Dependencies:** Milestone 1.4 (shares active-timer lock and wall-clock engine).
- **Expected Output:** Dedicated Focus page with clean distraction-free timer UI and persisted session history.
- **Acceptance Criteria:**
  - Pausing for 30 seconds and resuming results in 0 seconds added to active focus duration.
  - Starting a Focus Session while an Activity timer is active warns the user or prompts to stop the existing timer first (never creates duplicate active sessions).
  - Session history and focus stats update immediately upon completion.

---

### Milestone 1.6: Dashboard & Analytics Visualization
- **Objective:** Build the Dashboard overview and comprehensive Daily/Weekly Analytics views powered by unified aggregation services and Recharts.
- **Features:**
  - Dashboard KPIs: Total tracked time, Productive time, Break time, Focus time, and Daily Goal progress indicators.
  - Weekly overview bar chart and category distribution chart on Dashboard.
  - Analytics page: Daily report selector, Weekly report selector, Category-wise breakdown table & chart, and unified Activity + Focus Session chronological history.
  - Midnight-spanning session splitting so late-night sessions attribute accurately to each calendar day.
- **Dependencies:** Milestone 1.4, Milestone 1.5.
- **Expected Output:** High-craft, accurate Dashboard and Analytics views reflecting real user data.
- **Acceptance Criteria:**
  - Pure aggregation functions have 100% unit test coverage for edge cases (empty days, paused sessions, midnight-crossing sessions, productive vs. break classification).
  - Empty states guide new users clearly before any records exist.
  - Charts resize cleanly across desktop and tablet/mobile viewports.

---

### Milestone 1.7: Data Backup (Export/Import), Offline Hardening & Release QA
- **Objective:** Complete Settings data portability, offline readiness, error boundaries, and end-to-end verification for Phase 1 release.
- **Features:**
  - Versioned JSON Export (downloads complete snapshot of all stores with metadata/checksum/version).
  - JSON Import with strict structural validation, preview summary, and atomic Dexie transaction restore.
  - Application Data Reset with explicit confirmation modal.
  - Global React Error Boundary + IndexedDB unavailability / quota warning banner.
  - Optional static asset caching / PWA manifest for seamless offline reload (pending ADR confirmation).
- **Dependencies:** Milestone 1.6.
- **Expected Output:** Production-ready Phase 1 Web Application build (`dist/`) ready for static hosting and verified against all PRD success criteria.
- **Acceptance Criteria:**
  - Export -> Reset -> Import round-trip restores identical record counts and totals.
  - Malformed or incompatible JSON imports fail safely with a clear error message and leave existing data untouched.
  - Full test suite, typecheck, linter, and production Vite build pass cleanly.
