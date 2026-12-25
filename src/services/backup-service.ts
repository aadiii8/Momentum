import { trackingNow } from '@/domain/tracking-clock'
import {
  createBackupEnvelope,
  formatBackupFilename,
  parseAndValidateBackupJson,
  type BackupParseResult,
  type MomentumBackupEnvelope,
} from '@/domain/backup'
import { formatLocalDateKey } from '@/domain/validation'
import type { DataManagementRepository } from '@/repositories/contracts'

export interface ExportedBackupResult {
  envelope: MomentumBackupEnvelope
  filename: string
  json: string
}

/** Creates a versioned, pretty-printed JSON backup from all IndexedDB stores. */
export async function exportMomentumBackup(
  dataRepo: DataManagementRepository,
  nowMs: number = trackingNow(),
): Promise<ExportedBackupResult> {
  const data = await dataRepo.exportAll()
  const envelope = createBackupEnvelope(data, nowMs)
  const filename = formatBackupFilename(formatLocalDateKey(nowMs))
  const json = JSON.stringify(envelope, null, 2)
  return { envelope, filename, json }
}

/** Triggers a browser file download for a JSON backup payload. */
export function triggerJsonDownload(filename: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

/** Parses and validates a candidate JSON backup string without mutating IndexedDB. */
export function inspectMomentumBackup(jsonText: string): BackupParseResult {
  return parseAndValidateBackupJson(jsonText)
}

/** Atomically replaces all IndexedDB records with a validated backup envelope. */
export async function restoreMomentumBackup(
  dataRepo: DataManagementRepository,
  backup: MomentumBackupEnvelope,
): Promise<void> {
  await dataRepo.replaceAll(backup.data)
}

/** Atomically clears all IndexedDB records and re-seeds default baseline data. */
export async function resetMomentumData(dataRepo: DataManagementRepository): Promise<void> {
  await dataRepo.resetAll()
}
