import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { flatten, type FlatSlice } from "@/lib/activity";
import { catColor, type Category, type Segment } from "@/lib/data";

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export function DayNav({ day, setDay }: { day: Date; setDay: (d: Date) => void }) {
  const shift = (n: number) => setDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + n));
  const isToday = day.toDateString() === new Date().toDateString();
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="ghost" onClick={() => shift(-1)} aria-label="Previous day"><ChevronLeft className="size-4" /></Button>
      <span className="min-w-28 text-center text-sm">{isToday ? "Today" : day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
      <Button size="icon" variant="ghost" onClick={() => shift(1)} disabled={isToday} aria-label="Next day"><ChevronRight className="size-4" /></Button>
    </div>
  );
}

export function Metric({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="panel p-4" title={hint}>
      <div className="eyebrow">{label}</div>
      <div className="num mt-2 text-2xl font-medium">{value}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="mt-1 text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function sliceColor(sl: FlatSlice, cats: Map<string, Category>) {
  const s = sl.segment;
  if (s.state === "idle") return "var(--idle)";
  if (s.state === "sleep") return "var(--sleep)";
  if (s.state === "paused") return "transparent";
  return catColor(s.category_id ? cats.get(s.category_id) : null);
}

/** 24-hour strip of the flattened timeline for a day. */
export function DayStrip({ day, segments, categories, onSelect }: {
  day: Date; segments: Segment[]; categories: Category[]; onSelect?: (s: Segment) => void;
}) {
  const from = day.getTime();
  const to = from + 86400000;
  const slices = flatten(segments as never, from, to);
  const cats = new Map(categories.map((c) => [c.id, c]));
  return (
    <div>
      <div className="relative h-10 overflow-hidden rounded bg-muted">
        {slices.map((sl, i) => (
          <button
            key={i}
            onClick={() => onSelect?.(sl.segment as unknown as Segment)}
            className="absolute inset-y-0 transition-opacity hover:opacity-80"
            style={{ left: `${((sl.start - from) / 86400000) * 100}%`, width: `max(1px, ${((sl.end - sl.start) / 86400000) * 100}%)`, background: sliceColor(sl, cats) }}
            title={`${sl.segment.domain ?? sl.segment.app_name ?? sl.segment.state} · ${new Date(sl.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
          />
        ))}
      </div>
      <div className="num mt-1.5 flex justify-between text-[10px] text-muted-foreground">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => <span key={h}>{String(h).padStart(2, "0")}</span>)}
      </div>
    </div>
  );
}
