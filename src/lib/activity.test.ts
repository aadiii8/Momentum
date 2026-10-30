import { describe, it, expect } from "vitest";
import { flatten, computeMetrics, matchRule, type RawSegment } from "./activity";

const t = (min: number) => new Date(Date.UTC(2026, 0, 1, 9, min)).toISOString();
const seg = (id: string, source: RawSegment["source"], a: number, b: number, extra: Partial<RawSegment> = {}): RawSegment => ({
  id, source, state: "active", started_at: t(a), ended_at: t(b), category_id: "code", ...extra,
});
const cats = [{ id: "code", name: "Coding", counts_focus: true }, { id: "fun", name: "Entertainment", counts_focus: false }];

describe("timeline flattening", () => {
  it("does not double count desktop and browser observations of the same 20 minutes", () => {
    const m = computeMetrics(flatten([seg("d", "desktop", 0, 20), seg("b", "browser", 0, 20)]), cats);
    expect(m.activeMs).toBe(20 * 60000);
  });
  it("excludes idle time from active and focus time", () => {
    const m = computeMetrics(flatten([seg("d", "desktop", 0, 30), seg("i", "desktop", 10, 20, { state: "idle" })]), cats);
    expect(m.activeMs).toBe(20 * 60000);
    expect(m.focusMs).toBe(20 * 60000);
    expect(m.idleMs).toBe(10 * 60000);
  });
  it("excludes sleep from active time", () => {
    const m = computeMetrics(flatten([seg("s", "desktop", 0, 60, { state: "sleep" })]), cats);
    expect(m.activeMs).toBe(0);
    expect(m.sleepMs).toBe(60 * 60000);
  });
  it("non-focus categories do not count toward focus", () => {
    const m = computeMetrics(flatten([seg("y", "browser", 0, 15, { category_id: "fun" })]), cats);
    expect(m.focusMs).toBe(0);
    expect(m.activeMs).toBe(15 * 60000);
  });
});

describe("classification rules", () => {
  const rules = [
    { match_type: "domain" as const, pattern: "youtube.com", category_id: "fun", exclude: false, priority: 0 },
    { match_type: "url_pattern" as const, pattern: "youtube.com/*tutorial*", category_id: "learn", exclude: false, priority: 5 },
  ];
  it("matches subdomains", () => {
    expect(matchRule(rules, { domain: "m.youtube.com", url: "https://m.youtube.com/watch" })?.category_id).toBe("fun");
  });
  it("higher priority rule wins", () => {
    expect(matchRule(rules, { domain: "youtube.com", url: "https://youtube.com/tutorial-react" })?.category_id).toBe("learn");
  });
  it("unknown activity returns no rule", () => {
    expect(matchRule(rules, { domain: "example.org" })).toBeNull();
  });
});
