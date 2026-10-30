<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Architecture rules
- All time metrics go through `flatten()` + `computeMetrics()` in `src/lib/activity.ts` — overlapping desktop/browser/manual observations must never be double counted.
- Trackers (Chrome extension in `extension/`, future desktop app) write only via `POST /api/public/ingest` with a per-device token whose SHA-256 hash is in `devices`; never use user session tokens for trackers.
- After editing `extension/`, rebuild `public/momentum-extension.zip` so the Settings download stays current.
- Never fabricate activity; components without a real data source show "Not connected".
