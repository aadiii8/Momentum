# Momentum

Phase 1 is implemented. Continue the existing local-first web app for manual time tracking, focus sessions and productivity review. Keep it offline-capable and private. There is no backend, cloud database, authentication, telemetry or AI integration.

## Current application

- Follow `src/app/AppRouter.tsx` and `src/components/layout/AppShell.tsx` for navigation. Keep four primary sections. Settings lives separately at `/settings` and links to daily goals at `/goals`. Preserve legacy redirects and the root redirect to `/timer`.
- Timer combines Stopwatch and Focus, optional titles, renaming, fullscreen Flip Clock, manual entries and weekly timesheet/list views. Preserve pause, resume, stop and minimize behavior.
- My activity (`/activity`) shows a daily timeline. Reports (`/reports`) uses analytics and Recharts. Projects (`/projects`) manages existing Category records. Preserve the underlying category IDs and relationships.

## Architecture and conventions

- React 19, strict TypeScript, Vite, React Router, Tailwind v4 and shadcn/ui (Radix). Use `@/` for imports from `src/`. Follow adjacent code, PascalCase feature components, useCamelCase hooks and kebab-case service/repository modules.
- Keep pure models, validation, timer math, timesheets and analytics in `src/domain/`. Keep orchestration in `src/services/` and feature UI and hooks in `src/features/`. Reuse shared primitives in `src/components/ui/`.
- `src/app/RepositoryContext.tsx` initializes repositories and hydrates Zustand settings and timer stores. Access repositories via `useRepositories()` in React. Depend on `src/repositories/contracts.ts` outside the Dexie adapters. IndexedDB is authoritative. Keep display ticks in memory.
- Preserve timestamp-based recovery, pause intervals, local date keys, midnight splits and one running **or paused** timer across both modes. Keep transactional guards and prevent duplicate focus completion.

## Data and presentation

- Preserve `momentum_db` v1 and its five stores (categories, activities, focusSessions, dailyGoals, settings). Never clear user storage or reset real data for development. Avoid unnecessary migrations. Keep JSON v1 compatibility, Zod validation, preview, confirmed atomic restore and typed RESET protection. Keep backups and local databases out of version control.
- Maintain dark-only colors in `src/index.css` and `AppShell.tsx` with canvas `#0b0b0d`, sidebar `#101013`, panels `#121215`, borders `#1f1f25` and accent `#7b6cf6`. Preserve keyboard access and stable layouts. Avoid dashboard redesigns, decorative icons, gradients, excessive cards or rounding, redundant banners and loading flicker.

## Workflow

- Read relevant code and tests first. Consult README and docs/{planning,architecture,decisions,development} for intent. Implementation takes precedence over older route maps and test counts. Keep changes scoped. Avoid rewrites, unrelated refactors and removal of legacy modules without tracing their consumers.
- Use npm and the existing lockfile. Run `npm run dev` for development. Add focused Vitest and React Testing Library tests alongside features. Use the isolated fake-indexeddb harness in `src/test/`.
- Verify sequentially with `npm run typecheck`, `npm run test:run`, then `npm run build`. Use `npm run preview` at http://localhost:4173/ for production checks. Preserve this origin because data is origin-scoped. Workbox runs in production with prompt updates and app-shell precaching only.
- Check Git status first. Do not initialize Git, create a remote or push without explicit permission. Follow Conventional Commits when asked to commit.

## Phase 2 browser extension

M2.6 implements opt-in domain tracking, local pairing, website mappings, privacy controls and website reports. Read [design](docs/architecture/BROWSER_EXTENSION_DESIGN.md), [data flow](docs/architecture/AUTOMATIC_TRACKING_DATA_FLOW.md) and [milestones](docs/planning/PHASE_2_ROADMAP.md). Build independently with `node extensions/browser/build.mjs` and run `npx --no-install vitest run --config extensions/browser/vitest.config.ts`. Load `extensions/browser/dist` in an isolated Chromium profile.

Keep the MV3 worker independent of Workbox. Preserve disabled-by-default consent, pause, a single serialized foreground interval, transactional checkpoints and separate `momentum_browser` v1 IndexedDB. Permissions are tabs, storage (session marker), alarms (one-minute checkpoint) and idle (60 seconds or lock). Keep incognito disabled. Never store raw URLs, titles, page content, input or screenshots. Require fresh active-device and foreground evidence on resume. Preserve manual pause and discard uncertain sleep gaps over 75 seconds. Only the local extension build allows web messaging. Require the exact http://localhost:4173 origin, top-level document, same tab, explicit popup approval and session expiry. Preserve the atomic import-before-ack flow and separate web `momentum_browser_imports` v1 database. Never mix browser records into manual timers, v1 backups or reset. Run `node extensions/browser/build.mjs --release` to exclude the local match pattern from packaged builds. Enforce exclusions before persistence. Preserve independent retention policies, confirmed erasure, delivery checkpoints and replay protection. Resolve website mappings against active project IDs. Keep Reports > Websites separate. Deduplicate browser time across profiles and measure overlap against the union of qualifying activity and focus spans minus pauses. Brave is the primary browser. Keep the older-worker protection and explicit desktop consent.

## Deferred roadmap

Phase 3 runs on Windows with Tauri, Rust and SQLite. Use `npm run desktop` to build the frontend, unpacked desktop extension and portable executables. Test with `cargo test --manifest-path src-tauri/Cargo.toml`. Preserve separate web and native delivery, tray behavior and local-only app names. Never persist window titles or full executable paths. See README for setup.

Phase 4 AI is postponed indefinitely. Phase 5 adds local desktop analytics and privacy controls. Preserve opt-in reminders and startup, both independent JSON v1 formats, and delivery cursors across retention and restore.
