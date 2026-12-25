/** Extension-only records. Do not merge with manual Activity or FocusSession. */
export interface BrowserIntervalV1 {
  readonly version: 1
  readonly source: 'browser'
  readonly producerId: string
  readonly intervalId: string
  readonly domain: string
  /** UTC epoch milliseconds, end exclusive. */
  readonly startedAt: number
  readonly endedAt: number
  readonly durationMs: number
}

export type DeviceState = 'active' | 'idle' | 'locked' | 'unknown'

export interface Snapshot {
  backlogFull: boolean
  device: DeviceState
  enabled: boolean
  domain: string | null
  sessionMs: number
  todayMs: number
}
