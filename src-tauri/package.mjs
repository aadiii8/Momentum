import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

// Chromium's unpacked ID on Windows depends on the exact absolute directory.
const path = resolve('extensions/browser/dist')
const id = createHash('sha256').update(path, 'utf16le').digest('hex').slice(0, 32)
  .replace(/./g, digit => String.fromCharCode(97 + parseInt(digit, 16)))
mkdirSync('portable', { recursive: true })
copyFileSync('src-tauri/target/debug/bridge.exe', 'portable/bridge.exe')
copyFileSync('src-tauri/target/debug/momentum.exe', 'portable/Momentum.exe')
writeFileSync('portable/brave-id.txt', id)
console.log('Windows app ready in portable. Load extension from', path)
