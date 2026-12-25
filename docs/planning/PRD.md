# Momentum — Product Requirements Document (PRD)

> Historical planning scope. See [current Phase 1 status](../development/PHASE_TRACKER.md) for shipped navigation, timer behavior and verification.

**Version:** 1.0 (Phase 0 Baseline)  
**Target Release:** V1 — Phase 1 Web Application  
**Last Updated:** 2026-12-18

---

## 1. Problem Statement

Knowledge workers, students, and developers frequently end their day unsure where their hours actually went. Existing time trackers often suffer from one or more of the following drawbacks:
- **Privacy trade-offs:** Requiring cloud accounts and uploading personal activity logs to third-party servers.
- **Subscription lock-in:** Gating basic analytics, exports, or history behind monthly fees.
- **Visual clutter:** Overwhelming dashboards packed with team billing, invoicing, or social features irrelevant to individual focus.
- **Fragile offline support:** Becoming unusable without an active internet connection.

Meanwhile, full OS-level automated tracking requires native desktop permissions and background daemons. Users need an immediate, zero-friction, privacy-preserving foundation they can open in a browser today to log activities, run structured focus sessions, set daily targets, and inspect honest analytics—while keeping their data structured for future desktop and browser-extension automation.

---

## 2. Product Vision

Build a fast, minimal, local-first productivity and time-tracking platform that starts as a reliable web application (**V1**) and evolves modularly into a browser-integrated (**V2**) and native desktop (**V3**) screen-time intelligence suite (**V4–V5**), while always keeping the user in complete control of their data.

---

## 3. Target Users

1. **Software Developers & Engineers:** Want to track coding vs. learning vs. meeting/break time and protect uninterrupted focus blocks.
2. **Students & Self-Learners:** Want to set daily study targets, run focus timers, and review weekly consistency.
3. **Freelancers & Solo Knowledge Workers:** Need a lightweight personal log of daily work without enterprise project-management overhead.
4. **Privacy-Conscious Individuals:** Prefer local SSD storage over cloud accounts and want portable JSON backups.

---

## 4. Main Objectives (V1 Web Application)

1. **Zero-Friction Tracking:** Start, pause, resume, or log an activity or focus session within two clicks.
2. **100% Local Persistence:** Store all records in browser-managed IndexedDB on the user's device; zero mandatory servers or accounts.
3. **Honest Daily & Weekly Visibility:** Provide immediate clarity on total tracked time, productive vs. break time, category splits, and goal completion.
4. **Resilient Timing:** Ensure running timers remain accurate across tab throttling, browser reloads, and device sleep using timestamp math.
5. **Data Ownership:** Allow full JSON export, validated backup import, and complete local reset at any time.

---

## 5. Core Use Cases

### UC-1: Run a Live Focus Session
A user opens Momentum, selects a category (e.g., *Coding*), optionally enters a task title, and starts a Focus Session. They pause for a short break, resume, and stop when finished. Even if they refresh the browser tab mid-session, the active timer restores seamlessly with accurate elapsed time.

### UC-2: Track & Manage Manual Activities
A user starts a general activity timer while researching a topic, or manually adds a past 45-minute *Learning* block they completed earlier in the day. Later, they edit the activity's category or duration, or delete an accidental entry.

### UC-3: Monitor Daily Goals & Dashboard Overview
Throughout the day, the user checks the Dashboard to see total tracked time, productive time vs. break time, progress toward their daily productivity/focus target, and a 7-day trend chart.

### UC-4: Review Category & Time Distribution Analytics
At the end of the week, the user opens Analytics to inspect daily and weekly reports, see which categories consumed the most time, and browse or filter their chronological activity history.

### UC-5: Back Up & Restore Local Data
Before switching browsers or clearing browser data, the user exports a timestamped JSON backup from Settings. Later, they import that backup on a fresh browser profile and verify all categories, activities, sessions, goals, and preferences are restored.

---

## 6. Functional Requirements (V1: Web Application)

### FR-1: Dashboard
- Display today's total tracked time, productive time, and break time.
- Display a daily overview and a weekly (7-day) overview.
- Render clear productivity charts (e.g., daily time trend, productive vs. break split, category breakdown).
- Surface active timer status and daily goal progress at a glance.

### FR-2: Manual Activity Tracking
- Start and stop a live activity timer with optional title, notes, and category.
- Create manual historical activity entries with start/end time or explicit duration.
- Edit existing activity details (title, category, timestamps/duration, notes).
- Delete activities with confirmation or undo protection.
- Prevent invalid time ranges (e.g., end time earlier than start time, negative duration).

### FR-3: Focus Sessions
- Start a dedicated Focus Session (with optional target duration or open-ended mode, and linked category/task label).
- Pause and resume an active focus session while excluding paused intervals from active focus duration.
- Stop and save a session into session history.
- View focus session history and aggregate focus duration statistics (e.g., completed sessions, total focus time, average session length).
- Persist active session state so page reloads do not lose in-progress timers.

### FR-4: Categories
- Provide built-in default categories on first launch: **Work**, **Learning**, **Coding**, **Entertainment**, **Social**, **Personal**.
- Each category carries a productivity classification (`productive`, `neutral`, or `break`) and visual color token so Dashboard and Analytics can compute productive vs. break time consistently.
- Allow creating, editing, and deleting custom categories (with safe handling/reassignment if a category already has logged records).

### FR-5: Goals
- Configure daily productivity targets (e.g., target productive hours per day) and daily focus-time goals.
- Display real-time progress indicators against today's targets on the Dashboard and Goals views.
- Support updating targets without corrupting historical goal evaluations where date-scoped snapshots apply.

### FR-6: Analytics
- Provide daily reports and weekly reports with date navigation.
- Show category-wise time breakdown (durations and percentages).
- Show searchable/filterable activity and session history.
- Show time distribution visualizations (e.g., by category and across days of the week).

### FR-7: Settings & Data Management
- Theme selection: Dark Mode (default) and Light Mode.
- Export all application data as a versioned, human-readable JSON backup file.
- Import a JSON backup file with schema validation and clear user feedback before replacing/restoring local data.
- Reset application data (clear all records and restore default seed state) behind explicit destructive confirmation.

---

## 7. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Performance** | Initial app shell interactive in < 1.5s on typical broadband/localhost; UI actions (start/stop timer, filter history) respond in < 50ms. |
| **Offline Capability** | Full application functionality works offline after initial asset load (subject to browser cache/storage rules). |
| **Reliability** | Timer accuracy must not depend on `setInterval` tick counts; duration is derived from UTC wall-clock timestamps. |
| **Usability & Accessibility** | Keyboard-navigable core flows, WCAG AA contrast on text/controls, `tabular-nums` on timers, clear empty and error states. |
| **Maintainability** | Strict TypeScript, modular feature separation, business logic decoupled from UI, repository layer ready for future SQLite migration. |
| **Browser Support** | Modern evergreen desktop and mobile browsers (Chromium, Firefox, Safari) with IndexedDB enabled. |

---

## 8. Privacy Requirements

1. **Local-Only Data Residency:** All user activities, focus sessions, goals, categories, and settings remain strictly in local browser IndexedDB storage on the user's SSD.
2. **Zero Telemetry:** No analytics trackers, error-reporting beacons, or third-party tracking scripts.
3. **No Authentication / No Cloud Upload:** Users never create an account or transmit personal productivity records over the network.
4. **User-Controlled Lifecycle:** Users can inspect, export, and permanently wipe all stored data at any time.

---

## 9. Technical Constraints

1. **Browser Sandbox Limitation:** As a web application, Phase 1 **cannot** automatically monitor OS applications, background browser tabs, idle mouse/keyboard state across the OS, or system-wide screen time. All Phase 1 tracking is explicit/manual or user-initiated timer tracking.
2. **Browser Storage Behavior:** IndexedDB data is scoped per origin (`protocol + domain + port`). Clearing browser site data removes local records unless the user has exported a JSON backup. Private/incognito sessions may discard data when closed.
3. **Storage Quotas:** While personal text/time-log records are tiny (kilobytes to a few megabytes per year), the app must gracefully handle `QuotaExceededError` or disabled IndexedDB environments.
4. **No Server / Paid Dependencies:** No PostgreSQL, Prisma, remote APIs, or paid services in Phase 1.

---

## 10. Out-of-Scope Features (Phased Roadmap Separation)

The following capabilities belong to **future phases** and are explicitly **out of scope** for V1 (Phase 1):

| Capability | Target Phase | Reason Deferred from V1 |
| :--- | :--- | :--- |
| Automatic website & active-tab tracking | **Future: Phase 2 (Browser Extension)** | Requires WebExtension `tabs` / `idle` permissions unavailable to standard web pages. |
| Automatic OS app, window & split-screen tracking | **Future: Phase 3 (Desktop Tracking — Rust + Tauri)** | Requires native OS accessibility/window APIs and background daemon capabilities. |
| Native SQLite storage engine | **Future: Phase 3 (Desktop Tracking)** | Browser environment uses IndexedDB; Phase 1 uses a repository abstraction to ease migration. |
| AI productivity insights, auto-tagging, smart coaching | **Future: Phase 4 (AI Integration)** | Requires model runtime/API design and historical dataset maturity. |
| Predictive scheduling & multitasking intelligence | **Future: Phase 5 (Advanced Intelligence)** | Depends on multi-source telemetry from Phases 2–4. |
| Cloud sync, multi-device accounts, team workspaces | Out of V1–V3 local-first scope | Violates zero-backend constraint for Phase 1. |

---

## 11. Success Criteria for Phase 1

Phase 1 will be considered complete and successful when:
1. A user can create categories, set daily goals, run/pause/stop focus sessions, and log/edit/delete manual activities entirely offline.
2. Active timers survive page refreshes without losing elapsed time or creating duplicate sessions.
3. Dashboard and Analytics accurately reflect productive time, break time, category breakdowns, and goal progress across days and weeks.
4. Exporting and re-importing a JSON backup reproduces 100% of user data cleanly.
5. Automated unit and component tests (Vitest + React Testing Library) pass for core domain logic (timer math, date bucketing, storage operations, backup validation).
6. Zero backend calls, zero authentication prompts, and zero future-phase stub clutter exist in the V1 release.
