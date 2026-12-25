# Momentum — Architecture Decision Records (ADRs)

This register captures key architectural decisions made during **Phase 0**, their rationale, alternatives considered, and open/unresolved technical decisions that require confirmation before or during Phase 1.

---

## ADR-001: Local-First Storage with IndexedDB & Dexie.js (No Backend in Phase 1)
- **Status:** Accepted
- **Context:** Phase 1 must run in the browser, persist data across sessions on the user's SSD, work offline after initial load, and avoid mandatory servers, PostgreSQL, Prisma, authentication, or paid APIs.
- **Decision:** Use browser **IndexedDB** wrapped by **Dexie.js** as the sole persistence layer for Phase 1.
- **Alternatives Considered:**
  - *`localStorage`:* Rejected (~5MB cap, synchronous blocking I/O, no indexes).
  - *SQLite WASM (OPFS):* Rejected for Phase 1 (heavier WASM bundle, COOP/COEP header requirements on static hosts, added complexity when Dexie already meets Phase 1 needs).
- **Consequences:** Zero server maintenance and instant local reads/writes; data stays scoped to one browser origin unless exported via JSON backup.

---

## ADR-002: Repository Pattern Abstraction for Future SQLite Migration
- **Status:** Accepted
- **Context:** Phase 3 introduces a Rust + Tauri desktop application backed by SQLite.
- **Decision:** Isolate all Dexie.js queries behind TypeScript repository interfaces (`IActivityRepository`, `IFocusSessionRepository`, `ICategoryRepository`, `IGoalRepository`, `ISettingsRepository`). Use UUIDv4 string primary keys and flat relational fields.
- **Alternatives Considered:** Calling `db.activities` directly inside React hooks/components. Rejected because it tightly couples UI and analytics to IndexedDB.
- **Consequences:** Slightly more initial boilerplate in Milestone 1.2, but enables swapping to Tauri IPC / SQLite repositories in Phase 3 without rewriting domain logic or React views.

---

## ADR-003: Wall-Clock Timestamp Math for Timers
- **Status:** Accepted
- **Context:** Browser tabs throttle background `setInterval` timers to 1/minute or suspend them during sleep, causing counter-based timers to lose time.
- **Decision:** Persist UTC epoch timestamps (`startedAt`, `pauseIntervals`, `endedAt`) in IndexedDB on state changes and derive elapsed duration via `(now - startedAt) - sum(pauses)`.
- **Alternatives Considered:** Incrementing a `durationSeconds` counter in Zustand every second. Rejected due to drift and data loss on reload.
- **Consequences:** Timers stay 100% accurate across tab backgrounding, sleep, and page refreshes.

---

## ADR-004: Hybrid State Architecture (Dexie Source of Truth + Zustand UI/Timer State)
- **Status:** Accepted
- **Context:** Persisted records live in IndexedDB, while live UI state (ticking clock display, active modals, filters) requires fast synchronous updates.
- **Decision:** Keep persisted records in IndexedDB (read reactively via repository hooks) and use **Zustand** strictly for active-timer display coordination and transient UI state.
- **Alternatives Considered:** Mirroring the entire database into Zustand. Rejected because duplicating tables creates synchronization bugs.
- **Consequences:** Clear boundary between durable state and ephemeral UI state.

---

## ADR-005: Single Active Timer Invariant Across Tracker & Focus
- **Status:** Accepted (Confirmed by User)
- **Context:** Allowing both an Activity timer and a Focus Session timer to run simultaneously could double-count "Total Tracked Time" and confuse daily totals.
- **Decision:** Enforce at most one active timer (`running` or `paused`) across both Activity Tracker and Focus Sessions at any time.
- **Alternatives Considered:** Allowing concurrent timers and deduplicating overlapping intervals in analytics. Deferred as unnecessary complexity for V1.
- **Consequences:** Clean, honest time totals and simpler UI; user cannot time two overlapping tasks simultaneously in V1.

---

## ADR-006: Midnight-Crossing Session Splitting & Local `dateKey`
- **Status:** Accepted
- **Context:** Users working past `00:00` create sessions that begin on Day A and end on Day B.
- **Decision:** Index records by start `dateKey` (`YYYY-MM-DD`) and query adjacent day boundaries so pure aggregation functions split intervals cleanly at local midnight.
- **Consequences:** Accurate daily totals without distorting the stored `startedAt`/`endedAt` record.

---

## ADR-007: Confirmed Technical & Governance Decisions (Pre-M1.1)

The following decisions were confirmed after Phase 0 approval:

| ID | Topic | Confirmed Decision | Target Milestone |
| :--- | :--- | :--- | :--- |
| **DEC-1** | **Project License & Author** | **MIT License**; keep `[Copyright Holder]` placeholder until author name is confirmed | Phase 0 / Pre-push |
| **DEC-2** | **GitHub Repository & Visibility** | **Private** repository initially; prefer `momentum` (use `momentum-v2` only if `momentum` is unavailable) | When creating repo |
| **DEC-3** | **Offline Strategy** | Include **PWA / Service Worker** precaching (`vite-plugin-pwa`) so Momentum works offline after initial installation/loading | M1.7 |
| **DEC-4** | **Routing Mode** | Use **`BrowserRouter`** | M1.1 |
| **DEC-5** | **Backup Validation** | Use **Zod** for strict JSON import validation | M1.7 |
| **DEC-6** | **Active Timer Policy** | Strictly **one active timer** across Activity Tracker and Focus Sessions (`ADR-005`) | M1.4 / M1.5 |
| **DEC-7** | **Theme Scope (V1)** | **Minimalist dark theme only** (`#09090b` canvas, monochrome contrast); light mode removed for now | M1.3+ |

### Remaining Open Decisions

| ID | Decision Question | Options | Default Recommendation | Needed By |
| :--- | :--- | :--- | :--- | :--- |
| **UD-5** | **Tailwind CSS Version with shadcn/ui** | Tailwind v3.x vs. Tailwind v4.x (based on `shadcn` CLI compatibility during M1.1 bootstrap) | Use the version natively supported by `shadcn` CLI at M1.1 | M1.1 |
| **UD-6** | **Focus Session Default Behavior** | Countdown presets (25m/50m) + open-ended stopwatch vs. open-ended only | Support both countdown presets and open-ended mode | M1.5 |
