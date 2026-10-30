import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Empty, Metric, PageHeader } from "@/components/app/bits";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { computeMetrics, flatten, fmtDuration } from "@/lib/activity";
import { addDays, catColor, startOfDay, useCategories, useSegments, useTasks } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({ meta: [{ title: "Analytics — Momentum" }, { name: "description", content: "Trends across weeks, months and years." }] }),
  component: Analytics,
});

const RANGES = { week: 7, month: 30, year: 365, five: 365 * 5 } as const;
type R = keyof typeof RANGES;

function Analytics() {
  const [range, setRange] = useState<R>("week");
  const today = startOfDay(new Date());
  const end = addDays(today, 1);
  const from = addDays(end, -RANGES[range]);
  const { data: cats = [] } = useCategories();
  const { data: segs = [] } = useSegments(from, end);
  const { data: tasks = [] } = useTasks();
  const m = computeMetrics(flatten(segs as never, from.getTime(), end.getTime()), cats);
  const tasksDone = tasks.filter((t) => t.completed_at && Date.parse(t.completed_at) >= from.getTime()).length;

  // Buckets: days for week/month, months for year, years for five.
  const buckets: { label: string; a: Date; b: Date }[] = [];
  if (range === "week" || range === "month") {
    for (let i = 0; i < RANGES[range]; i++) { const a = addDays(from, i); buckets.push({ label: String(a.getDate()), a, b: addDays(a, 1) }); }
  } else if (range === "year") {
    for (let i = 11; i >= 0; i--) { const a = new Date(today.getFullYear(), today.getMonth() - i, 1); buckets.push({ label: a.toLocaleDateString(undefined, { month: "short" }), a, b: new Date(a.getFullYear(), a.getMonth() + 1, 1) }); }
  } else {
    for (let i = 4; i >= 0; i--) { const a = new Date(today.getFullYear() - i, 0, 1); buckets.push({ label: String(a.getFullYear()), a, b: new Date(a.getFullYear() + 1, 0, 1) }); }
  }
  const series = buckets.map((bk) => ({ ...bk, m: computeMetrics(flatten(segs as never, bk.a.getTime(), bk.b.getTime()), cats) }));
  const max = Math.max(1, ...series.map((s) => s.m.activeMs));
  const catRows = cats.map((c) => [c, m.byCategory[c.id] ?? 0] as const).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader title="Analytics" sub="All numbers come from recorded activity; idle and sleep are never counted as active.">
        <ToggleGroup type="single" value={range} onValueChange={(v) => v && setRange(v as R)} variant="outline" size="sm">
          <ToggleGroupItem value="week">7 days</ToggleGroupItem>
          <ToggleGroupItem value="month">30 days</ToggleGroupItem>
          <ToggleGroupItem value="year">Year</ToggleGroupItem>
          <ToggleGroupItem value="five">5 years</ToggleGroupItem>
        </ToggleGroup>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Active" value={fmtDuration(m.activeMs)} />
        <Metric label="Focus" value={fmtDuration(m.focusMs)} />
        <Metric label="Focus share" value={m.activeMs ? `${Math.round((m.focusMs / m.activeMs) * 100)}%` : "—"} />
        <Metric label="Tasks done" value={tasksDone} />
      </div>
      {segs.length === 0 ? <div className="mt-6"><Empty title="No activity in this range yet" /></div> : (
        <>
          <section className="panel mt-6 p-5">
            <div className="eyebrow mb-4">Active vs focus</div>
            <div className="flex h-44 items-end gap-1">
              {series.map((s, i) => (
                <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${s.label}: ${fmtDuration(s.m.activeMs)} active, ${fmtDuration(s.m.focusMs)} focus`}>
                  <div className="relative w-full rounded-sm bg-muted" style={{ height: `${(s.m.activeMs / max) * 150 + 2}px` }}>
                    <div className="absolute inset-x-0 bottom-0 rounded-sm bg-primary" style={{ height: `${s.m.activeMs ? (s.m.focusMs / s.m.activeMs) * 100 : 0}%` }} />
                  </div>
                  {(series.length <= 14 || i % 5 === 0) && <span className="num truncate text-[10px] text-muted-foreground">{s.label}</span>}
                </div>
              ))}
            </div>
          </section>
          <section className="panel mt-6 p-5">
            <div className="eyebrow mb-3">By category</div>
            <div className="mb-4 flex h-2 overflow-hidden rounded">
              {catRows.map(([c, v]) => <div key={c.id} style={{ flexGrow: v, background: catColor(c) }} />)}
            </div>
            <ul className="grid gap-2 md:grid-cols-2">
              {catRows.map(([c, v]) => (
                <li key={c.id} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: catColor(c) }} />{c.name}</span>
                  <span className="num text-muted-foreground">{fmtDuration(v)} · {Math.round((v / m.activeMs) * 100)}%</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
