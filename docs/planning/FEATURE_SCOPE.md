# Momentum — Phase 1 Feature Scope

> Historical planning scope. See [current Phase 1 status](../development/PHASE_TRACKER.md) for shipped navigation, timer behavior and verification.

This document defines the exact feature boundaries for **Phase 1 (Web Application)** and prioritizes every proposed capability using **MoSCoW** (`Must Have`, `Should Have`, `Could Have`) so implementation milestones remain focused and realistic.

> **Scope Reminder:** All features below apply strictly to Phase 1 (browser-based manual & timer tracking). Browser extension capture, desktop Rust/Tauri tracking, and AI features are excluded.

---

## 1. Prioritization Legend

- **Must Have (P0):** Essential for V1 launch. Without these, Momentum cannot fulfill its core value proposition.
- **Should Have (P1):** High-value capabilities that significantly improve daily usability and completeness in V1, delivered right after P0 core flows.
- **Could Have (P2):** Nice-to-have polish within Phase 1 boundaries that can be included if milestone schedules allow, or deferred without blocking V1 release.

---

## 2. Feature Matrix by Module

### A. Dashboard
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Total tracked time (Today) | **Must Have** | Combines completed activities + focus sessions (plus live active timer elapsed time). |
| Productive time vs. Break time summary | **Must Have** | Derived from category classification (`productive`, `neutral`, `break`). |
| Daily overview card/summary | **Must Have** | Quick snapshot of today's totals, active timer, and daily goal progress. |
| Weekly overview (7-day summary) | **Must Have** | Rolling 7-day or calendar-week daily comparison bar chart. |
| Productivity charts (category split & daily trend) | **Must Have** | Built with Recharts using clean, minimal dark-first styling. |
| Quick-start timer widget from Dashboard | **Should Have** | Allows starting a focus session or activity directly from the home view. |

### B. Manual Activity Tracking
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Start and stop live activity timer | **Must Have** | Wall-clock timestamp tracking; single active timer invariant prevents overlapping ghost timers. |
| Create manual activity (past/completed entry) | **Must Have** | Enter title, category, date, start/end time (or duration), and optional notes. |
| Edit activity details | **Must Have** | Update title, category, timestamps/duration, or notes with validation. |
| Delete activities | **Must Have** | Confirmation prompt before permanent removal from IndexedDB. |
| Track time spent on tasks (task label/title + notes) | **Must Have** | Every activity links to a category and optional task description. |
| Pause/resume on manual activity timer | **Should Have** | Shares pause-segment model with Focus Sessions for consistency. |
| Inline search/filter on activity list | **Should Have** | Filter by category or search by task title. |

### C. Focus Sessions
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Start focus session | **Must Have** | Dedicated distraction-minimal timer view with category and optional task label. |
| Pause and resume session | **Must Have** | Tracks pause intervals accurately so paused time is excluded from focus duration. |
| Stop & complete session | **Must Have** | Saves session record to IndexedDB with exact active duration and timestamps. |
| Session history list | **Must Have** | Displays completed (and optionally aborted/short) focus sessions chronologically. |
| Focus duration statistics | **Should Have** | Total focus time (today/week), session count, and average session length. |
| Preset focus durations (e.g., 25m / 50m / custom) + open-ended stopwatch | **Should Have** | Countdown target with visual completion indicator, or open-ended count-up. |
| Subtle browser tab title timer & optional sound/notification cue | **Could Have** | Shows remaining/elapsed time in `document.title`; respects browser permissions. |

### D. Categories
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Seeded default categories (`Work`, `Learning`, `Coding`, `Entertainment`, `Social`, `Personal`) | **Must Have** | Automatically seeded on first initialization with sensible color & productivity type defaults; protected from modification/deletion. |
| Productivity classification (`productive`, `neutral`, `break`) | **Must Have** | Enables accurate Productive vs. Break metrics across Dashboard and Analytics. |
| Create custom categories | **Must Have** | Custom name, color selection from curated palette, and classification type. |
| Edit custom categories | **Should Have** | Rename, change color, or adjust productivity classification (default categories remain protected). |
| Archive / restore / delete custom categories | **Should Have** | Supports archiving and restoring custom categories, plus atomic reassignment before deleting linked custom categories. |

### E. Goals
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Daily productivity target (minutes/hours) | **Must Have** | Configurable daily goal for total productive time. |
| Daily focus-time goal (minutes/hours) | **Must Have** | Configurable daily goal specifically for Focus Session duration. |
| Progress indicators | **Must Have** | Clear progress bars / percentage indicators on Dashboard and Goals panel. |
| Per-category daily targets | **Could Have** | Optional targeted minutes for specific categories (e.g., 60m Coding/day). |
| Weekly streak / goal-hit history indicator | **Could Have** | Highlights consecutive days meeting the daily productivity target. |

### F. Analytics
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Daily reports | **Must Have** | Select any day to view tracked breakdown, productive vs. break ratio, and entries. |
| Weekly reports | **Must Have** | Inspect any week's daily totals, trends, and category totals. |
| Category-wise breakdown | **Must Have** | Ranked list + chart showing exact minutes/hours and % share per category. |
| Activity history | **Must Have** | Unified chronological timeline of logged activities and focus sessions. |
| Time distribution visualization | **Should Have** | Time-of-day or day-of-week distribution chart showing peak activity windows. |
| CSV export of filtered analytics table | **Could Have** | Lightweight spreadsheet export in addition to full JSON backup. |

### G. Settings & Data Management
| Feature | Priority | Phase 1 Notes |
| :--- | :--- | :--- |
| Theme selection (Minimalist dark-only for V1) | **Deferred (Light Mode)** | Minimalist dark theme is locked for V1 per user direction; light mode is deferred. |
| Data management overview | **Must Have** | Shows record counts (activities, sessions, categories) and storage status. |
| Export data (JSON backup) | **Must Have** | Downloads versioned JSON snapshot of all 5 IndexedDB stores. |
| Import backup (JSON restore) | **Must Have** | Validates schema version & field integrity before replacing local store data. |
| Reset application data | **Must Have** | Two-step confirmation to wipe user records and re-seed default categories/settings. |
| Week start day preference (Monday vs. Sunday) & time format (12h/24h) | **Should Have** | Ensures weekly analytics align with user's locale preference. |

---

## 3. Explicitly Excluded from Phase 1

- Automatic browser URL/tab tracking (Phase 2)
- Automatic OS application or idle detection (Phase 3)
- Rust / Tauri native packaging or SQLite runtime (Phase 3)
- AI insights, natural language summaries, or auto-categorization (Phase 4)
- Cloud sync, user registration, login, or multi-device collaboration
