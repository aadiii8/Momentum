# Momentum Chromium extension · M2.7 verification

Automatic website tracking starts **off**. The MV3 worker runs independently of the web app. Test in an isolated profile. Tracking stops on lock or after 60 seconds without system input. Manual pause persists until explicitly enabled.

## Build and verify

Use the repository root, existing npm lockfile and Node toolchain. On a fresh checkout run `npm ci`. Then run these in order.

```sh
npx --no-install tsc -p extensions/browser/tsconfig.json
npx --no-install vitest run --config extensions/browser/vitest.config.ts
node extensions/browser/build.mjs
```

The build type-checks and bundles the popup and worker with Vite independently of the web build. It checks the manifest permission list, MV3 settings, PNG sizes and output inventory.

## Try it

1. Open `brave://extensions`, `chrome://extensions` or `edge://extensions` in a test profile. Enable Developer mode and choose **Load unpacked**. Select `extensions/browser/dist`. Reload the extension after rebuilding.
2. Review the requested permissions. Tabs makes URL metadata available for domain selection. Storage holds a browser session marker. Alarms verify continuity once a minute while enabled. The new idle permission checks device activity without collecting input. Reload after updating and review the permission prompt. No host or history permission is requested.
3. Open the Momentum toolbar popup. Choose **Enable tracking**. A focused HTTP(S) site shows the current registrable domain, session time and local-day total. Other contexts show a waiting state. The preference survives restart. **Pause tracking** closes the interval and keeps previous totals.
4. With the web app closed, switch from GitHub to YouTube, focus another normal window, minimize all browser windows, return and pause. Compare the popup with timestamps in DevTools. Let the worker suspend with its inspector closed before checking recovery.
5. Inspect the worker from the extension management page. In DevTools open Application → IndexedDB → `momentum_browser`. Refresh the `intervals` and `state` stores. Expect one producer, unique interval IDs, no overlap, no URL paths and no active record after pause. Never share your real browsing records.

## Pair with the local preview

1. Build with `node extensions/browser/build.mjs` and reload the unpacked extension. Build the web app with `npm run build` and serve it with `npm run preview -- --port 4173 --strictPort`. Use the same Chromium profile for both.
2. On [Settings](http://localhost:4173/settings), open the extension popup, expand **Connect to Momentum** and copy the extension ID. Check it against the ID on the browser extension management page.
3. Paste the ID into **Browser extension** in Settings and choose **Pair extension**. Within 90 seconds reopen the popup in that tab. Verify the local app is yours before choosing **Approve for 15 minutes**. Reject unexpected requests.
4. Settings shows the number newly imported this session. Completed intervals sync while this document is open, including across app navigation. The current live interval stays in the extension. Disconnect on either side to end access. A reload or expiry requires fresh pairing. If a tab closed unexpectedly, use Disconnect or Reject in the popup before pairing again.
5. Verify in web DevTools under Application → IndexedDB → `momentum_browser_imports` → `intervals` and `receipts`. Review imported visits in Reports > Websites. The manual timesheet and Summary stay unchanged. Pairing does not start tracking.

Local pairing requires Chromium external messaging. The dev server on 5173, other origins and separate profiles are unsupported. Check the extension ID and build if the channel is unavailable. The `--release` build intentionally omits localhost messaging and popup pairing. Rebuild without the flag for local development.

## Accuracy checks

In a test profile, leave a focused website untouched for over a minute, then return. Check the completed interval ends near the last input and the new interval begins on return. Repeat with screen lock, sleep, a different focused window and manual pause. Close the worker inspector during suspension tests. A late alarm or a missed interval can cut time back to the last verified checkpoint. Passive reading or playback can be considered idle.

## Data boundaries

The extension stores domain and timing history locally under the selected retention policy. It delivers completed records only to an approved local session. At 50,000 outstanding intervals, the next website start pauses collection until you sync and enable again. Acknowledged intervals are retained locally by default. Clearing web site data does not replay previous deliveries. The web app's v1 JSON backup excludes extension records. Incognito, internal pages, IPs, localhost, unsupported schemes and unknown public suffixes are excluded. Network location behind a public hostname is not checked. Short sleep periods can count as browsing. Gaps over 75 seconds are dropped after the last verified checkpoint.

See the [design](../../docs/architecture/BROWSER_EXTENSION_DESIGN.md) and [state transitions](../../docs/architecture/AUTOMATIC_TRACKING_DATA_FLOW.md).

## Website privacy

- Expand **Website privacy**. Enter a public hostname and review the registrable domain before confirming. For example, excluding www.example.org discards the active visit and deletes all extension visits for example.org and its subdomains, including pending deliveries. The domain remains on the exclusion list until you allow it again. Allowing resumes eligibility for future visits only.
- **Pause and delete history** discards the open visit, pauses tracking and erases completed extension visits. Exclusions and retention preferences survive. Changing these settings revokes the current pairing. Disconnect alone leaves history and tracking consent unchanged.
- In Momentum Settings open **Website rules and privacy**. Refresh after importing. Assign an active project to inherit its classification, select Unclassified to remove a mapping, or confirm deletion of one site's imports or all imports. Disconnect any other paired tab first. Visits already delivered or in transit can remain in the app after extension deletion.
- Both copies default to forever. Each independently supports 7, 30 or 90 rolling days by visit end time. Limits include unsynced extension visits. Cleanup runs on startup, hourly while available and on review. Closed or suspended browsers can delay cleanup. Removing a limit cannot restore expired visits. Domain-free receipt IDs remain to prevent replay.

## Release checks

The optional headless harness uses Node 26 and playwright-core 1.66.1, installed outside the project with NODE_PATH pointing to its node_modules. Install the matching Chromium binary through the Playwright CLI. Run the production preview on port 4173 first. Each run creates a disposable browser profile, serves synthetic visits locally and restarts the browser. If the machine is idle, the harness checks that tracking is blocked before simulating active status in the test worker.

- After a normal build run `node extensions/browser/verify.mjs`. Add `--brave` for installed Brave, `--edge` to test installed Edge or `--capacity` to insert 50,000 synthetic pending rows. Only use MOMENTUM_PREVIOUS_DIST with a trusted older local build to exercise an in-place upgrade.
- After building with `--release` run `node extensions/browser/verify.mjs --release` to check that local pairing is unavailable. Rebuild normally for local use.
- The 50,000-row Chrome test measured 2.1 seconds for the first status check and 5 and 4 ms for subsequent checks after caching. These single-machine results include a synthetic same-day backlog. The cache holds aggregate numbers only. Queue admission still queries persistent storage.
- Edge 159 retained older worker behavior after replacing unpacked 0.4.0 with 0.5.1 and restarting. A new popup encountering an older worker disables Enable and hides pairing and privacy controls. Existing tracking can still be paused. Explicitly reload the unpacked extension in the browser's extension manager and verify privacy controls before enabling tracking. Do not uninstall to update, as that can lose pending records.
- Release remains pending verification of the upgrade in a normal browser profile, actual install prompts and physical lock and sleep. Automated quota errors use isolated IndexedDB. No user disk is filled to test exhaustion.
