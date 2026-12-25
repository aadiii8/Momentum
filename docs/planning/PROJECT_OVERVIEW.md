# Momentum — Project Overview

> Historical planning scope. See [current Phase 1 status](../development/PHASE_TRACKER.md) for shipped navigation, timer behavior and verification.

## 1. Identity & Vision

**Project Name:** Momentum  
**Product Type:** Personal Productivity and Screen-Time Tracking Platform  
**Local Project Root:** `./Momentum`
**Planned GitHub Repository:** `momentum` (private initially; `momentum-v2` fallback if unavailable)

**Vision:**  
Momentum helps individuals understand how they spend their time on their computers, build deliberate focus habits, and review clear daily and weekly patterns without sacrificing privacy or dealing with bloated interfaces.

Over its full multi-phase lifecycle, Momentum is envisioned to track and analyze:
- Application usage
- Website usage
- Browser history and tab activity
- Active and inactive time
- Multitasking and split-screen activity
- Productivity patterns
- Focus sessions
- Daily and weekly analytics
- AI-powered productivity insights

---

## 2. Phased Development Strategy

Momentum is intentionally structured into independent, incremental phases so that each layer is reliable, well-tested, and useful on its own before adding system-level complexity.

| Phase | Name | Primary Deliverable | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Planning & Architecture | Project initialization, PRD, HLD, schema, ADRs, roadmap | **In Progress (Current)** |
| **Phase 1** | Web Application | Offline-capable local-first React + IndexedDB productivity tracker | Planned (Next) |
| **Phase 2** | Browser Extension | Automated active-tab & website time capture integrated with Momentum | Future |
| **Phase 3** | Native Desktop Tracking Engine | Rust + Tauri desktop app for OS-level app/window & idle tracking + SQLite | Future |
| **Phase 4** | AI Integration | Automated categorization, reflection summaries, and pattern insights | Future |
| **Phase 5** | Advanced Productivity Intelligence | Multitasking/split-screen analysis, deep work scoring, forecasting | Future |

---

## 3. Current Scope Boundary (Phase 0 -> Phase 1)

Phase 0 prepares **only** for **Phase 1 (Web Application)**.

### What Phase 1 IS
- A clean, browser-based personal productivity and manual/timer-based time-tracking web application.
- 100% local-first data persistence on the user's SSD via browser-managed **IndexedDB** (using Dexie.js).
- Works offline after initial load without any mandatory backend, database server, user login, or paid APIs.
- Structured with a repository/storage abstraction so Phase 1 data models can migrate cleanly to **SQLite** in Phase 3.

### What Phase 1 IS NOT
- **Not an automatic OS tracker:** A standard web application runs inside a browser security sandbox and **cannot** read OS-wide running applications, system-wide screen time, window focus changes, or other browser tabs.
- **No browser extension** (deferred to Phase 2).
- **No Rust / Tauri desktop engine** (deferred to Phase 3).
- **No AI features** (deferred to Phase 4).
- **No cloud sync, authentication, PostgreSQL, or Prisma**.

---

## 4. Design Direction

Momentum aims for a calm, high-craft, distraction-free aesthetic inspired by modern keyboard-first and productivity tools.

### Design References
- **Linear** — crisp hierarchy, restrained color usage, 1px subtle borders, fast visual scanning.
- **Notion** — approachable structured blocks and clean empty states.
- **Rize** — focused time-tracking cadence, clear session blocks, and calm analytics.
- **Raycast** — dark-first polish, sharp typography, high contrast without harshness.
- **Apple Screen Time** — immediately legible daily/weekly distribution bars and category breakdowns.

### Visual Principles
1. **Minimalist Dark Theme Only (V1):** Deep neutral obsidian/charcoal surfaces (`#09090b` / `#0f0f12`) with crisp monochrome primary actions; light mode is intentionally excluded for now.
2. **Minimal Interface:** High signal-to-noise ratio; show only actionable controls and meaningful metrics.
3. **Clean Typography:** Geometric sans-serif UI font paired with tabular numerals (`tabular-nums`) for all timers, durations, and statistics so ticking numbers never jitter.
4. **Subtle Borders Over Heavy Shadows:** Use hairline borders (`1px`) and gentle surface elevation steps instead of drop shadows or noisy glassmorphism.
5. **Restrained Accent Palette:** One primary brand accent plus semantic category colors (productive, neutral, break) with accessible contrast.
6. **Clear Data Visualization:** Purposeful charts (stacked/grouped daily bars, category distribution, goal progress rings/bars) without 3D effects or chart junk.
7. **Responsive Layout:** Clean adaptation across desktop widescreens, laptops, and smaller viewports.
8. **No Clutter:** No unnecessary gradients, no excessive animations, and no decorative widgets that compete with focus.
