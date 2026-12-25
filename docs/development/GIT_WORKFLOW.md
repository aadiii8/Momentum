# Momentum — Git & GitHub Workflow

This document defines version control conventions and step-by-step instructions for connecting Momentum to GitHub when ready.

---

## 1. Repository Naming & Structure

- **Local Project Root:** `./Momentum`
- **GitHub Repository Name:** `momentum` (preferred; fallback to `momentum-v2` if `momentum` is unavailable/occupied on your GitHub account)
- **Visibility:** **Private** initially (per confirmed Phase 0 governance decision)
- **Default Branch:** `main` (always kept clean, buildable, and passing tests).

---

## 2. Branching Strategy

Never commit feature work directly onto `main` once Phase 1 development begins. Create focused short-lived branches from `main`:

| Prefix | Usage | Example |
| :--- | :--- | :--- |
| `feat/` | New user-facing feature or milestone slice | `feat/focus-session-timer` |
| `fix/` | Bug fix | `fix/midnight-session-split` |
| `docs/` | Documentation updates | `docs/update-database-schema` |
| `refactor/` | Code restructuring without behavior change | `refactor/activity-repository` |
| `test/` | Adding or improving tests | `test/timer-duration-math` |
| `chore/` | Tooling, dependencies, config | `chore/setup-vitest-fake-idb` |

---

## 3. Commit Conventions (Conventional Commits)

Use clear, imperative, lowercase Conventional Commit messages:

```text
<type>: <short imperative summary>
```

**Approved Examples:**
- `feat: add focus timer`
- `fix: correct session duration calculation`
- `docs: update system architecture`
- `refactor: improve activity state management`
- `test: add timer tests`
- `chore: configure tailwind and shadcn ui`

Optionally include a body explaining *why* a non-obvious change was made.

---

## 4. Pull Request (PR) & Review Workflow

1. Branch off the latest `main`.
2. Implement one cohesive milestone task or fix.
3. Verify locally before opening a PR:
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run build`
4. Open a PR targeting `main` with:
   - Summary of changes & linked Milestone/Issue.
   - Verification steps performed (test output, manual UI check).
   - Confirmation that no out-of-phase code or secrets were introduced.
5. Squash-merge or merge clean commits into `main`, then delete the feature branch.

---

## 5. Issue Tracking & Phase-Wise Milestones

Organize GitHub Issues using **GitHub Milestones** aligned with `DEVELOPMENT_ROADMAP.md`:
- `Phase 0: Planning & Architecture`
- `M1.1: Bootstrap & Design Shell`
- `M1.2: Data Layer & Seeding`
- `M1.3: Categories, Goals & Settings`
- `M1.4: Activity Tracking & Live Timer`
- `M1.5: Focus Sessions`
- `M1.6: Dashboard & Analytics`
- `M1.7: Backup, Offline Polish & QA`

Suggested labels: `phase-1`, `type:feature`, `type:bug`, `type:docs`, `priority:must`, `priority:should`, `priority:could`.

---

## 6. Local Setup & GitHub Connection Instructions (For Later Execution)

> **Current CLI Inspection (Phase 0):**  
> `git` (`2.56.0`) and GitHub CLI (`gh`) are installed, and `gh auth status` confirmed that **no GitHub account is currently authenticated**. No remote repository has been created and no files have been uploaded.

When you are ready to initialize Git locally and connect to GitHub (`momentum`, or `momentum-v2` if unavailable):

### Step 1: Initialize Local Git Repository & Initial Commit
```powershell
cd ./Momentum
git init -b main
git status
git add .
git commit -m "docs: initialize momentum phase 0 planning and architecture"
```

### Step 2: Authenticate GitHub CLI
```powershell
gh auth login
gh auth status
```

### Step 3: Create Private Repository on GitHub
Prefer `momentum` first (or `momentum-v2` if `momentum` already exists on your GitHub account):
```powershell
gh repo create momentum --private --source=. --remote=origin --push
# Fallback if 'momentum' is already taken:
# gh repo create momentum-v2 --private --source=. --remote=origin --push
```

### Step 4: Verify Remote Connection
```powershell
git remote -v
git log --oneline -n 5
```

**Security Rule:** Never commit `.env*` secrets, personal backup JSON files, or credentials. Verify `git status` before every push.
