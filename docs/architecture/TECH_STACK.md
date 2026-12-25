# Momentum — Technology Stack Evaluation (Phase 1)

This document evaluates every proposed technology for **Phase 1 (Web Application)** against Momentum's constraints: local-first IndexedDB storage on the user's SSD, zero mandatory backend, offline capability after initial load, strict TypeScript maintainability, and clean future migration to SQLite in Phase 3 (Desktop).

---

## 1. Summary Verdict

The proposed stack is **well-chosen, modern, and lean**. Almost every proposed tool is directly justified by Phase 1 requirements. Only minor additions (primarily a test mock for IndexedDB and optional offline static-asset caching) are recommended where a clear technical gap exists.

---

## 2. Detailed Evaluation

### 2.1 Frontend Core

| Technology | Role | Necessity Verdict | Evaluation & Rationale |
| :--- | :--- | :--- | :--- |
| **React** | UI library | **Keep (Essential)** | Component model fits modular dashboards, forms, and timers; shares skills and components directly with Tauri's WebView in Phase 3. |
| **TypeScript** | Static typing | **Keep (Essential)** | Enforces strict domain models (`Activity`, `FocusSession`, `DailyGoal`), prevents timestamp/unit bugs, and makes repository abstractions safe to swap later. |
| **Vite** | Dev server & bundler | **Keep (Essential)** | Fast HMR, clean static `dist/` output, first-class TypeScript and Vitest integration, zero server runtime required. |
| **Tailwind CSS** | Utility styling | **Keep (Essential)** | Rapidly implements the minimal Linear/Raycast-inspired dark-only design system with consistent spacing, `1px` borders, and zero runtime CSS overhead. |
| **shadcn/ui** | Accessible UI primitives | **Keep (Recommended)** | Copies source-owned Radix-based primitives (dialogs, selects, dropdowns, tabs) directly into the repo instead of locking into a heavy external component library. Keeps accessibility high without bloat. |
| **React Router** | Client-side routing | **Keep (Necessary)** | Phase 1 has distinct views (`/timer`, `/activity`, `/reports`, `/projects`, `/goals`, `/settings`) that benefit from URL-addressable navigation, browser history, and code-splitting. |
| **Zustand** | Client state management | **Keep (Necessary, Scoped)** | Ideal for transient UI state and live active-timer tick orchestration (`nowMs`, active records, settings) without React Context re-render cascades. Persisted domain records remain sourced from Dexie/IndexedDB, not duplicated blindly in Zustand. |
| **Recharts** | Data visualization | **Keep (With Caution)** | Clean declarative React charts for bar, area, and donut breakdowns. **Caution:** Recharts adds noticeable bundle weight and can lag slightly behind major React upgrades—wrap charts behind thin internal components (e.g., `WeeklyBarChart`) so swapping or lazy-loading charts later is effortless. |

### 2.2 Local Data Storage

| Technology | Role | Necessity Verdict | Evaluation & Rationale |
| :--- | :--- | :--- | :--- |
| **IndexedDB** | Browser SSD persistence | **Keep (Essential)** | Only standard browser storage API suited for structured, indexed, transactional records (activities, sessions, goals) larger than `localStorage`'s ~5MB synchronous limit. |
| **Dexie.js** | IndexedDB wrapper | **Keep (Essential)** | Raw IndexedDB is callback-heavy and error-prone. Dexie provides clean Promise APIs, schema versioning/migrations, compound indexes, transactions, and optional reactive queries (`dexie-react-hooks`). Must sit behind repository interfaces so Phase 3 can swap in SQLite. |

### 2.3 Testing & Quality Assurance

| Technology | Role | Necessity Verdict | Evaluation & Rationale |
| :--- | :--- | :--- | :--- |
| **Vitest** | Unit & integration test runner | **Keep (Essential)** | Native Vite integration; ideal for testing duration math, midnight splitting, backup validation, and repository contracts. |
| **React Testing Library** | Component & flow testing | **Keep (Essential)** | Verifies user-centric UI behavior (starting/pausing timers, form validation, accessibility roles) rather than implementation internals. |

### 2.4 Development & Deployment

| Technology | Role | Necessity Verdict | Evaluation & Rationale |
| :--- | :--- | :--- | :--- |
| **Git & GitHub** | Version control & collaboration | **Keep (Essential)** | Standard branching, Conventional Commits, and milestone tracking under `momentum` (private initially, `momentum-v2` fallback). |
| **VS Code / Antigravity** | IDE / Agentic environment | **Keep (Essential)** | TypeScript language server, ESLint/Prettier integration, and structured workflow support. |
| **Vite build + Static hosting** | Packaging & delivery | **Keep (Essential)** | Outputs static HTML/JS/CSS deployable anywhere (GitHub Pages, Cloudflare Pages, Netlify, Vercel, or local static server) with zero backend cost. |

---

## 3. Targeted Technical Recommendations

Only three additions/clarifications are recommended for clear technical reasons:

1. **Add `fake-indexeddb` (DevDependency Only):**  
   Vitest runs in Node (`jsdom`/`happy-dom`), which lacks native IndexedDB. `fake-indexeddb` allows testing real Dexie schemas, transactions, and migrations directly in Vitest without mocking away query behavior.
2. **Offline Asset Caching (`vite-plugin-pwa` / Service Worker) — Confirmed for M1.7:**  
   IndexedDB persists *data* offline, and adding `vite-plugin-pwa` precaching in Milestone 1.7 ensures reopening the app while offline loads the static app shell reliably.
3. **Runtime Schema Validation for Backup Imports (`zod`) — Confirmed for M1.7:**  
   When importing a user-supplied JSON backup, TypeScript compile-time types do not protect against malformed or tampered files. `zod` will validate every imported record before writing to IndexedDB.

---

## 4. Intentionally Excluded Technologies (Phase 1)

| Excluded Technology | Reason |
| :--- | :--- |
| **Backend Server (Node/Express/Fastify/Go)** | Violates zero-mandatory-backend requirement; all Phase 1 data stays local. |
| **PostgreSQL / MySQL** | Server databases are unnecessary for single-user local browser storage. |
| **Prisma / Drizzle (Server ORM)** | Tied to server/SQL runtimes; Phase 1 uses Dexie repositories. |
| **Authentication (OAuth / JWT / Clerk / Auth0)** | No accounts exist in V1; zero login friction. |
| **Paid APIs / Cloud Telemetry** | Violates privacy and zero-paid-service requirements. |

---

## 5. SQLite Migration Readiness (Phase 3 Bridge)

Although Phase 1 uses IndexedDB via Dexie, all technology choices preserve a clean path to **SQLite** in Phase 3 (Rust + Tauri):
- **Repository Interfaces:** UI and domain services call `ActivityRepository`, `FocusSessionRepository`, etc., never `db.activities` directly.
- **Relational-Friendly Data Shapes:** Flat records with UUIDv4 string primary keys, scalar timestamps, and explicit foreign-key IDs (`categoryId`) map 1:1 to SQLite tables.
- **Versioned JSON Export:** Acts as both a user backup format and a direct Phase 1 -> Phase 3 data import mechanism.
