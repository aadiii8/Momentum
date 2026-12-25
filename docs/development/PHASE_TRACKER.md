# Momentum — Phase Tracker

Single status dashboard for tracking progress across phases and Phase 1 milestones.

---

## 1. Overall Phase Status

| Phase | Title | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Planning & Architecture | **Approved & Complete** | All planning, architecture, schema, ADR, and dev workflow docs finalized and approved. |
| **Phase 1** | Web Application | **Complete (V1 Released)** | All milestones M1.1–M1.7 implemented, tested (`23` test files, `81` tests), built with PWA + code splitting, and QA'd. |
| **Phase 2** | Browser Extension | M2.7 verification in progress | [Roadmap](../planning/PHASE_2_ROADMAP.md). See [release checks](../../extensions/browser/README.md#release-checks). |
| **Phase 3** | Native Desktop Engine (Rust + Tauri) | Out of Scope | Future phase. |
| **Phase 4** | AI Integration | Out of Scope | Future phase. |
| **Phase 5** | Advanced Productivity Intelligence | Out of Scope | Future phase. |

---

## Phase 2 tracking

The [extension](../../extensions/browser/README.md) records foreground domains only after opt-in. It runs separately from the web app, with an extension-only IndexedDB repository and a one-minute continuity checkpoint. M2.3 adds 60-second idle exclusion, lock handling and conservative sleep recovery. M2.4 adds Settings pairing and a separate browser import database. M2.5 adds domain mappings, exclusions, retention and deletion controls. M2.6 adds a separate Websites report with overlap and daily totals. The 61 extension tests across five files are separate from 100 web tests across 27 files. Local pairing was tested in isolated headless Brave, Chrome for Testing and Edge. Upgrade, permission prompts and physical sleep and lock checks remain open. See [design](../architecture/BROWSER_EXTENSION_DESIGN.md) and [data flow](../architecture/AUTOMATIC_TRACKING_DATA_FLOW.md).

## 2. Phase 0 Deliverables Checklist

- [x] Workspace & project root selected and confirmed (`./Momentum`)
- [x] Documentation directory structure created (`docs/planning`, `docs/architecture`, `docs/decisions`, `docs/development`)
- [x] `PROJECT_OVERVIEW.md` completed
- [x] `PRD.md` completed
- [x] `FEATURE_SCOPE.md` finalized (Must / Should / Could)
- [x] `DEVELOPMENT_ROADMAP.md` completed
- [x] `TECH_STACK.md` evaluated and documented
- [x] `SYSTEM_DESIGN.md` (HLD + 4 Mermaid diagrams) completed
- [x] `DATABASE_DESIGN.md` (Dexie.js schema + SQLite migration readiness) completed
- [x] `DATA_FLOW.md` completed
- [x] `ARCHITECTURE_DECISIONS.md` (ADRs + Unresolved Decisions) completed
- [x] `CODING_STANDARDS.md` completed
- [x] `GIT_WORKFLOW.md` completed (including `momentum-v2` instructions)
- [x] Root files created (`.gitignore`, `README.md`, `LICENSE`)
- [x] Zero application code written in Phase 0

---

## 3. Phase 1 Milestone Tracker

| Milestone | Title | Status |
| :--- | :--- | :--- |
| **M1.1** | Project Bootstrap & Design System Shell | **Completed** |
| **M1.2** | IndexedDB Data Layer, Repositories & Default Seeding | **Completed** |
| **M1.3** | Categories, Goals Configuration & Settings Foundation | **Completed** |
| **M1.4** | Manual Activity Tracking & Live Timer Engine | **Completed** |
| **M1.5** | Focus Sessions & Pause/Resume Lifecycle | **Completed** |
| **M1.6** | Dashboard & Analytics Visualization | **Completed** |
| **M1.7** | Data Backup (Export/Import), Offline Hardening & Release QA | **Completed** |

## Phase 1 maintenance

| Route | Section | Purpose |
| --- | --- | --- |
| `/timer` | Timer | Combined Stopwatch and Focus, fullscreen Flip Clock, weekly timesheet and list |
| `/activity` | My activity | Daily timeline and manual activity editing |
| `/reports` | Reports | Date presets, custom ranges, charts, detailed history and daily goal progress |
| `/projects` | Projects | Manage projects backed by existing Category records |

Settings (`/settings`) and Goals (`/goals`) are secondary pages for preferences, data management and daily targets. The root opens Timer. Old Dashboard, Tracker, Focus, Analytics and Categories URLs redirect to their current equivalents.

Start without a title. Timer uses `Untitled` in storage and supports live renaming, including in the Flip Clock. Minimize and reopen the clock without changing timer state. Completed activities remain editable.

Regression coverage includes focus expiry across navigation, suspended and overdue sessions, project edits, daily and weekly slices, Reports and 24/48/72-hour activities. Run `npm run typecheck`, `npm run test:run` and `npm run build` in order. Database schema and JSON export remain at version 1.
