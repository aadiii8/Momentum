# Automatic tracking data flow

## M2.3 implemented behavior

The worker listens synchronously to activation, active URL changes and load completion, removal, replacement, attach/detach, focus, bounds, window removal, initialization, startup, installation and checkpoint events. Window focus and bounds events trigger one debounced 500 ms recheck because browser focus can settle late on restore. Popup status refreshes each second while open. No other UI needs to be open.

1. Capture wall-clock time and serialize commands through a promise queue. Discard superseded ordinary foreground observations. Preserve queued idle and lock boundaries. A focus-loss signal closes the interval even if a new window has since gained focus.
2. Only while enabled, require active device state and check the actual focus flag of the last focused window. Reject minimized, private and non-normal windows. Query only its active tab. Reject missing, private or discarded tabs. A disappearing window fails closed.
3. Parse HTTP(S) URLs transiently. Reject credentials, IP literals, local and unknown suffixes. Normalize with URL hostname parsing and the bundled tldts public suffix list including private suffixes. Thus www.youtube.com becomes youtube.com, a.b.co.uk becomes b.co.uk and site.github.io retains its tenant. Do not query DNS. Public names pointing at private networks cannot be distinguished. User-defined exclusions are deferred.
4. Within one IndexedDB transaction, retain the active ID on a repeated domain and advance verifiedAt. On switch, closure without replacement, pause, focus loss or ineligible destination, add a positive half-open interval and clear or replace the active record. A failed transaction rolls back both writes. A later event reads the last committed state. No overlapping interval can start before lastEnd.
5. Restore the enabled flag and active state on worker wake. A changed storage.session marker, backward jump or gap greater than 75 seconds closes at the previous checkpoint. Start fresh only on eligible evidence. Otherwise credit the time between observations. Hardware sleep can delay [alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms). Never credit a fixed amount per alarm. The worker rechecks alarm registration at initialization and preference changes.
6. Query intervals ending after local midnight and intersect with midnight through now. Include the verified live slice once. Current session shows the whole live interval even across midnight. The popup ignores old responses when toggling tracking.

### Idle, lock and recovery

- The idle listener uses 60 seconds. When Chromium reports idle, subtract the detection minute from the open interval, clamped to its start. The live total can decrease. Already completed records stay intact. Lock ends the open interval immediately at observation time.
- A fresh idle query precedes foreground selection, including after worker wake. Unknown state closes at the last verified checkpoint. An active event after a missed lock breaks stale continuity. Manual pause remains off. Resume requires both active state and a focused eligible site.
- An alarm delayed more than 15 seconds invalidates an open interval last verified before its scheduled time. A later check does not double-credit a missed tick. A 75-second maximum gap covers one normal minute plus scheduling jitter.
- Idle measures system input rather than attention. Quiet reading or video can be excluded. Short sleeps without a lock signal can count, delayed events can skew boundaries and conservative cutoffs can lose time. Browser profiles remain independent. Physical lock, sleep and restore still require isolated browser testing.

## M2.4 local delivery

1. Pair from Settings and approve in the [extension popup](../../extensions/browser/README.md#pair-with-the-local-preview). The app polls for approval every two seconds. Upon approval it pulls on focus and every 30 seconds, draining backlog in batches separated by 1.5 seconds. A single in-flight request chain prevents concurrent pulls per client. Disconnect or expiry ends the session.
2. Completed extension intervals form the durable queue, including pre-pairing history. Positive nonoverlapping intervals have strictly increasing end times per producer. Read up to 100 after the last acknowledged row using the end-time index. An opaque random receipt in storage.session binds the exact ordered IDs to the approved session for 60 seconds. A subsequent pull replaces the offer.
3. Validate strict versioned envelopes, normalized domains, UUIDs, positive durations, ordering and producer consistency. In a single transaction, insert new intervals and permanent per-record receipts into the web repository. Skip identical replays. Reject conflicting content atomically. The separate repository never writes manual data.
4. After commit only, acknowledge the offer. Verify the session, receipt, expiry and exact queue prefix in the worker before advancing the durable cursor transactionally. Duplicate acknowledgement of the current offer is safe. No caller can supply a timestamp or arbitrary IDs. The source history remains intact for popup totals.
5. A failed transaction leaves pending data available. A lost acknowledgement causes either a replay or continuation from the saved checkpoint. Retry transport or storage failures with backoff from two to 30 seconds. Quota failures can prevent writes. At 50,000 outstanding rows, pause before starting another interval. Resume manually after delivery. History is kept by default. Uninstalling can lose unsynced data. Clearing the web database does not rewind the extension cursor.

Pairing is local delivery, not backup. Manual records and web v1 backup/reset are unchanged. Websites has its own report.

## M2.5 privacy and classification

1. Check exclusions in the same transaction as foreground transitions. Excluding a site removes its open and completed visits. Erasing all visits also pauses collection. Preserve the end time of a legacy delivery cursor before removing any potential checkpoint row.
2. Filter expired visits before delivery and on import. Expired incoming rows get receipts but no interval. Web deletion and expiry preserve receipts and remove mappings when no visits remain. Prune both copies independently on startup, hourly when available and during review. No automatic expiry applies until an explicit limit is chosen.
3. Review imported domains in Settings and associate each with an existing project ID. Classification follows that project's current value across retained visits. Deleting imported history disconnects the current tab. Exclusions affect only the extension. Revoke pairing and clean up both copies separately.

## M2.6 website reports

1. Subscribe only while Reports > Websites is open. Read imported visits and project mappings together. Use the startedAt index up to the exclusive range end, then filter by end time to include earlier multi-day visits and respect retention. This can scan older history. Imports, mapping changes and deletions update the open report.
2. Resolve the current active project or show Unclassified. Split absolute timestamps at successive local midnights in the viewing timezone. Days can be 23 or 25 hours. Browser visits have no manual minimum-duration filter.
3. Count the union of visits across profiles. Attribute contested time to the earliest start, breaking equal starts by ascending canonical domain. Apply the same attribution to the site and daily totals.
4. Use the existing manual report's qualifying completed activities and completed or stopped focus sessions. Subtract pauses from each, merge overlapping spans and intersect with browsing time once. Browser only equals browser time minus overlap. No automatic time enters Summary, Detailed, goals or backups.
