import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type T = Database["public"]["Tables"];
export type Category = T["categories"]["Row"];
export type Segment = T["activity_segments"]["Row"];
export type Task = T["tasks"]["Row"];
export type Habit = T["habits"]["Row"];
export type HabitLog = T["habit_logs"]["Row"];
export type Goal = T["goals"]["Row"];
export type Device = T["devices"]["Row"];
export type Rule = T["classification_rules"]["Row"];
export type Settings = T["user_settings"]["Row"];

async function uid() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}
function check<D>(r: { data: D | null; error: { message: string } | null }): D {
  if (r.error) throw new Error(r.error.message);
  return r.data as D;
}

export const useCategories = () =>
  useQuery({ queryKey: ["categories"], queryFn: async () => check(await supabase.from("categories").select("*").order("sort")) });

export const useSegments = (from: Date, to: Date) =>
  useQuery({
    queryKey: ["segments", from.toISOString(), to.toISOString()],
    queryFn: async () =>
      check(
        await supabase.from("activity_segments").select("*")
          .lt("started_at", to.toISOString()).gt("ended_at", from.toISOString())
          .order("started_at").limit(5000),
      ),
  });

export const useTasks = () =>
  useQuery({ queryKey: ["tasks"], queryFn: async () => check(await supabase.from("tasks").select("*").order("created_at", { ascending: false })) });
export const useHabits = () =>
  useQuery({ queryKey: ["habits"], queryFn: async () => check(await supabase.from("habits").select("*").eq("archived", false).order("created_at")) });
export const useHabitLogs = (fromDay: string) =>
  useQuery({ queryKey: ["habit_logs", fromDay], queryFn: async () => check(await supabase.from("habit_logs").select("*").gte("day", fromDay)) });
export const useGoals = () =>
  useQuery({ queryKey: ["goals"], queryFn: async () => check(await supabase.from("goals").select("*").order("created_at")) });
export const useDevices = () =>
  useQuery({ queryKey: ["devices"], queryFn: async () => check(await supabase.from("devices").select("*").order("created_at")), refetchInterval: 60000 });
export const useRules = () =>
  useQuery({ queryKey: ["rules"], queryFn: async () => check(await supabase.from("classification_rules").select("*").order("priority", { ascending: false })) });
export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: async () => check(await supabase.from("user_settings").select("*").maybeSingle()) as Settings | null });

type TableName = keyof T;
export function useUpsert<N extends TableName>(table: N, invalidate: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (row: Partial<T[N]["Row"]> & { id?: string }) => {
      const user_id = await uid();
      const payload = { ...row, user_id } as never;
      if (row.id) {
        check(await supabase.from(table).update(payload).eq("id" as never, row.id as never));
      } else {
        check(await supabase.from(table).insert(payload));
      }
    },
    onSuccess: () => invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
}

export function useDelete(table: TableName, invalidate: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { check(await supabase.from(table).delete().eq("id" as never, id as never)); },
    onSuccess: () => invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });
}

export async function currentUserId() { return uid(); }

/** A tracker counts as connected if it reported in within the last 3 minutes. */
export function trackerStatus(devices: Device[] | undefined, kind: "browser" | "desktop") {
  const list = (devices ?? []).filter((d) => d.kind === kind);
  if (!list.length) return { label: "Not connected", tone: "off" as const };
  const recent = list.some((d) => d.last_seen_at && Date.now() - Date.parse(d.last_seen_at) < 3 * 60000);
  return recent ? { label: "Tracking", tone: "on" as const } : { label: "Offline", tone: "warn" as const };
}

export const catColor = (c?: { color: string } | null) => `var(--cat-${c?.color ?? "slate"})`;

export const dayKey = (d: Date) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
};
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Settings>) => {
      const user_id = await uid();
      check(await supabase.from("user_settings").upsert({ ...patch, user_id }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}
