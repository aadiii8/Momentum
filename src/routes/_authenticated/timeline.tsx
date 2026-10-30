import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { DayNav, DayStrip, Empty, PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Checkbox } from "@/components/ui/checkbox";
import { fmtDuration } from "@/lib/activity";
import { addDays, catColor, startOfDay, useCategories, useDelete, useSegments, useTasks, useUpsert, type Segment } from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/timeline")({
  head: () => ({ meta: [{ title: "Timeline — Momentum" }, { name: "description", content: "Review and correct your day." }] }),
  component: Timeline,
});

const hm = (s: string) => new Date(s).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function Timeline() {
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Segment | null>(null);
  const [creating, setCreating] = useState(false);
  const { data: cats = [] } = useCategories();
  const { data: segs = [], isLoading } = useSegments(day, addDays(day, 1));
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const unclassified = cats.find((c) => c.name === "Unclassified");

  // Group adjacent rows with same label + category for readability.
  const rows: Segment[][] = [];
  for (const s of segs) {
    if (filter === "unclassified" && s.category_id && s.category_id !== unclassified?.id) continue;
    if (filter !== "all" && filter !== "unclassified" && s.category_id !== filter) continue;
    const last = rows[rows.length - 1]?.[0];
    const prev = rows[rows.length - 1]?.at(-1);
    if (last && prev && last.state === s.state && last.category_id === s.category_id && (last.domain ?? last.app_name) === (s.domain ?? s.app_name) && Date.parse(s.started_at) - Date.parse(prev.ended_at) < 60000)
      rows[rows.length - 1]!.push(s);
    else rows.push([s]);
  }

  return (
    <>
      <PageHeader title="Timeline" sub="Every recorded block for the day. Select one to edit.">
        <DayNav day={day} setDay={setDay} />
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            <SelectItem value="unclassified">Needs review</SelectItem>
            {cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={() => setCreating(true)}>Add time entry</Button>
      </PageHeader>

      <div className="panel p-5"><DayStrip day={day} segments={segs} categories={cats} onSelect={setSelected} /></div>

      <div className="panel mt-6 divide-y">
        {isLoading ? <div className="p-6 text-sm text-muted-foreground">Loading…</div> :
          rows.length === 0 ? <div className="p-6"><Empty title="Nothing recorded">Connect the browser tracker in Settings or add a manual entry.</Empty></div> :
          rows.map((g) => {
            const s = g[0]!;
            const endAt = g[g.length - 1]!.ended_at;
            const ms = g.reduce((a, x) => a + Date.parse(x.ended_at) - Date.parse(x.started_at), 0);
            const c = s.category_id ? catMap.get(s.category_id) : undefined;
            const label = s.state !== "active" ? (s.state === "idle" ? "Idle" : s.state === "sleep" ? "System sleep" : "Paused") : s.domain ?? s.app_name ?? "Manual entry";
            return (
              <button key={s.id} onClick={() => setSelected(s)} className="flex w-full items-center gap-4 px-5 py-2.5 text-left text-sm hover:bg-accent/50">
                <span className="num w-28 shrink-0 text-xs text-muted-foreground">{hm(s.started_at)} – {hm(endAt)}</span>
                <span className="size-2 shrink-0 rounded-sm" style={{ background: s.state === "idle" ? "var(--idle)" : s.state === "sleep" ? "var(--sleep)" : catColor(c) }} />
                <span className="min-w-0 flex-1 truncate">{label}{s.title && s.state === "active" && <span className="text-muted-foreground"> · {s.title}</span>}</span>
                <span className="text-xs text-muted-foreground">{s.state === "active" ? c?.name ?? "Unclassified" : ""}{s.edited && " · edited"}</span>
                <span className="num w-16 text-right text-xs">{fmtDuration(ms)}</span>
              </button>
            );
          })}
      </div>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent>{selected && <Detail seg={selected} onDone={() => setSelected(null)} />}</SheetContent>
      </Sheet>
      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent><ManualEntry day={day} onDone={() => setCreating(false)} /></SheetContent>
      </Sheet>
    </>
  );
}

function Detail({ seg, onDone }: { seg: Segment; onDone: () => void }) {
  const { data: cats = [] } = useCategories();
  const { data: tasks = [] } = useTasks();
  const [category, setCategory] = useState(seg.category_id ?? "");
  const [taskId, setTaskId] = useState(seg.task_id ?? "none");
  const [notes, setNotes] = useState(seg.notes ?? "");
  const [applyFuture, setApplyFuture] = useState(false);
  const update = useUpsert("activity_segments", ["segments"]);
  const del = useDelete("activity_segments", ["segments"]);
  const addRule = useUpsert("classification_rules", ["rules"]);

  async function save() {
    await update.mutateAsync({ id: seg.id, category_id: category || null, task_id: taskId === "none" ? null : taskId, notes: notes || null, edited: true });
    if (applyFuture && category && (seg.domain || seg.app_name)) {
      await addRule.mutateAsync({ match_type: seg.domain ? "domain" : "app_name", pattern: (seg.domain ?? seg.app_name)!, category_id: category, priority: 10 });
    }
    toast.success("Entry updated");
    onDone();
  }

  async function split() {
    const mid = new Date((Date.parse(seg.started_at) + Date.parse(seg.ended_at)) / 2).toISOString();
    const { data } = await supabase.auth.getUser();
    const { id: _i, created_at: _c, device_id: _d, ...rest } = seg;
    await supabase.from("activity_segments").update({ ended_at: mid, edited: true }).eq("id", seg.id);
    await supabase.from("activity_segments").insert({ ...rest, started_at: mid, user_id: data.user!.id, source: seg.source, edited: true });
    update.reset();
    toast.success("Split into two entries");
    onDone();
    location.reload();
  }

  return (
    <>
      <SheetHeader><SheetTitle>{seg.domain ?? seg.app_name ?? (seg.state === "active" ? "Manual entry" : seg.state)}</SheetTitle></SheetHeader>
      <div className="mt-4 space-y-4 px-4 text-sm">
        <dl className="grid grid-cols-2 gap-y-2 text-muted-foreground">
          <dt>Start</dt><dd className="num text-foreground">{hm(seg.started_at)}</dd>
          <dt>End</dt><dd className="num text-foreground">{hm(seg.ended_at)}</dd>
          <dt>Duration</dt><dd className="num text-foreground">{fmtDuration(Date.parse(seg.ended_at) - Date.parse(seg.started_at))}</dd>
          <dt>Source</dt><dd className="text-foreground capitalize">{seg.source}</dd>
          <dt>State</dt><dd className="text-foreground capitalize">{seg.state}</dd>
          {seg.url && (<><dt>URL</dt><dd className="truncate text-foreground" title={seg.url}>{seg.url}</dd></>)}
          {seg.title && (<><dt>Title</dt><dd className="truncate text-foreground" title={seg.title}>{seg.title}</dd></>)}
          <dt>History</dt><dd className="text-foreground">{seg.edited ? "Edited by you" : "Original record"}</dd>
        </dl>
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger><SelectValue placeholder="Unclassified" /></SelectTrigger>
            <SelectContent>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {(seg.domain || seg.app_name) && (
          <label className="flex items-center gap-2"><Checkbox checked={applyFuture} onCheckedChange={(v) => setApplyFuture(!!v)} />Apply to future {seg.domain ?? seg.app_name} activity</label>
        )}
        <div className="space-y-1.5">
          <Label>Task</Label>
          <Select value={taskId} onValueChange={setTaskId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {tasks.filter((t) => t.status !== "done").map((t) => <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save}>Save</Button>
          <Button variant="secondary" onClick={split}>Split in half</Button>
          <Button variant="ghost" className="text-destructive" onClick={async () => { if (confirm("Delete this entry?")) { await del.mutateAsync(seg.id); onDone(); } }}>Delete</Button>
        </div>
      </div>
    </>
  );
}

function ManualEntry({ day, onDone }: { day: Date; onDone: () => void }) {
  const { data: cats = [] } = useCategories();
  const base = new Date(day); base.setHours(new Date().getHours() - 1, 0, 0, 0);
  const [start, setStart] = useState(toLocalInput(base));
  const [end, setEnd] = useState(toLocalInput(new Date(base.getTime() + 3600000)));
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState("");
  const create = useUpsert("activity_segments", ["segments"]);
  async function save() {
    const a = new Date(start), b = new Date(end);
    if (!(b > a)) { toast.error("End must be after start"); return; }
    await create.mutateAsync({ source: "manual", state: "active", started_at: a.toISOString(), ended_at: b.toISOString(), app_name: label || "Manual entry", category_id: category || null, edited: true });
    toast.success("Entry added");
    onDone();
  }
  return (
    <>
      <SheetHeader><SheetTitle>Add time entry</SheetTitle></SheetHeader>
      <div className="mt-4 space-y-4 px-4">
        <div className="space-y-1.5"><Label>What</Label><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Reading, lecture, offline study…" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Start</Label><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>End</Label><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        </div>
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Button onClick={save}>Add entry</Button>
      </div>
    </>
  );
}
