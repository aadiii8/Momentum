# Momentum — Coding Standards & Architectural Rules

These rules govern all Phase 1 development and code reviews. Every contributor (human or AI) must adhere to them strictly.

---

## 1. Core Architectural Rules

1. **Use TypeScript Strictly:**  
   Enable `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"noImplicitOverride": true` in `tsconfig.json`. Never use `any` (use `unknown` + narrowing instead).
2. **Avoid Unnecessary Dependencies:**  
   Before installing any new npm package, verify whether standard Web APIs, TypeScript, or existing dependencies already solve the problem cleanly.
3. **Follow Modular Architecture:**  
   Organize code by feature and responsibility (`app/`, `features/`, `components/ui/`, `domain/`, `repositories/`, `stores/`). Avoid giant catch-all `utils.ts` files.
4. **Keep Components Reusable:**  
   Extract shared UI patterns (timers, stat cards, category badges, confirm dialogs, empty states) into reusable, well-typed components rather than copy-pasting markup.
5. **Separate Business Logic from UI:**  
   Duration calculations, midnight splitting, validation, analytics aggregations, and backup parsing live in pure TypeScript modules under `domain/` with zero React or DOM imports.
6. **Use Proper Error Handling:**  
   Wrap IndexedDB operations in explicit error handling (`QuotaExceededError`, unavailable storage), validate external inputs (JSON imports, form fields) at boundaries, and use React Error Boundaries.
7. **Avoid Unnecessary Abstractions:**  
   Do not build generic plugin frameworks, DI containers, or multi-layer factories for single implementations. Keep repository interfaces concise and direct.
8. **Never Duplicate Functionality:**  
   Activities and Focus Sessions share the same wall-clock duration math, pause-interval helpers, and date-key utilities—implement them once in `domain/`.
9. **Do Not Hardcode Application Data Unnecessarily:**  
   Default categories, focus presets, and chart colors belong in centralized configuration/seed modules, never scattered as magic strings or magic numbers across components.
10. **Keep the Application Maintainable:**  
    Prefer small, single-purpose functions with shallow nesting and early returns. Document *why* non-obvious invariants exist (e.g., midnight split edge cases).
11. **Explain Important Architectural Decisions:**  
    Record any meaningful design shift in `docs/decisions/ARCHITECTURE_DECISIONS.md` before or alongside implementation.
12. **Never Implement Out-of-Phase Features Without Permission:**  
    Do not add browser extension bridges, Rust/Tauri bindings, AI prompts/SDKs, or backend stubs during Phase 1.

---

## 2. TypeScript & Naming Conventions

| Construct | Convention | Example |
| :--- | :--- | :--- |
| React Components / Files | `PascalCase.tsx` | `FocusTimerCard.tsx`, `CategoryBadge.tsx` |
| Hooks | `useCamelCase.ts` | `useActiveTimer.ts`, `useDailySummary.ts` |
| Domain & Repository Modules | `kebab-case.ts` or `camelCase.ts` (consistent across repo) | `duration.ts`, `activity-repository.ts` |
| Types & Interfaces | `PascalCase` (no `I` prefix required unless distinguishing interface from implementation, e.g., `ActivityRepository` vs. `DexieActivityRepository`) | `Activity`, `FocusSession` |
| Constants | `UPPER_SNAKE_CASE` | `DEFAULT_FOCUS_DURATION_MS` |
| Time Units in Identifiers | Always suffix with unit (`Ms`, `Minutes`, `Seconds`) | `durationMs`, `activeDurationMs`, `startedAt` |

---

## 3. UI & Accessibility Standards

- **Theme Parity:** Every custom color or border must work in both Dark Mode (default) and Light Mode via semantic CSS variables/Tailwind tokens—never hardcode `text-white` or `bg-zinc-900` directly inside reusable domain components without theme tokens.
- **Tabular Numerals:** Apply `tabular-nums` to all timers, timestamps, and metric readouts.
- **Interactive Semantics:** Use native `<button>`, `<label>`, and Radix/shadcn primitives so keyboard navigation and screen readers work out of the box.
- **Minimalism:** Avoid unrequested gradients, decorative animations, or cluttering badges.

---

## 4. Testing Standards (Vitest + React Testing Library)

- **Mandatory Coverage Areas:**
  - All pure functions in `domain/` (duration math, pause exclusion, midnight splits, goal calculations, backup schema validation).
  - Repository integration tests using `fake-indexeddb` (CRUD, seeding idempotency, category reassignment, active timer uniqueness).
  - Critical UI flows via React Testing Library (start/pause/stop focus session, add/edit/delete activity, export/import settings flow).
- **Test Discipline:** Never weaken assertions or skip failing tests to force a green suite.
