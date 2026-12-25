# Phase 2 — Automatic browser activity tracking

Target Brave, Chrome, Edge and compatible Chromium browsers. Keep all data local. Firefox and desktop work are outside this phase. M2.7 release verification is in progress.

| Milestone | Scope and exit checks | Status |
| --- | --- | --- |
| M2.1 | Extension foundation. Build MV3, verify disabled popup and worker handshake, document API choices and recovery. | Complete |
| M2.2 | Automatic active tab tracking. Opt-in only, foreground selection, safe domain extraction, pause and built-in exclusions, local interval repository. Test navigation, rapid switches, closure, private mode and duplicate events. | Complete |
| M2.3 | Idle detection and tracking accuracy. Test idle, lock, sleep, alarms, worker restart, clock changes and multiple windows. | Implemented, automated verification only |
| M2.4 | Local data integration. Pair the app, validate permissions and sender, test offline queues, replay, lost receipts and interrupted imports. Preserve manual data and v1 backups. | Implemented, simulated transport verification |
| M2.5 | Classification and privacy controls. Review mappings, exclusions, retention, deletion and revocation. | Implemented, automated verification only |
| M2.6 | Automatic tracking reports. Separate sources, deduplicate overlap and test midnight and timezone transitions. | Implemented, automated verification only |
| M2.7 | Reliability and release verification. Validate supported browsers, permission prompts, resource use, quotas, upgrades, recovery and privacy. Publishing requires separate approval. | [Verification in progress](../../extensions/browser/README.md#release-checks) |

[Design](../architecture/BROWSER_EXTENSION_DESIGN.md) · [Data flow](../architecture/AUTOMATIC_TRACKING_DATA_FLOW.md) · [Build and installation](../../extensions/browser/README.md)
