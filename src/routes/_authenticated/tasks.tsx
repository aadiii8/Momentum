import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Empty, PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useDelete, useGoals, useTasks, useUpsert, type Task } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({ meta: [{ title: "Tasks — Momentum" }, { name: "description", content: "Plan and finish your work." }] }),
  component: Tasks,
});

const STATUSES = [["inbox", "Inbox"], ["planned", "Planned"], ["in_progress", "In progress"], ["done", "Done"]] as const;
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

function Tasks() {
  const { data: tasks = [], isLoading } = useTasks();
  const { data: goals = [] } = useGoals();
  const save = useUpsert("tasks", ["tasks"]);
  const del = useDelete("tasks", ["tasks"]);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("medium");
  const [planned, setPlanned] = useState("");
  const [goal, setGoal] = useState("none");

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    save.mutate({ title: title.trim(), due_date: due || null, priority, planned_minutes: planned ? Number(planned) : null, goal_id: goal === "none" ? null : goal, status: due ? "planned" : "inbox" });
    setTitle(""); setDue(""); setPlanned("");
  }
  const setStatus = (t: Task, status: Task["status"]) =>
    save.mutate({ id: t.id, status, completed_at: status === "done" ? new Date().toISOString() : null });

  return (
    <>
      <PageHeader title="Tasks" sub={`${tasks.filter((t) => t.status !== "done").length} open`} />
      <form onSubmit={add} className="panel flex flex-wrap items-center gap-2 p-3">
        <Input className="min-w-60 flex-1" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input type="date" className="w-40" value={due} onChange={(e) => setDue(e.target.value)} />
        <Input type="number" min={5} step={5} className="w-28" placeholder="Minutes" value={planned} onChange={(e) => setPlanned(e.target.value)} />
        <Select value={priority} onValueChange={(v) => setPriority(v as Task["priority"])}>
          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
          <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={goal} onValueChange={setGoal}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">No goal</SelectItem>{goals.map((g) => <SelectItem key={g.id} value={g.id}>{g.title}</SelectItem>)}</SelectContent>
        </Select>
        <Button type="submit">Add</Button>
      </form>

      {isLoading ? null : tasks.length === 0 ? <div className="mt-6"><Empty title="No tasks yet">Add your first one above.</Empty></div> : (
        <div className="mt-6 grid gap-4 lg:grid-cols-4">
          {STATUSES.map(([key, label]) => {
            const list = tasks.filter((t) => t.status === key);
            return (
              <section key={key}>
                <div className="eyebrow mb-2 flex justify-between"><span>{label}</span><span className="num">{list.length}</span></div>
                <ul className="space-y-1.5">
                  {list.map((t) => (
                    <li key={t.id} className="panel group flex items-start gap-2 p-3 text-sm">
                      <Checkbox className="mt-0.5" checked={t.status === "done"} onCheckedChange={(v) => setStatus(t, v ? "done" : "planned")} />
                      <div className="min-w-0 flex-1">
                        <div className={t.status === "done" ? "text-muted-foreground line-through" : ""}>{t.title}</div>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                          {t.priority !== "medium" && <Badge variant="outline" className="h-5 px-1.5 text-[10px] capitalize">{t.priority}</Badge>}
                          {t.due_date && <span className="num">{t.due_date}</span>}
                          {t.planned_minutes && <span className="num">{t.planned_minutes}m</span>}
                        </div>
                        {t.status !== "done" && (
                          <Select value={t.status} onValueChange={(v) => setStatus(t, v as Task["status"])}>
                            <SelectTrigger className="mt-2 h-7 text-xs opacity-0 group-hover:opacity-100 focus:opacity-100"><SelectValue /></SelectTrigger>
                            <SelectContent>{STATUSES.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                          </Select>
                        )}
                      </div>
                      <button aria-label="Delete task" onClick={() => del.mutate(t.id)} className="text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"><Trash2 className="size-3.5" /></button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
