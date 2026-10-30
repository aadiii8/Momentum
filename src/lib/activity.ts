// Pure helpers for turning raw activity observations into a single,
// non-overlapping timeline and derived metrics. No fake data lives here.

export type SegmentState = "active" | "idle" | "sleep" | "paused";
export type SegmentSource = "browser" | "desktop" | "manual";

export interface RawSegment {
  id: string;
  source: SegmentSource;
  state: SegmentState;
  started_at: string;
  ended_at: string;
  category_id: string | null;
  app_name?: string | null;
  domain?: string | null;
  title?: string | null;
}

export interface FlatSlice {
  start: number;
  end: number;
  segment: RawSegment;
}

// Higher wins when observations overlap. Manual corrections beat automatic
// ones; the browser extension is more specific than the desktop app for the
// same interval (desktop says "Chrome", extension says "github.com").
const SOURCE_RANK: Record<SegmentSource, number> = { manual: 3, browser: 2, desktop: 1 };
// Non-active states always override active time in the same interval.
const STATE_RANK: Record<SegmentState, number> = { sleep: 30, paused: 20, idle: 10, active: 0 };

const rank = (s: RawSegment) => STATE_RANK[s.state] + SOURCE_RANK[s.source];

/**
 * Collapse overlapping observations into one timeline so the same minute is
 * never counted twice. Optionally clip to [from, to).
 */
export function flatten(segments: RawSegment[], from?: number, to?: number): FlatSlice[] {
  const points = new Set<number>();
  const items = segments
    .map((s) => {
      let a = Date.parse(s.started_at);
      let b = Date.parse(s.ended_at);
      if (from !== undefined) a = Math.max(a, from);
      if (to !== undefined) b = Math.min(b, to);
      return { a, b, s };
    })
    .filter((x) => x.b > x.a);
  for (const x of items) {
    points.add(x.a);
    points.add(x.b);
  }
  const sorted = [...points].sort((p, q) => p - q);
  const out: FlatSlice[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    let best: RawSegment | null = null;
    for (const x of items) {
      if (x.a <= start && x.b >= end && (!best || rank(x.s) > rank(best))) best = x.s;
    }
    if (!best) continue;
    const last = out[out.length - 1];
    if (last && last.segment.id === best.id && last.end === start) last.end = end;
    else out.push({ start, end, segment: best });
  }
  return out;
}

export interface CategoryInfo {
  id: string;
  name: string;
  counts_focus: boolean;
}

export interface Metrics {
  activeMs: number;
  focusMs: number;
  idleMs: number;
  sleepMs: number;
  byCategory: Record<string, number>; // category id or "none"
  byApp: Record<string, number>;
  byDomain: Record<string, number>;
}

export function computeMetrics(slices: FlatSlice[], categories: CategoryInfo[]): Metrics {
  const cat = new Map(categories.map((c) => [c.id, c]));
  const m: Metrics = { activeMs: 0, focusMs: 0, idleMs: 0, sleepMs: 0, byCategory: {}, byApp: {}, byDomain: {} };
  for (const sl of slices) {
    const d = sl.end - sl.start;
    const s = sl.segment;
    if (s.state === "idle") { m.idleMs += d; continue; }
    if (s.state === "sleep") { m.sleepMs += d; continue; }
    if (s.state === "paused") continue;
    m.activeMs += d;
    const key = s.category_id ?? "none";
    m.byCategory[key] = (m.byCategory[key] ?? 0) + d;
    const c = s.category_id ? cat.get(s.category_id) : undefined;
    if (c?.counts_focus) m.focusMs += d;
    if (s.app_name) m.byApp[s.app_name] = (m.byApp[s.app_name] ?? 0) + d;
    if (s.domain) m.byDomain[s.domain] = (m.byDomain[s.domain] ?? 0) + d;
  }
  return m;
}

export function categoryMs(m: Metrics, categories: CategoryInfo[], name: string) {
  const c = categories.find((x) => x.name === name);
  return c ? (m.byCategory[c.id] ?? 0) : 0;
}

export function fmtDuration(ms: number) {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return ms > 0 ? "<1m" : "0m";
  const h = Math.floor(mins / 60);
  const r = mins % 60;
  return h ? `${h}h ${r.toString().padStart(2, "0")}m` : `${r}m`;
}

// ---------- Classification ----------
export interface Rule {
  match_type: "domain" | "app_name" | "url_pattern" | "title_pattern";
  pattern: string;
  category_id: string | null;
  exclude: boolean;
  priority: number;
}

function wildcard(pattern: string, value: string) {
  const re = new RegExp(
    "^" + pattern.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
    "i",
  );
  return re.test(value);
}

export function matchRule(
  rules: Rule[],
  obs: { domain?: string | null; app_name?: string | null; url?: string | null; title?: string | null },
): Rule | null {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority);
  for (const r of sorted) {
    const p = r.pattern.trim().toLowerCase();
    if (!p) continue;
    if (r.match_type === "domain" && obs.domain) {
      const d = obs.domain.toLowerCase();
      if (d === p || d.endsWith("." + p)) return r;
    }
    if (r.match_type === "app_name" && obs.app_name && obs.app_name.toLowerCase() === p) return r;
    if (r.match_type === "url_pattern" && obs.url && wildcard(p.includes("*") ? p : `*${p}*`, obs.url)) return r;
    if (r.match_type === "title_pattern" && obs.title && obs.title.toLowerCase().includes(p)) return r;
  }
  return null;
}
