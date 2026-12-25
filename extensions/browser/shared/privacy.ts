export type Retention = 0 | 7 | 30 | 90

export function cutoff(days: Retention, now = Date.now()) {
  if (![0, 7, 30, 90].includes(days)) throw Error('Invalid retention period')
  return days ? now - days * 86_400_000 : -Infinity
}

export interface Privacy {
  excluded: string[]
  days: Retention
}

export type Change =
  | { action: 'exclude' | 'allow'; domain: string }
  | { action: 'retain'; days: Retention }
  | { action: 'erase' }
