// Momentum Tracker — MV3 service worker.
// Records only the ACTIVE tab of the FOCUSED window, splits on idle/sleep,
// buffers segments in chrome.storage.local and uploads them every minute.

const TICK_MIN = 1;          // alarm period (minutes)
const CHUNK_MS = 5 * 60000;  // cut long segments so little is lost on crash
const SLEEP_GAP_MS = 3 * 60000;

const get = (k) => chrome.storage.local.get(k);
const set = (o) => chrome.storage.local.set(o);

async function state() {
  const s = await get(["current", "queue", "config", "lastTick", "remote", "idleState"]);
  return { current: s.current ?? null, queue: s.queue ?? [], config: s.config ?? {}, lastTick: s.lastTick ?? Date.now(), remote: s.remote ?? {}, idleState: s.idleState ?? "active" };
}

function parse(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return { domain: u.hostname.replace(/^www\./, ""), url: u.origin + u.pathname };
  } catch { return null; }
}

async function closeCurrent(at = Date.now()) {
  const s = await state();
  if (!s.current) return;
  const seg = { ...s.current, ended_at: new Date(at).toISOString() };
  const ms = at - Date.parse(seg.started_at);
  await set({ current: null, queue: ms >= 1000 ? [...s.queue, seg].slice(-2000) : s.queue });
}

async function openSegment(seg) {
  await set({ current: { ...seg, started_at: new Date(seg.at ?? Date.now()).toISOString(), at: undefined } });
}

async function pushQueue(seg) {
  const s = await state();
  await set({ queue: [...s.queue, seg].slice(-2000) });
}

// Re-evaluate what (if anything) should be accumulating time right now.
async function evaluate() {
  const s = await state();
  if (!s.config.token || s.remote.paused || s.idleState !== "active") { await closeCurrent(); return; }
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) { await closeCurrent(); return; }
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  const info = tab && parse(tab.url || "");
  if (!info) { await closeCurrent(); return; }
  const cur = s.current;
  if (cur && cur.state === "active" && cur.domain === info.domain && cur.url === info.url) return;
  await closeCurrent();
  await openSegment({ state: "active", domain: info.domain, url: info.url, title: tab.title?.slice(0, 300) });
}

async function flush() {
  const s = await state();
  if (!s.config.token || !s.config.baseUrl) return;
  const batch = s.queue.slice(0, 200);
  try {
    const res = await fetch(s.config.baseUrl.replace(/\/$/, "") + "/api/public/ingest", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + s.config.token },
      body: JSON.stringify({ segments: batch }),
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJson ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      let error = data.error;
      if (!error && res.status === 401) error = "This address is private (it's the editor preview). Use the address shown in Momentum Settings → Trackers.";
      if (!error && res.status === 404) error = "No Momentum app at this address. Check the app address.";
      await set({ remote: { ...s.remote, error: error || "HTTP " + res.status, code: data.code, lastSync: s.remote.lastSync } });
      return;
    }
    const after = await state();
    await set({ queue: after.queue.slice(batch.length), remote: { ...data, error: null, lastSync: Date.now() } });
    if (data.idle_threshold_minutes) chrome.idle.setDetectionInterval(Math.max(60, data.idle_threshold_minutes * 60));
    if (data.paused !== s.remote.paused) await evaluate();
  } catch (e) {
    await set({ remote: { ...s.remote, error: String(e) } });
  }
}

async function tick() {
  const now = Date.now();
  const s = await state();
  // Large gap between alarms => the machine was asleep. Never credit it as activity.
  if (now - s.lastTick > SLEEP_GAP_MS) {
    await closeCurrent(s.lastTick);
    await pushQueue({ state: "sleep", started_at: new Date(s.lastTick).toISOString(), ended_at: new Date(now).toISOString() });
  } else if (s.current && now - Date.parse(s.current.started_at) > CHUNK_MS) {
    const cur = s.current;
    await closeCurrent(now);
    await openSegment({ ...cur, at: now });
  }
  await set({ lastTick: now });
  await evaluate();
  await flush();
}

chrome.idle.onStateChanged.addListener(async (newState) => {
  const s = await state();
  const now = Date.now();
  if (newState !== "active") {
    // Idle is reported after the threshold elapsed; backdate the cut.
    const detect = ((s.remote.idle_threshold_minutes ?? 5) * 60000);
    const idleStart = Math.max(s.current ? Date.parse(s.current.started_at) : now - detect, now - detect);
    await closeCurrent(idleStart);
    await set({ idleState: newState, idleSince: idleStart });
  } else {
    const { idleSince } = await get("idleSince");
    if (idleSince && now - idleSince > 1000) await pushQueue({ state: "idle", started_at: new Date(idleSince).toISOString(), ended_at: new Date(now).toISOString() });
    await set({ idleState: "active", idleSince: null });
    await evaluate();
  }
});

chrome.tabs.onActivated.addListener(() => evaluate());
chrome.tabs.onUpdated.addListener((_id, change, tab) => { if (tab.active && (change.url || change.status === "complete")) evaluate(); });
chrome.tabs.onRemoved.addListener(() => evaluate());
chrome.windows.onFocusChanged.addListener(() => evaluate());

chrome.alarms.onAlarm.addListener((a) => { if (a.name === "tick") tick(); });

function boot() {
  chrome.alarms.create("tick", { periodInMinutes: TICK_MIN });
  chrome.idle.setDetectionInterval(300);
  set({ lastTick: Date.now() }).then(evaluate);
}
chrome.runtime.onInstalled.addListener(boot);
chrome.runtime.onStartup.addListener(boot);

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === "sync") { evaluate().then(flush).then(() => state()).then(reply); return true; }
  if (msg?.type === "state") { state().then(reply); return true; }
});
