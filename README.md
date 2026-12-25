# Momentum 0.9.3 Beta for Windows

Momentum is a local time tracker for Windows 10 and 11 x64. The desktop application runs in the system tray. An optional Brave extension adds website durations through native messaging. The installer includes the app and browser bridge. No Node.js, Rust, local server or cloud account is required to use it.

## Quick timer and profile

The bottom bar starts a stopwatch or focus countdown from any page. Choose a task to fill in its name and project. The expand button opens the Flip Clock. Today shows a weekly comparison under daily tasks. The other planning views follow the selected period. Project filters apply to tasks and mapped foreground time. Categories filter tasks only. Hover over a date for completed, pending and missed counts.

Optional Google sign-in uses a Google OAuth Desktop app client. In Settings → Account choose the installed-app JSON from Google Auth Platform, or build with MOMENTUM_GOOGLE_ID and MOMENTUM_GOOGLE_SECRET set for a configured distribution. Never commit the client file. Only use a client you trust. Google may require an approved consent screen and test-user access. Sign-in adds a local profile and does not isolate or sync workspaces.

## Plan

Today opens daily assignments. Paste one title per line, choose a project and category, then press Enter. Details adds dates, notes and a parent goal. Choose Weekly, Monthly or Yearly to create goals. Arrows browse history. Repeat creates independent occurrences as periods arrive. Uncheck Repeat to stop future copies. The forward arrow copies unfinished work once and keeps the original. Select a project name to view its tasks, details and time. Timer can link a session to an open task.

Tasks expire after the last local day of their period or an earlier due date. No period keeps a task on its assignment date without automatic expiry unless you set a due date. Reports → Tasks counts each carry chain once per range against its first deadline. On-time rate excludes pending assignments. Late completions stay late. Existing completion timestamps are converted to calendar days using the local zone on upgrade.

Desktop JSON now includes planner data. Older backups leave planner history intact. Keep the manual backup too for project names and timer records.

## Install

1. Run `Momentum-Setup.exe` for the current Windows user. This beta is unsigned. Windows SmartScreen may warn about an unknown publisher. Verify the source and file before installing. The installer checks for Microsoft Edge WebView2 and may download the runtime from Microsoft if absent.
2. Open Momentum from the tray or the Start menu. Choose **Settings → Automatic tracking** to opt in. Windows sign-in launch and reminders are separate choices, both off on a fresh installation.
3. For website tracking, extract `Momentum-Brave.zip` into a permanent folder. In `brave://extensions`, enable Developer mode, choose **Load unpacked**, and select the folder containing `manifest.json`. Open the Momentum popup, enable tracking and select **Connect desktop**. Grant this only for your own computer.
4. Before upgrading, save both backups in Settings and let Brave finish sending visits. Disconnect the desktop bridge from the extension popup, quit Momentum from its tray menu and run the new installer under the same Windows account. Replace the contents of the same extension directory, reload it and reconnect. Keep only one desktop installation running. Uninstall via Windows Settings and remove the extension separately. Desktop tracking history is retained unless explicitly erased.

The distribution extension has a stable identity. An older development extension loaded from `extensions/browser/dist` has a different identity and a separate data store. Keep the older profile until visits have been delivered and backed up. The local development build and distribution build must each use their matching native host.

## Use

- **Timer** supports Stopwatch, Focus, manual entries and the fullscreen Flip Clock.
- **My activity** shows daily time logs and automatically tracked usage. Hover over the app icons for a breakdown. Idle gaps inside grouped blocks do not add tracked time.
- **Reports** counts the union of active intervals. In **All Apps Used**, hover over or click a browser to see its websites and unclassified time. Press Escape to dismiss. Each visit counts once inside its browser total. A foreground non-browser app takes priority over a late tab event. Media, estimated visibility and idle observations are separate. Set project mappings and classification rules to calculate productivity.
- **Projects** manages categories. **Settings** controls exclusions, retention, private mode, notifications, daily goals and backups.

For temporary game clock changes, start Momentum with the correct Windows date and time first. Desktop tracking uses Windows uptime. Activity marks jumps of at least two seconds during unlocked tracking. The markers add no screen time. Restore Windows time before rebooting. The app has no online source of time and cannot reconstruct missing history or correct an already wrong initial clock. Time zone changes still affect local date labels.

Closing the window keeps automatic tracking active. A running Focus countdown retains its deadline controller until completion. To stop the application, quit from the tray. Pause website tracking separately if you also want the browser to stop collecting.

## Data and privacy

See [Privacy](PRIVACY.md). Automatic SQLite history and manual IndexedDB history have separate JSON v1 backups. Restore replaces the selected store after confirmation. Settings defaults to a 12-hour clock. Switch to 24-hour time under Time & Calendar. Backups are plain text. Keep them private.

## Architecture and development

The Rust monitor in `src-tauri/src` samples foreground processes, visible window geometry, idle state and Windows media sessions. SQLite uses WAL transactions. The MV3 worker in `extensions/browser` maintains its own queue. A local native host validates messages and acknowledges committed visits. The React/TypeScript interface loads on demand inside Tauri. Pure timer math, interval unions and reports live in `src/domain`. Earlier web planning documents describe the original workspace.

Developers need Windows x64, Node.js 24 or newer, npm, Rust MSVC, Visual Studio C++ Build Tools, Windows SDK and WebView2. In PowerShell at the repository root run

```powershell
npm ci
npm run typecheck
npm run test:run
npm run build
node extensions/browser/build.mjs --desktop
npx --no-install vitest run --config extensions/browser/vitest.config.ts
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

For local development, quit the development copy and disconnect its host before `npm run desktop`. For distribution run `./src-tauri/release.ps1`. It builds the optimized app, an unsigned NSIS installer, matching browser extension and dependency notices in `release/`. The public manifest key is an identifier for unpacked builds. A future store submission must use the store-assigned identity.

## Limitations and licensing

Window visibility and possible picture-in-picture are geometry estimates and cannot measure attention. Visits without a matching foreground browser appear under **Browser (unknown)**. Very rapid switches may be missed. Muted playback and players without Windows media sessions may be missed. Sudden shutdown can lose a few seconds since the last checkpoint. Timezone changes can shift historical local-day boundaries. Windows sign-in, sleep, multi-monitor configurations and upgrades should be verified on clean Windows machines before distribution.

No project license has been selected. Third-party licenses remain with their respective components. See [Third-party notices](THIRD_PARTY.md).
