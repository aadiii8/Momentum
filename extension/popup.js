const $ = (id) => document.getElementById(id);

function render(s) {
  const el = $("status");
  if (!s?.config?.token) { el.textContent = "Not connected"; return; }
  const r = s.remote || {};
  if (r.error) { el.innerHTML = `<b>Connection problem</b><br>${String(r.error)}`; return; }
  const cur = s.current;
  el.innerHTML = [
    `<b>${r.paused ? "Paused from dashboard" : s.idleState !== "active" ? "Idle" : cur ? "Tracking" : "Waiting for an active tab"}</b>`,
    cur ? `Now: ${cur.domain}` : "",
    `Queued: ${s.queue.length} · Last sync: ${r.lastSync ? new Date(r.lastSync).toLocaleTimeString() : "never"}`,
  ].filter(Boolean).join("<br>");
}

chrome.storage.local.get(["config"]).then(({ config }) => {
  $("url").value = config?.baseUrl ?? "";
  $("token").value = config?.token ?? "";
});
chrome.runtime.sendMessage({ type: "state" }, render);

$("save").addEventListener("click", async () => {
  const baseUrl = $("url").value.trim();
  const token = $("token").value.trim();
  await chrome.storage.local.set({ config: { baseUrl, token }, remote: {} });
  $("status").textContent = "Connecting…";
  chrome.runtime.sendMessage({ type: "sync" }, render);
});
