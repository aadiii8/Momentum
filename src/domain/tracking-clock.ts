// WebView2 performance time advances through sleep on Windows, independently
// of the system calendar. Re-anchor from Rust on each window creation.
let origin: number | undefined

export function setTrackingTime(timestamp: number) {
  if (Number.isSafeInteger(timestamp)) origin = timestamp - performance.now()
}

export function trackingNow() {
  return origin === undefined ? Date.now() : Math.floor(origin + performance.now())
}
