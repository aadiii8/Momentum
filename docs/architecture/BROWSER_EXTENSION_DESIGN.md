# Momentum browser extension design

## M2.5 implementation

The [unpacked build](../../extensions/browser/README.md) targets Chromium browsers including Brave, Chrome and Edge. Firefox is outside scope. Vite bundles two TS entries independently of web Workbox. The popup sends internal enable, pause and status requests. The worker checks sender ID, popup URL and command. It registers listeners synchronously and serializes work in `coordinator.ts`. Collection works independently of the app. Pairing uses external runtime messages only in local builds, without a network service, content script or host grant.

### Permissions and browser APIs

| API | Current access and reason |
| --- | --- |
| [tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs) | Required `tabs` permission makes URL metadata available for automatic tab and navigation transitions without a gesture per website. Chromium can expose title and favicon too. The adapter uses only the selected tab's URL transiently for domain extraction. There is no history permission or history query. |
| [windows](https://developer.chrome.com/docs/extensions/reference/api/windows) | No extra permission. Require a focused normal window, reject minimized or private contexts. |
| [storage](https://developer.chrome.com/docs/extensions/reference/api/storage) | `storage` provides storage.session for a random browser-session marker. This survives a worker wake but changes after restart or extension reload. No sync storage. |
| [alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms) | `alarms` allows a minute checkpoint while enabled and an hourly cleanup when retention is limited. Otherwise a quiet tab can lose its entire interval on shutdown. A tick verifies the current site and never adds a fixed duration. |
| [runtime](https://developer.chrome.com/docs/extensions/reference/api/runtime) | No extra permission for startup, installation and internal messaging. |
| [idle](https://developer.chrome.com/docs/extensions/reference/api/idle) | The idle permission provides active, idle and locked states. Query before selecting a site and listen for changes at a 60-second threshold. No input events or persistent idle history. |

The browser grants tabs at installation. The user separately opts in through the popup. Tracking queries stop while off. Pairing may still check the requesting tab for approval. The [incognito policy](https://developer.chrome.com/docs/extensions/reference/manifest/incognito) is `not_allowed`. No private context, title, path, query, input or screenshot is stored. Treat domain history as sensitive. Both local databases rely on browser storage protections. Neither provides an encrypted archive.

### Local schema

Extension IndexedDB `momentum_browser` v1 uses Dexie and has two stores.

- `state` uses the explicit key `tracker` for enabled preference, producerId, lastEnd and nullable active state (intervalId, session marker, domain, startedAt, verifiedAt).
- `intervals` uses intervalId as primary key and indexes endedAt. [BrowserIntervalV1](../../extensions/browser/shared/tracking.d.ts) contains version 1, source browser, producerId, intervalId, domain, startedAt, endedAt and durationMs. UUIDs distinguish installations and intervals. Times are epoch milliseconds. Completion and state replacement share one transaction.

See [current tracking rules](AUTOMATIC_TRACKING_DATA_FLOW.md) for accuracy limits. No web `momentum_db` changes or v1 backup additions.

## Local integration options for M2.4

The extension and web app have distinct origins. The extension cannot open the web origin's Dexie database. Keep manual activities, projects, focus sessions, goals, settings and JSON v1 unchanged.

| Approach | Trade-off |
| --- | --- |
| **Implemented locally** — [external runtime messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging#external-webpage) | The web page requests batches by extension ID. No injected code or local server. Requires the same browser profile, a known ID, supported origin pattern and explicit pairing. |
| Content script and window.postMessage | Supports discovery but exposes a page bridge to other scripts, needs site access and a second validation boundary. Avoid by default. |
| Explicit local file transfer | Works across profiles without runtime messaging. Requires user action and creates sensitive files. Use a separate versioned format if needed. |
| [Native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) | Future desktop adapter with an installed and allowlisted host. Requires native distribution and permission, deferred to Phase 3. |

### Pairing and trust boundary

- The default unpacked build adds an [externally_connectable](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable) match for `http://localhost:4173/*`. The release build omits it. No new permission is requested. Fail closed if the browser does not support the channel.
- Settings sends a versioned pair request to a manually verified extension ID. A pending request lasts 90 seconds. The packaged popup checks the selected tab and asks for explicit approval. Only one destination is permitted. A random UUID in web memory binds the session to the browser-supplied tab and document IDs for 15 minutes. Session metadata survives worker restarts through storage.session.
- Check the parsed URL and sender origin independently. Reject extension senders, subframes, private tabs, unknown operations, invalid versions and extra fields. Pairing starts from the active Settings tab. Only pull, receipt acknowledgement and disconnect are available after approval. Reject requests longer than 512 serialized characters and limit to 120 requests per worker minute.
- A hostile process serving the same localhost origin or script executing there can impersonate the app. Verify the server, origin and extension ID before approval. Neither credentials nor browsing data belong in URLs or logs. The messaging transport is covered with mocks, pending actual browser testing.
- Extension state key `delivery` stores the last acknowledged interval ID, end time and receipt. The web-side database `momentum_browser_imports` v1 stores immutable intervals and import receipts, each keyed by source, producerId and intervalId. Only the separate import repository opens it. See [delivery rules](AUTOMATIC_TRACKING_DATA_FLOW.md).

### Website policies

Only trusted popup messages can modify the extension state key `privacy`. Exclusions use the same canonical domain rules as foreground observations. The worker revokes pairing before policy changes. External requests cannot edit exclusions or retention. No permissions or database upgrades were added.

The web repository stores the retention period and domain-to-project IDs at the reserved metadata key `[preferences, websites, v1]` in the existing receipts store, disjoint from validated browser UUID keys. Individual delivery receipts remain domain-free. Imported intervals are immutable. Settings resolves project IDs against active categories at review time. Missing and archived projects appear unclassified. An archived mapping can become active again if the project is restored.

### M2.6 reporting boundary

The web app computes [website reports](AUTOMATIC_TRACKING_DATA_FLOW.md#m26-website-reports) from its own imports. The extension requires no new permissions, messages or schema changes. Reopening the report does not request pairing or read the extension's pending queue.
