import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, CalendarClock, CheckSquare, Repeat, Target, BarChart3, FileText, Settings, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDevices, useSettings, trackerStatus } from "@/lib/data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AppLayout,
});

const NAV = [
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/timeline", label: "Timeline", icon: CalendarClock },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/habits", label: "Habits", icon: Repeat },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function StatusDot({ tone }: { tone: "on" | "off" | "warn" }) {
  return <span className={cn("inline-block size-1.5 rounded-full", tone === "on" ? "bg-success" : tone === "warn" ? "bg-warning" : "bg-muted-foreground/50")} />;
}

function AppLayout() {
  const { user } = Route.useRouteContext();
  const { data: devices } = useDevices();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const browser = trackerStatus(devices, "browser");
  const desktop = trackerStatus(devices, "desktop");

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 md:flex">
        <div className="flex items-center gap-2 px-2 pb-5 text-sm font-semibold text-foreground">
          <span className="size-2.5 rounded-full bg-primary" /> Momentum
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
            >
              <Icon className="size-4 opacity-70" /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-sidebar-border pt-4 text-xs">
          <div className="space-y-1.5 px-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Browser</span>
              <span className="flex items-center gap-1.5"><StatusDot tone={settings?.tracking_paused ? "warn" : browser.tone} />{settings?.tracking_paused && browser.tone !== "off" ? "Paused" : browser.label}</span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Desktop</span>
              <span className="flex items-center gap-1.5"><StatusDot tone={desktop.tone} />{desktop.label}</span>
            </div>
          </div>
          <div className="flex items-center justify-between px-2">
            <div className="min-w-0">
              <div className="truncate text-foreground">{settings?.display_name ?? user.email}</div>
              <div className="num text-[10px] text-muted-foreground">v0.1.0</div>
            </div>
            <button onClick={signOut} aria-label="Sign out" className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <nav className="flex gap-1 overflow-x-auto border-b px-3 py-2 md:hidden">
          {NAV.map(({ to, label }) => (
            <Link key={to} to={to} className="whitespace-nowrap rounded px-2 py-1 text-xs text-muted-foreground" activeProps={{ className: "bg-accent text-foreground" }}>{label}</Link>
          ))}
        </nav>
        <main className="mx-auto max-w-6xl px-6 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
