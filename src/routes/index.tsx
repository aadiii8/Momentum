import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Momentum — Know where your time goes" },
      { name: "description", content: "Automatic time tracking, tasks, habits and goals in one quiet workspace." },
      { property: "og:title", content: "Momentum — Know where your time goes" },
      { property: "og:description", content: "Automatic time tracking, tasks, habits and goals in one quiet workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/overview", replace: true });
    });
  }, [navigate]);

  const rows = [
    ["Tracks", "Active tab and website time, idle periods, browser focus"],
    ["Plans", "Tasks, habits and goals across week, month, year, five years"],
    ["Honest", "No fake numbers — trackers show “Not connected” until they are"],
    ["Private", "No screenshots, keystrokes or page contents. Titles and URLs optional"],
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <span className="size-2.5 rounded-full bg-primary" /> Momentum
        </div>
        <Button asChild variant="ghost" size="sm"><Link to="/auth">Sign in</Link></Button>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-24 pt-20">
        <p className="eyebrow">Personal time intelligence</p>
        <h1 className="mt-4 max-w-3xl text-5xl font-semibold leading-[1.05] tracking-tight md:text-6xl">
          Know where your time goes.<br />
          <span className="text-muted-foreground">Build the life you want.</span>
        </h1>
        <div className="mt-10 flex gap-3">
          <Button asChild size="lg"><Link to="/auth">Get started</Link></Button>
        </div>
        <TimelinePreview />
        <dl className="mt-16 grid gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="bg-background p-6">
              <dt className="text-sm font-medium">{k}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}

// Illustrative bar only (labelled as an example, never shown as user data).
function TimelinePreview() {
  const blocks: [number, string][] = [[14, "--cat-sky"], [4, "--idle"], [18, "--cat-emerald"], [6, "--cat-rose"], [10, "--cat-amber"], [3, "--idle"], [16, "--cat-sky"]];
  return (
    <div className="panel mt-16 p-5">
      <div className="flex items-center justify-between">
        <span className="eyebrow">Example day</span>
        <span className="num text-xs text-muted-foreground">09:00 — 18:00</span>
      </div>
      <div className="mt-4 flex h-8 gap-0.5 overflow-hidden rounded">
        {blocks.map(([w, c], i) => (
          <div key={i} style={{ flexGrow: w, background: `var(${c})` }} />
        ))}
      </div>
    </div>
  );
}
