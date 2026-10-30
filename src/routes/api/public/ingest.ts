import { createFileRoute } from "@tanstack/react-router";
import { matchRule, type Rule } from "@/lib/activity";

// Endpoint used by the Chrome extension (and later the desktop companion).
// Callers authenticate with a per-device token created in Settings; only its
// SHA-256 hash is stored, and every write is scoped to that device's owner.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface InSeg { started_at: string; ended_at: string; state?: string; domain?: string; url?: string; title?: string; app_name?: string }

export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
        if (!token) return json({ error: "No device token sent. Paste the token from Settings.", code: "missing_token" }, 401);
        if (!/^mtm_[0-9a-f]{48}$/.test(token)) return json({ error: "That doesn't look like a Momentum token (should start with mtm_). Copy it again from Settings.", code: "malformed_token" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: device } = await supabaseAdmin.from("devices").select("*").eq("token_hash", await sha256(token)).maybeSingle();
        if (!device) return json({ error: "Token not recognised. It may have been deleted, or created on a different Momentum address. Create a new token in Settings.", code: "invalid_token" }, 401);
        if (device.revoked_at) return json({ error: "This token was revoked in Settings. Create a new token.", code: "revoked_token" }, 401);
        if (device.expires_at && Date.parse(device.expires_at) < Date.now()) return json({ error: "This token has expired. Create a new token in Settings.", code: "expired_token" }, 401);

        let body: { segments?: InSeg[] } = {};
        try { body = await request.json(); } catch { /* heartbeat only */ }
        const userId = device.user_id;
        const now = new Date();
        await supabaseAdmin.from("devices").update({ last_seen_at: now.toISOString() }).eq("id", device.id);

        const [{ data: settings }, { data: rules }, { data: cats }] = await Promise.all([
          supabaseAdmin.from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
          supabaseAdmin.from("classification_rules").select("*").eq("user_id", userId),
          supabaseAdmin.from("categories").select("id,name").eq("user_id", userId),
        ]);
        const unclassified = cats?.find((c) => c.name === "Unclassified")?.id ?? null;
        const paused = settings?.tracking_paused ?? false;

        const rows = [];
        for (const s of (body.segments ?? []).slice(0, 500)) {
          const a = Date.parse(s.started_at), b = Date.parse(s.ended_at);
          // Reject malformed, inverted, future or >12h segments (clock jumps).
          if (!a || !b || b <= a || b > now.getTime() + 120000 || b - a > 12 * 3600000) continue;
          const state = ["active", "idle", "sleep"].includes(s.state ?? "") ? s.state! : "active";
          const domain = s.domain?.toLowerCase().slice(0, 255) ?? null;
          const rule = state === "active" ? matchRule((rules ?? []) as Rule[], { domain, url: s.url ?? null, title: s.title ?? null, app_name: s.app_name ?? null }) : null;
          if (rule?.exclude) continue;
          if (paused && state === "active") continue;
          rows.push({
            user_id: userId, device_id: device.id, source: device.kind, state,
            started_at: new Date(a).toISOString(), ended_at: new Date(b).toISOString(),
            domain, app_name: s.app_name?.slice(0, 120) ?? (device.kind === "browser" ? "Chrome" : null),
            url: settings?.track_urls ? s.url?.slice(0, 2000) ?? null : null,
            title: settings?.track_titles ? s.title?.slice(0, 300) ?? null : null,
            category_id: state === "active" ? rule?.category_id ?? unclassified : null,
          });
        }
        if (rows.length) {
          const { error } = await supabaseAdmin.from("activity_segments").upsert(rows, { onConflict: "device_id,started_at", ignoreDuplicates: true });
          if (error) return json({ error: error.message }, 500);
        }
        return json({
          ok: true, accepted: rows.length, paused,
          idle_threshold_minutes: settings?.idle_threshold_minutes ?? 5,
          track_urls: settings?.track_urls ?? false, track_titles: settings?.track_titles ?? true,
        });
      },
    },
  },
});
