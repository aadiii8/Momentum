import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { computeMetrics, flatten, fmtDuration } from "@/lib/activity";
import { addDays, dayKey, startOfDay, useCategories, useSegments, useTasks } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [{ title: "Reports — Momentum" }, { name: "description", content: "Summaries and exports of your time." }] }),
  component: Reports,
});

function Reports() {
  const today = startOfDay(new Date());
  const [fromS, setFrom] = useState(dayKey(addDays(today, -6)));
  const [toS, setTo] = useState(dayKey(today));
  const from = new Date(fromS + "T00:00");
  const end = addDays(new Date(toS + "T00:00"), 1);
  const { data: cats = [] } = useCategories();
  const { data: segs = [] } = useSegments(from, end);
  const { data: tasks = [] } = useTasks();
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const m = computeMetrics(flatten(segs as never, from.getTime(), end.getTime()), cats);
  const done = tasks.filter((t) => t.completed_at && Date.parse(t.completed_at) >= from.getTime() && Date.parse(t.completed_at) < end.getTime());

  function exportCsv() {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["start", "end", "minutes", "state", "source", "app", "domain", "category", "title"].join(",")];
    for (const s of segs) lines.push([s.started_at, s.ended_at, ((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000).toFixed(1), s.state, s.source, s.app_name, s.domain, s.category_id ? catName.get(s.category_id) : "", s.title].map(esc).join(","));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `momentum-${fromS}-to-${toS}.csv`;
    a.click();
  }

  return (
    <>
      <PageHeader title="Reports" sub="A plain summary for any date range.">
        <Input type="date" className="w-40" value={fromS} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-muted-foreground">→</span>
        <Input type="date" className="w-40" value={toS} onChange={(e) => setTo(e.target.value)} />
        <Button variant="secondary" onClick={exportCsv} disabled={!segs.length}>Export CSV</Button>
      </PageHeader>
      <div className="panel divide-y text-sm">
        {[
          ["Active computer time", fmtDuration(m.activeMs)],
          ["Focus time", fmtDuration(m.focusMs)],
          ["Idle time", fmtDuration(m.idleMs)],
          ["Sleep detected", fmtDuration(m.sleepMs)],
          ["Tasks completed", String(done.length)],
          ...cats.filter((c) => m.byCategory[c.id]).map((c) => [c.name, fmtDuration(m.byCategory[c.id] ?? 0)]),
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between px-5 py-3"><span className="text-muted-foreground">{k}</span><span className="num">{v}</span></div>
        ))}
      </div>
      {done.length > 0 && (
        <section className="mt-6">
          <div className="eyebrow mb-2">Completed tasks</div>
          <ul className="panel divide-y text-sm">{done.map((t) => <li key={t.id} className="px-5 py-2.5">{t.title}</li>)}</ul>
        </section>
      )}
    </>
  );
}
