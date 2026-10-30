import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Empty, PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDelete, useGoals, useTasks, useUpsert, type Goal } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/goals")({
  head: () => ({ meta: [{ title: "Goals — Momentum" }, { name: "description", content: "Weekly to five-year goals." }] }),
  component: Goals,
});

const HORIZONS = [["week", "This week"], ["month", "This month"], ["year", "This year"], ["five_year", "Five years"]] as const;

function Goals() {
  const { data: goals = [] } = useGoals();
  const { data: tasks = [] } = useTasks();
  const save = useUpsert("goals", ["goals"]);
  const del = useDelete("goals", ["goals"]);
  const [title, setTitle] = useState("");
  const [horizon, setHorizon] = useState<Goal["horizon"]>("month");
  const [date, setDate] = useState("");

  return (
    <>
      <PageHeader title="Goals" sub="Link tasks to goals to see what moves them." />
      <form className="panel flex flex-wrap gap-2 p-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { save.mutate({ title: title.trim(), horizon, target_date: date || null }); setTitle(""); } }}>
        <Input className="min-w-60 flex-1" placeholder="New goal" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Select value={horizon} onValueChange={(v) => setHorizon(v as Goal["horizon"])}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>{HORIZONS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="date" className="w-40" value={date} onChange={(e) => setDate(e.target.value)} />
        <Button type="submit">Add</Button>
      </form>
      {goals.length === 0 ? <div className="mt-6"><Empty title="No goals yet" /></div> : (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          {HORIZONS.map(([k, l]) => {
            const list = goals.filter((g) => g.horizon === k);
            if (!list.length) return null;
            return (
              <section key={k}>
                <div className="eyebrow mb-2">{l}</div>
                <ul className="space-y-2">
                  {list.map((g) => {
                    const linked = tasks.filter((t) => t.goal_id === g.id);
                    const done = linked.filter((t) => t.status === "done").length;
                    return (
                      <li key={g.id} className="panel group p-4">
                        <div className="flex items-start justify-between gap-2 text-sm">
                          <div>
                            <div className={g.status === "done" ? "text-muted-foreground line-through" : "font-medium"}>{g.title}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">{g.target_date && <span className="num">by {g.target_date} · </span>}{linked.length ? `${done}/${linked.length} linked tasks done` : "No linked tasks"}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="num text-sm">{g.progress}%</span>
                            <button aria-label="Delete goal" onClick={() => del.mutate(g.id)} className="text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"><Trash2 className="size-3.5" /></button>
                          </div>
                        </div>
                        <Slider className="mt-3" value={[g.progress]} max={100} step={5}
                          onValueCommit={([v]) => save.mutate({ id: g.id, progress: v ?? 0, status: v === 100 ? "done" : "active" })} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
