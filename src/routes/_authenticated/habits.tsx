import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Empty, PageHeader } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, dayKey, startOfDay, useDelete, useHabitLogs, useHabits, useUpsert, currentUserId } from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/habits")({
  head: () => ({ meta: [{ title: "Habits — Momentum" }, { name: "description", content: "Build consistent routines." }] }),
  component: Habits,
});

function Habits() {
  const today = startOfDay(new Date());
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const { data: habits = [] } = useHabits();
  const { data: logs = [] } = useHabitLogs(dayKey(addDays(today, -60)));
  const save = useUpsert("habits", ["habits"]);
  const del = useDelete("habits", ["habits"]);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("7");

  async function toggle(habitId: string, k: string) {
    const has = logs.some((l) => l.habit_id === habitId && l.day === k);
    if (has) await supabase.from("habit_logs").delete().eq("habit_id", habitId).eq("day", k);
    else await supabase.from("habit_logs").insert({ habit_id: habitId, day: k, user_id: await currentUserId() });
    qc.invalidateQueries({ queryKey: ["habit_logs"] });
  }

  function streak(habitId: string) {
    let n = 0;
    for (let d = today; ; d = addDays(d, -1)) {
      if (logs.some((l) => l.habit_id === habitId && l.day === dayKey(d))) n++;
      else if (dayKey(d) !== dayKey(today)) break;
      if (n > 60) break;
    }
    return n;
  }

  return (
    <>
      <PageHeader title="Habits" sub="Tap a square to mark a day done." />
      <form className="panel flex flex-wrap gap-2 p-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { save.mutate({ name: name.trim(), target_per_week: Number(target) }); setName(""); } }}>
        <Input className="min-w-60 flex-1" placeholder="New habit, e.g. Solve one LeetCode problem" value={name} onChange={(e) => setName(e.target.value)} />
        <Input type="number" min={1} max={7} className="w-32" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Days per week" />
        <span className="self-center text-xs text-muted-foreground">days / week</span>
        <Button type="submit">Add</Button>
      </form>
      {habits.length === 0 ? <div className="mt-6"><Empty title="No habits yet" /></div> : (
        <div className="panel mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="eyebrow p-3 text-left">Habit</th>
                {days.map((d) => <th key={d.toISOString()} className="num p-1 text-[10px] font-normal">{d.getDate()}</th>)}
                <th className="eyebrow p-3 text-right">Streak</th>
                <th className="eyebrow p-3 text-right">This week</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {habits.map((h) => {
                const week = days.slice(-7).filter((d) => logs.some((l) => l.habit_id === h.id && l.day === dayKey(d))).length;
                return (
                  <tr key={h.id} className="group border-t">
                    <td className="p-3">{h.name}</td>
                    {days.map((d) => {
                      const k = dayKey(d);
                      const done = logs.some((l) => l.habit_id === h.id && l.day === k);
                      return (
                        <td key={k} className="p-1 text-center">
                          <button aria-label={`${h.name} ${k}`} onClick={() => toggle(h.id, k)} className={cn("size-5 rounded-sm border transition-colors", done ? "border-primary bg-primary" : "hover:bg-accent")} />
                        </td>
                      );
                    })}
                    <td className="num p-3 text-right">{streak(h.id)}d</td>
                    <td className="num p-3 text-right">{week}/{h.target_per_week}</td>
                    <td className="p-3"><button aria-label="Archive habit" onClick={() => del.mutate(h.id)} className="text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"><Trash2 className="size-3.5" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
