import { invoke } from '@tauri-apps/api/core'
import { formatLocalDateKey } from '@/domain/validation'
import { trackingNow } from '@/domain/tracking-clock'

export const currentDay = () => formatLocalDateKey(trackingNow())
export const plan = <T = void>(action: string, fields: object = {}) =>
  invoke<T>('plan', { request: { ...fields, action, today: currentDay() } })
export type Option = { id: number; title: string; project: string; day: string }
export type Progress = { project: string; total: number; done: number }
