import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { DayNav, DayStrip, Empty, Metric, PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { categoryMs, computeMetrics, flatten, fmtDuration } from "@/lib/activity";
import {
  addDays, catColor, dayKey, startOfDay, trackerStatus, useCategories, useDevices, useGoals, useHabitLogs,
  useHabits, useSegments, useSettings, useTasks, useUpsert,
} from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({ meta: [{ title: "Overview — Momentum" }, { name: "description", content: "Your day at a glance." }] }),
  component: Overview,
});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Overview() {
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const end = addDays(day, 1);
  const weekStart = addDays(day, -6);
  const { data: cats = [] } = useCategories();
  const { data: segs = [] } = useSegments(day, end);
  const { data: weekSegs = [] } = useSegments(weekStart, end);
  const { data: tasks = [] } = useTasks();
  const { data: habits = [] } = useHabits();
  const { data: logs = [] } = useHabitLogs(dayKey(weekStart));
  const { data: goals = [] } = useGoals();
  const { data: devices } = useDevices();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const updateSettings = useUpsert("user_settings", ["settings"]);
  const updateTask = useUpsert("tasks", ["tasks"]);

  const m = computeMetrics(flatten(segs as never, day.getTime(), end.getTime()), cats);
  const k = dayKey(day);
  const doneToday = tasks.filter((t) => t.completed_at && dayKey(new Date(t.completed_at)) === k).length;
  const todayTasks = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled" && (t.due_date === k || t.status === "in_progress")).slice(0, 6);
  const habitsDone = habits.filter((h) => logs.some((l) => l.habit_id === h.id && l.day === k)).length;
  const browser = trackerStatus(devices, "browser");
  const hasData = segs.length > 0;
  const paused = settings?.tracking_paused ?? false;

  async function toggleHabit(habitId: string) {
    const existing = logs.find((l) => l.habit_id === habitId && l.day === k);
    if (existing) await supabase.from("habit_logs").delete().eq("habit_id", habitId).eq("day", k);
    else {
      const { data } = await supabase.auth.getUser();
      await supabase.from("habit_logs").insert({ habit_id: habitId, day: k, user_id: data.user!.id });
    }
    qc.invalidateQueries({ queryKey: ["habit_logs"] });
  }

  const top = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <>
      <PageHeader
        title={`${greeting()}${settings?.display_name ? `, ${settings.display_name}` : ""}`}
        sub={day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
      >
        <DayNav day={day} setDay={setDay} />
        <Button
          variant={paused ? "default" : "secondary"} size="sm"
          onClick={() => settings && updateSettings.mutate({ ...settings, id: undefined, tracking_paused: !paused } as never, {
            onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
          })}
        >
          {paused ? "Resume tracking" : "Pause tracking"}
        </Button>
      </PageHeader>

      {!hasData && (
        <div className="panel mb-6 p-5">
          <div className="text-sm font-medium">No activity recorded {day.toDateString() === new Date().toDateString() ? "yet today" : "on this day"}</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Browser tracker: <span className="text-foreground">{browser.label}</span>. Desktop tracker: <span className="text-foreground">Not connected</span>.{" "}
            {browser.tone === "off" && <>Install the Chrome extension from <Link to="/settings" className="text-primary underline-offset-2 hover:underline">Settings</Link> to start automatic tracking.</>}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Active time" value={fmtDuration(m.activeMs)} hint="Excludes idle and sleep" />
        <Metric label="Focus" value={fmtDuration(m.focusMs)} hint="Categories set to count toward focus" />
        <Metric label="Learning" value={fmtDuration(categoryMs(m, cats, "Learning"))} />
        <Metric label="Coding" value={fmtDuration(categoryMs(m, cats, "Coding"))} />
        <Metric label="Entertainment" value={fmtDuration(categoryMs(m, cats, "Entertainment"))} />
        <Metric label="Idle" value={fmtDuration(m.idleMs)} />
        <Metric label="Tasks done" value={doneToday} />
        <Metric label="Habits" value={`${habitsDone}/${habits.length}`} />
      </div>

      <section className="panel mt-6 p-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="eyebrow">24-hour timeline</span>
          <Link to="/timeline" className="text-xs text-muted-foreground hover:text-foreground">Open timeline →</Link>
        </div>
        <DayStrip day={day} segments={segs} categories={cats} />
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {cats.filter((c) => m.byCategory[c.id]).map((c) => (
            <span key={c.id} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: catColor(c) }} />{c.name} <span className="num">{fmtDuration(m.byCategory[c.id])}</span></span>
          ))}
          {m.idleMs > 0 && <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-idle" />Idle</span>}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="panel p-5">
          <div className="eyebrow mb-3">Today's tasks</div>
          {todayTasks.length ? (
            <ul className="space-y-2">
              {todayTasks.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-sm">
                  <Checkbox onCheckedChange={() => updateTask.mutate({ id: t.id, status: "done", completed_at: new Date().toISOString() })} />
                  <span className="truncate">{t.title}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nothing due. <Link to="/tasks" className="text-primary">Plan a task</Link></p>}
        </section>
        <section className="panel p-5">
          <div className="eyebrow mb-3">Today's habits</div>
          {habits.length ? (
            <ul className="space-y-2">
              {habits.map((h) => (
                <li key={h.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={logs.some((l) => l.habit_id === h.id && l.day === k)} onCheckedChange={() => toggleHabit(h.id)} />
                  {h.name}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No habits yet. <Link to="/habits" className="text-primary">Add one</Link></p>}
        </section>
        <section className="panel p-5">
          <div className="eyebrow mb-3">Goals</div>
          {goals.filter((g) => g.status === "active").length ? (
            <ul className="space-y-3">
              {goals.filter((g) => g.status === "active").slice(0, 5).map((g) => (
                <li key={g.id} className="text-sm">
                  <div className="flex justify-between"><span className="truncate">{g.title}</span><span className="num text-muted-foreground">{g.progress}%</span></div>
                  <Progress value={g.progress} className="mt-1.5 h-1" />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No goals yet. <Link to="/goals" className="text-primary">Set one</Link></p>}
        </section>
        <TopList title="Top websites" rows={top(m.byDomain)} />
        <TopList title="Top applications" rows={top(m.byApp)} />
        <WeekSummary weekStart={weekStart} segs={weekSegs} cats={cats} />
      </div>
    </>
  );
}

function TopList({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = rows[0]?.[1] ?? 1;
  return (
    <section className="panel p-5">
      <div className="eyebrow mb-3">{title}</div>
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map(([name, ms]) => (
            <li key={name} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{name}</span><span className="num text-muted-foreground">{fmtDuration(ms)}</span></div>
              <div className="mt-1 h-0.5 rounded bg-muted"><div className="h-full rounded bg-primary/70" style={{ width: `${(ms / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      ) : <Empty title="No data" />}
    </section>
  );
}

function WeekSummary({ weekStart, segs, cats }: { weekStart: Date; segs: never[] | import("@/lib/data").Segment[]; cats: import("@/lib/data").Category[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const vals = days.map((d) => computeMetrics(flatten(segs as never, d.getTime(), addDays(d, 1).getTime()), cats));
  const max = Math.max(1, ...vals.map((v) => v.activeMs));
  return (
    <section className="panel p-5">
      <div className="eyebrow mb-3">Last 7 days</div>
      <div className="flex h-24 items-end gap-1.5">
        {vals.map((v, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${fmtDuration(v.activeMs)} active · ${fmtDuration(v.focusMs)} focus`}>
            <div className="relative w-full rounded-sm bg-muted" style={{ height: `${(v.activeMs / max) * 80 + 2}px` }}>
              <div className="absolute inset-x-0 bottom-0 rounded-sm bg-primary" style={{ height: `${v.activeMs ? (v.focusMs / v.activeMs) * 100 : 0}%` }} />
            </div>
            <span className="text-[10px] text-muted-foreground">{days[i].toLocaleDateString(undefined, { weekday: "narrow" })}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
