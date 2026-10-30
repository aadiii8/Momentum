import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { PageHeader, Empty } from "@/components/app/bits";
import { StatusDot } from "./route";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { catColor, currentUserId, trackerStatus, useCategories, useDelete, useDevices, useRules, useSettings, useUpdateSettings, useUpsert, type Rule } from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Momentum" }, { name: "description", content: "Trackers, privacy and classification rules." }] }),
  component: SettingsPage,
});

async function sha256(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// The editor preview (id-preview--*) sits behind the Lovable login, so outside
// callers like the extension get a 401 before reaching our endpoint. Hand out
// the stable, publicly reachable preview address instead.
export function trackerBaseUrl(origin = window.location.origin) {
  const m = origin.match(/^https:\/\/id-preview--([0-9a-f-]{36})\.lovable\.app$/);
  return m ? `https://project--${m[1]}-dev.lovable.app` : origin;
}

function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-6">
        <Trackers />
        <Privacy />
        <Rules />
      </div>
    </>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="panel p-5">
      <h2 className="text-sm font-medium">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Trackers() {
  const { data: devices = [] } = useDevices();
  const del = useDelete("devices", ["devices"]);
  const qc = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const browser = trackerStatus(devices, "browser");

  async function createToken() {
    const raw = "mtm_" + [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabase.from("devices").insert({ user_id: await currentUserId(), kind: "browser", name: "Chrome", token_hash: await sha256(raw) });
    if (error) { toast.error(error.message); return; }
    setToken(raw);
    qc.invalidateQueries({ queryKey: ["devices"] });
  }

  function download() {
    fetch("/momentum-extension.zip").then((r) => { if (!r.ok) throw new Error("Download failed"); return r.blob(); }).then((b) => {
      const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "momentum-extension.zip"; a.click();
    }).catch((e) => toast.error(e.message));
  }

  return (
    <Section title="Trackers" sub="Automatic tracking runs outside this page. Each tracker gets its own token.">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-md border p-4">
          <div className="flex items-center justify-between text-sm"><span className="font-medium">Chrome extension</span><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><StatusDot tone={browser.tone} />{browser.label}</span></div>
          <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
            <li>Download and unzip the extension.</li>
            <li>Open <span className="num">chrome://extensions</span>, turn on Developer mode, click “Load unpacked”, pick the folder.</li>
            <li>Create a token below, then paste it and this app's address into the extension popup.</li>
          </ol>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="secondary" onClick={download}>Download extension</Button>
            <Button size="sm" onClick={createToken}>Create token</Button>
          </div>
          {token && (
            <div className="mt-3 space-y-2 rounded border border-primary/40 p-3 text-xs">
              <div>Copy now — it won't be shown again.</div>
              <div className="flex gap-2"><Input readOnly value={token} className="num h-8 text-xs" /><Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(token); toast.success("Copied"); }}>Copy</Button></div>
              <div className="flex gap-2"><Input readOnly value={trackerBaseUrl()} className="num h-8 text-xs" /><Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(trackerBaseUrl())}>Copy</Button></div>
            </div>
          )}
        </div>
        <div className="rounded-md border p-4">
          <div className="flex items-center justify-between text-sm"><span className="font-medium">Windows desktop app</span><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><StatusDot tone="off" />Not connected</span></div>
          <p className="mt-3 text-xs text-muted-foreground">Foreground-app, system idle and sleep tracking need a separate Windows companion app. It isn't built yet, so nothing is recorded from it.</p>
        </div>
      </div>
      {devices.length > 0 && (
        <ul className="mt-4 divide-y rounded-md border text-sm">
          {devices.map((d) => {
            const expired = d.expires_at && Date.parse(d.expires_at) < Date.now();
            return (
              <li key={d.id} className="flex items-center justify-between px-3 py-2">
                <span>{d.name} <span className="text-xs text-muted-foreground">· {d.revoked_at ? "revoked" : expired ? "expired" : d.last_seen_at ? `last seen ${new Date(d.last_seen_at).toLocaleString()}` : "never connected"}</span></span>
                {d.revoked_at || expired
                  ? <Button size="sm" variant="ghost" onClick={() => del.mutate(d.id)}>Remove</Button>
                  : <Button size="sm" variant="ghost" onClick={async () => { if (!confirm("Revoke this token?")) return; const { error } = await supabase.from("devices").update({ revoked_at: new Date().toISOString() }).eq("id", d.id); if (error) toast.error(error.message); qc.invalidateQueries({ queryKey: ["devices"] }); }}>Revoke</Button>}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Privacy() {
  const { data: s } = useSettings();
  const update = useUpdateSettings();
  const [custom, setCustom] = useState("");
  if (!s) return null;
  const preset = [2, 5, 10, 15].includes(s.idle_threshold_minutes) ? String(s.idle_threshold_minutes) : "custom";
  return (
    <Section title="Tracking & privacy" sub="No screenshots, keystrokes, clipboard or page contents are ever recorded.">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-1.5"><Label>Display name</Label><Input defaultValue={s.display_name ?? ""} onBlur={(e) => update.mutate({ display_name: e.target.value })} /></div>
        <div className="space-y-1.5">
          <Label>Idle after</Label>
          <div className="flex gap-2">
            <Select value={preset} onValueChange={(v) => v !== "custom" && update.mutate({ idle_threshold_minutes: Number(v) })}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{[2, 5, 10, 15].map((n) => <SelectItem key={n} value={String(n)}>{n} minutes</SelectItem>)}<SelectItem value="custom">Custom</SelectItem></SelectContent>
            </Select>
            <Input type="number" min={1} max={120} placeholder={String(s.idle_threshold_minutes)} value={custom} onChange={(e) => setCustom(e.target.value)} className="w-24" />
            <Button variant="secondary" disabled={!custom} onClick={() => { update.mutate({ idle_threshold_minutes: Number(custom) }); setCustom(""); }}>Set</Button>
          </div>
        </div>
        <label className="flex items-center justify-between gap-4 text-sm"><span>Record page titles<span className="block text-xs text-muted-foreground">Titles can contain private details.</span></span><Switch checked={s.track_titles} onCheckedChange={(v) => update.mutate({ track_titles: v })} /></label>
        <label className="flex items-center justify-between gap-4 text-sm"><span>Record full page addresses<span className="block text-xs text-muted-foreground">Off: only the website name is kept.</span></span><Switch checked={s.track_urls} onCheckedChange={(v) => update.mutate({ track_urls: v })} /></label>
        <label className="flex items-center justify-between gap-4 text-sm"><span>Pause all tracking</span><Switch checked={s.tracking_paused} onCheckedChange={(v) => update.mutate({ tracking_paused: v })} /></label>
      </div>
    </Section>
  );
}

function Rules() {
  const { data: rules = [] } = useRules();
  const { data: cats = [] } = useCategories();
  const save = useUpsert("classification_rules", ["rules"]);
  const del = useDelete("classification_rules", ["rules"]);
  const saveCat = useUpsert("categories", ["categories"]);
  const [type, setType] = useState<Rule["match_type"]>("domain");
  const [pattern, setPattern] = useState("");
  const [cat, setCat] = useState("");
  const [exclude, setExclude] = useState(false);
  const catMap = new Map(cats.map((c) => [c.id, c]));

  return (
    <Section title="Categories & rules" sub="New activity is matched against these rules. Unknown activity stays Unclassified for you to review.">
      <div className="mb-5 flex flex-wrap gap-2">
        {cats.map((c) => (
          <button key={c.id} onClick={() => saveCat.mutate({ id: c.id, counts_focus: !c.counts_focus })}
            className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:bg-accent" title="Toggle whether this counts toward focus">
            <span className="size-2 rounded-full" style={{ background: catColor(c) }} />{c.name}{c.counts_focus && <span className="text-primary">· focus</span>}
          </button>
        ))}
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (!pattern.trim() || (!cat && !exclude)) { toast.error("Pick a category or exclude"); return; }
        save.mutate({ match_type: type, pattern: pattern.trim().toLowerCase(), category_id: cat || null, exclude, priority: type === "url_pattern" ? 5 : 0 });
        setPattern("");
      }}>
        <Select value={type} onValueChange={(v) => setType(v as Rule["match_type"])}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="domain">Website</SelectItem><SelectItem value="url_pattern">Address contains</SelectItem><SelectItem value="title_pattern">Title contains</SelectItem><SelectItem value="app_name">App name</SelectItem></SelectContent>
        </Select>
        <Input className="min-w-48 flex-1" placeholder="e.g. leetcode.com" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="w-40"><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={exclude} onCheckedChange={setExclude} />Don't track</label>
        <Button type="submit">Add rule</Button>
      </form>
      {rules.length === 0 ? <div className="mt-4"><Empty title="No rules" /></div> : (
        <ul className="mt-4 divide-y rounded-md border text-sm">
          {rules.map((r) => {
            const c = r.category_id ? catMap.get(r.category_id) : null;
            return (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                <span className="w-28 text-xs text-muted-foreground">{{ domain: "Website", url_pattern: "Address", title_pattern: "Title", app_name: "App" }[r.match_type]}</span>
                <span className="num flex-1 truncate">{r.pattern}</span>
                <span className="flex items-center gap-1.5 text-xs">{r.exclude ? "Not tracked" : <><span className="size-2 rounded-full" style={{ background: catColor(c) }} />{c?.name}</>}</span>
                <button aria-label="Delete rule" onClick={() => del.mutate(r.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
