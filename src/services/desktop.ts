import type { Policy } from '@/domain/productivity'
import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Usage } from '@/domain/desktop'

export const desktop = isTauri()
export type Tracking = { enabled: boolean; paired: boolean }
export const tracking = (enabled?: boolean) => invoke<Tracking>('tracking', { enabled })
export const usage = (start: number, end: number) => invoke<Usage[]>('usage', { start, end })
export const classify = (source: Usage['source'], name: string, project: string) =>
  invoke<void>('classify', { source, name, project })

export const options = (change?: Policy) => invoke<Policy>('options', { change })
export const saveBackup = () => invoke<string>('save_backup')
export const restoreReport = (text: string, apply = false) => invoke<number>('import_report', { text, apply })
