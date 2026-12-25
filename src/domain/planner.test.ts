import { expect, it } from 'vitest'
import { periodStart, move } from './planner'

it('moves between historical assignments without drifting at month and year boundaries', () => {
  expect(move('2024-03-01', 'Daily', -1)).toBe('2024-02-29')
  expect(move(periodStart('2024-02-29', 'Monthly', 1), 'Monthly', 1)).toBe('2024-03-01')
  expect(move(periodStart('2024-02-29', 'Yearly', 1), 'Yearly', -1)).toBe('2023-01-01')
  expect(move(periodStart('2026-01-01', 'Weekly', 1), 'Weekly', 1)).toBe('2026-01-05')
  expect(periodStart('2026-01-01', 'Weekly', 0)).toBe('2025-12-28')
})
