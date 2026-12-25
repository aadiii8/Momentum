import { expect, it } from 'vitest'
import { taskProgress } from './task-progress'

const a = { day: '2024-02-29', project: 'a', label: 1, total: 5, done: 3, late: 1, missed: 1 }
it('excludes pending tasks from on-time performance and splits late from missed', () => {
  const s = taskProgress([a], '2024-02-01', '2024-02-29')
  expect(s).toMatchObject({ total: 5, done: 3, missed: 1, pending: 1, late: 1, rate: 50 })
  expect(s.bars).toHaveLength(29)
  expect(s.bars[28]).toEqual({ date: a.day, completed: 2, late: 1, missed: 1, pending: 1 })
  expect(taskProgress([{ ...a, total: 1, done: 0, late: 0, missed: 0 }], a.day, a.day).rate).toBeNull()
})
it('groups by year, month, project and category without inventing assignments', () => {
  const b = { ...a, day: '2024-10-01', label: 2 }
  const s = taskProgress([a, b], '2024-01-01', '2024-12-31')
  expect(s.bars).toHaveLength(12)
  expect(s.bars[1]?.completed).toBe(2)
  expect(s.projects.get('a')?.total).toBe(10)
  expect(s.categories.get('2')?.total).toBe(5)
  expect(taskProgress([a, b], '2021-09-01', '2024-12-31').bars).toHaveLength(4)
})
