# Momentum — Database Design (IndexedDB via Dexie.js)

This document specifies the Phase 1 local database schema for **IndexedDB** managed through **Dexie.js**, along with consistency invariants and Phase 3 **SQLite migration** considerations.

> **Phase 0 Rule:** No Dexie implementation code is created in Phase 0. This file serves as the canonical schema blueprint for Milestone 1.2.

---

## 1. Database Overview

- **Database Name:** `momentum_db`
- **Schema Version:** `1`
- **Storage Engine:** Browser IndexedDB (wrapped by Dexie.js)
- **Primary Key Strategy:** Client-generated **UUIDv4 strings** (`uuid` `v4()`) for user entities, and fixed singleton keys (`"default"` / `"app-settings"`) for configuration tables. Using UUID strings eliminates auto-increment ID collisions during backup imports and maps cleanly to SQLite `TEXT PRIMARY KEY`.

---

## 2. Entity Specifications

### 2.1 `categories`
Stores built-in and user-created activity categories with productivity classification.

| Field Name | Data Type | Required | Key / Index | Relationships & Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string` (UUIDv4 or fixed slug for defaults) | Required | **Primary Key** | Referenced by `activities.categoryId` & `focusSessions.categoryId` |
| `name` | `string` | Required | **Unique Index** (`&nameNormalized` or case-insensitive check) | Display name (e.g., `"Coding"`, `"Work"`) |
| `nameNormalized` | `string` | Required | **Unique Index** (`&nameNormalized`) | Lowercased trimmed name to enforce case-insensitive uniqueness |
| `color` | `string` (Hex / Token) | Required | — | Curated hex or design token identifier |
| `classification` | `'productive' \| 'neutral' \| 'break'` | Required | **Index** | Determines Productive vs. Break metrics |
| `isDefault` | `boolean` | Required | — | `true` for the 6 seeded categories |
| `isArchived` | `boolean` | Required | — | Soft-archive hides from new pickers while keeping historical labels intact (filtered in repository rather than indexed, as IndexedDB forbids boolean index keys) |
| `createdAt` | `number` (UTC epoch ms) | Required | — | Creation timestamp |
| `updatedAt` | `number` (UTC epoch ms) | Required | — | Last modification timestamp |

**Dexie Store Definition:**  
`categories: 'id, &nameNormalized, classification'`

---

### 2.2 `activities`
Stores both timer-tracked activities and manually logged historical task entries.

| Field Name | Data Type | Required | Key / Index | Relationships & Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string` (UUIDv4) | Required | **Primary Key** | Unique activity identifier |
| `title` | `string` | Required | — | Task/activity title (Timer persists Untitled when the user leaves the title blank) |
| `notes` | `string \| null` | Optional | — | Optional user notes |
| `categoryId` | `string` | Required | **Index** | Foreign key -> `categories.id` |
| `startedAt` | `number` (UTC epoch ms) | Required | **Index** | Exact start timestamp |
| `endedAt` | `number \| null` | Optional | — | `null` while `status` is `'running'` or `'paused'` |
| `pauseIntervals` | `Array<{ pausedAt: number; resumedAt: number \| null }>` | Required | — | Empty `[]` for manual entries or uninterrupted timers |
| `durationMs` | `number` | Required | — | Active elapsed ms (`0` while active until stopped, or computed on demand while live; finalized on stop/edit) |
| `dateKey` | `string` (`YYYY-MM-DD`) | Required | **Index** | Local calendar date when the activity started (fast daily queries) |
| `timezone` | `string` (IANA, e.g. `"Asia/Karachi"`) | Required | — | Local timezone captured at creation for auditability |
| `status` | `'running' \| 'paused' \| 'completed'` | Required | **Index** | Enables O(1) lookup of active timers on reload |
| `entryType` | `'timer' \| 'manual'` | Required | — | Distinguishes live-tracked vs. manually backfilled entries |
| `createdAt` | `number` (UTC epoch ms) | Required | — | Creation timestamp |
| `updatedAt` | `number` (UTC epoch ms) | Required | — | Last edit timestamp |

**Dexie Store Definition:**  
`activities: 'id, dateKey, categoryId, status, startedAt, [dateKey+categoryId]'`

---

### 2.3 `focusSessions`
Stores structured focus sessions (with pause/resume segments and optional countdown targets).

| Field Name | Data Type | Required | Key / Index | Relationships & Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string` (UUIDv4) | Required | **Primary Key** | Unique focus session identifier |
| `label` | `string` | Required | — | Focus session goal or task description |
| `categoryId` | `string` | Required | **Index** | Foreign key -> `categories.id` |
| `mode` | `'countdown' \| 'open'` | Required | — | Target countdown vs. open-ended stopwatch |
| `targetDurationMs` | `number \| null` | Optional | — | Target duration in ms when `mode === 'countdown'` |
| `startedAt` | `number` (UTC epoch ms) | Required | **Index** | Exact start timestamp |
| `endedAt` | `number \| null` | Optional | — | `null` while active (`running` / `paused`) |
| `pauseIntervals` | `Array<{ pausedAt: number; resumedAt: number \| null }>` | Required | — | Ordered pause/resume pairs; excludes paused time from `activeDurationMs` |
| `activeDurationMs` | `number` | Required | — | Final active focus time in ms (excluding pauses) |
| `dateKey` | `string` (`YYYY-MM-DD`) | Required | **Index** | Local start date key |
| `timezone` | `string` (IANA) | Required | — | Local timezone at session start |
| `status` | `'running' \| 'paused' \| 'completed' \| 'aborted'` | Required | **Index** | Prevents duplicate active sessions via active-status query |
| `notes` | `string \| null` | Optional | — | Post-session reflection or summary note |
| `createdAt` | `number` (UTC epoch ms) | Required | — | Creation timestamp |
| `updatedAt` | `number` (UTC epoch ms) | Required | — | Last modification timestamp |

**Dexie Store Definition:**  
`focusSessions: 'id, dateKey, categoryId, status, startedAt, [dateKey+status]'`

---

### 2.4 `dailyGoals`
Stores the user's active goal template and optional date-specific goal targets so changing a goal today does not rewrite historical goal evaluations.

| Field Name | Data Type | Required | Key / Index | Relationships & Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string` | Required | **Primary Key** | `"default"` for current template, or `dateKey` (`"2026-12-18"`) for a day's snapshot |
| `dateKey` | `string \| null` | Optional | **Unique/Index** | `null` for template row; `YYYY-MM-DD` for date-scoped goal snapshot |
| `productiveTargetMs` | `number` | Required | — | Daily productive-time target in ms (e.g., 4h = `14_400_000`) |
| `focusTargetMs` | `number` | Required | — | Daily focus-session target in ms (e.g., 2h = `7_200_000`) |
| `isTemplate` | `boolean` | Required | — | `true` for the global default target row (`id === "default"`; queried by PK rather than boolean index) |
| `updatedAt` | `number` (UTC epoch ms) | Required | — | Last modified timestamp |

**Dexie Store Definition:**  
`dailyGoals: 'id, dateKey'`

---

### 2.5 `settings`
Singleton store holding user preferences and schema metadata.

| Field Name | Data Type | Required | Key / Index | Relationships & Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `string` | Required | **Primary Key** | Fixed `"app-settings"` singleton key |
| `theme` | `'dark' \| 'light'` | Required | — | Defaults to `'dark'` |
| `weekStartsOn` | `0 \| 1` | Required | — | `1` = Monday (default), `0` = Sunday |
| `timeFormat` | `'12h' \| '24h'` | Required | — | Display format for timestamps |
| `defaultFocusDurationMs` | `number` | Required | — | Default preset (e.g. 25 min = `1_500_000`) |
| `minSessionThresholdMs` | `number` | Required | — | Optional discard threshold for accidental <10s starts |
| `seededAt` | `number` (UTC epoch ms) | Required | — | Confirms initial seed completed |
| `updatedAt` | `number` (UTC epoch ms) | Required | — | Last modified timestamp |

**Dexie Store Definition:**  
`settings: 'id'`

---

## 3. Critical Design Considerations

### 3.1 Timestamps & Timezone Handling
- **Store UTC Epoch Milliseconds (`number`)** for all instants (`startedAt`, `endedAt`, `pausedAt`, `resumedAt`, `createdAt`, `updatedAt`). Epoch ms are immune to daylight saving jumps and string-parsing ambiguity, and simplify duration subtraction.
- **Store Local `dateKey` (`YYYY-MM-DD`) + `timezone` (IANA):** Daily reports query by `dateKey` for fast indexed lookups without scanning the entire database.
- **Midnight-Spanning Records:** A session starting at `23:30` and ending at `00:45` has `dateKey` = start day, *and* may overlap the next day's window. Therefore, daily/weekly aggregation queries fetch records within `[dayStartUtc - maxLookback, dayEndUtc]` (or query both `dateKey` and adjacent day) and **split** intervals cleanly at local midnight so each calendar day receives the exact minutes spent in that day.

### 3.2 Duration Calculations
- Active duration is always derived from `(endedAt - startedAt) - sum(pauseIntervalDurations)`.
- When editing historical `startedAt` or `endedAt`, `durationMs` / `activeDurationMs` is atomically recomputed and validated (`endedAt > startedAt`, total pause duration `< total span`).

### 3.3 Preventing Duplicate & Concurrent Sessions
- **Unique Active Timer Rule:** Before creating a `'running'` record in either `activities` or `focusSessions`, the repository checks both tables for `status` in `['running', 'paused']` inside a single Dexie `rw` transaction.
- **UUIDv4 Keys:** Prevents key collision on rapid double-clicks or backup merges.
- **UI Button Debounce / Loading Lock:** Start/Stop controls disable immediately while the async transaction resolves.

### 3.4 Data Consistency & Referential Integrity
IndexedDB does not enforce foreign key constraints natively. The repository layer enforces:
1. `categoryId` must reference an existing, non-deleted `categories.id`.
2. Deleting a custom category that has existing `activities` or `focusSessions` either **reassigns** those records to another category inside a Dexie transaction or **archives** (`isArchived = true`) the category instead of leaving broken `categoryId` references.
3. Default categories are protected so a fallback category is always available.

### 3.5 Future Migration to SQLite (Phase 3 Readiness)
Every table and field is designed to translate cleanly into SQLite tables when Momentum moves to Rust + Tauri in Phase 3:
- `id TEXT PRIMARY KEY` (UUIDv4 strings work identically in IndexedDB and SQLite).
- Scalar timestamps (`INTEGER` epoch ms in SQLite).
- `pauseIntervals` array maps cleanly either to a normalized `session_pause_intervals (id, parent_type, parent_id, paused_at, resumed_at)` table or JSON column in SQLite during export/import migration.
- Versioned JSON Export from Phase 1 serves as the zero-loss migration bridge into Phase 3 SQLite.
