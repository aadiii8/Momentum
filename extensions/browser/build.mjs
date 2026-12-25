import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
execFileSync(process.execPath, ['../../node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], {
  stdio: 'inherit',
})

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'))
// A narrow foundation manifest. Adding capabilities requires an explicit review.
assert.deepEqual(Object.keys(manifest).sort(), [
  'action', 'background', 'description', 'icons', 'incognito', 'manifest_version', 'name', 'permissions', 'version',
])
assert.deepEqual(manifest.permissions, ['tabs', 'storage', 'alarms', 'idle'])
assert.equal(manifest.manifest_version, 3)
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
assert.equal(manifest.incognito, 'not_allowed')
assert.deepEqual(manifest.background, { service_worker: 'background.js', type: 'module' })
assert.equal(manifest.action.default_popup, 'popup.html')
const distribution = process.argv.includes('--desktop') && process.argv.includes('--release')
const store = process.argv.includes('--store')
if (store && !distribution) throw Error('Use --store with --desktop --release')
const folder = store ? '../../release/Momentum-ChromeStore' : distribution ? '../../release/Momentum-Brave' : 'dist'
if (distribution) {
  if (!store) manifest.key = readFileSync('release-key.txt','utf8').trim()
  manifest.version_name = manifest.version + ' Beta'
}
await build({
  configFile: false,
  define: { __WEB_PAIRING__: JSON.stringify(!process.argv.includes('--desktop') && !process.argv.includes('--release')) },
  publicDir: false,
  build: {
    outDir: folder,
    emptyOutDir: false,
    target: 'es2022',
    rolldownOptions: {
      input: { background: 'src/background.ts', popup: 'src/popup.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
})
mkdirSync(folder+'/icons', { recursive: true })
const files = ['manifest.json', 'popup.html', 'popup.css']
for (const size of [16, 32, 48, 128]) {
  const path = `icons/${size}.png`
  assert.equal(manifest.icons[size], path)
  if (size <= 32) assert.equal(manifest.action.default_icon[size], path)
  const png = readFileSync(path)
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), size)
  assert.equal(png.readUInt32BE(20), size)
  files.push(path)
}
for (const file of files) copyFileSync(file, folder+'/' + file)
// Local development only. A release build must never expose a localhost bridge.
if (!process.argv.includes('--release') || process.argv.includes('--desktop')) {
  if (process.argv.includes('--desktop')) manifest.permissions.push('nativeMessaging')
  else manifest.externally_connectable = { matches: ['http://localhost:4173/*'] }
  const { writeFileSync } = await import('node:fs')
  writeFileSync(folder+'/manifest.json', JSON.stringify(manifest, null, 2) + '\n')
}
const expected = [...files, 'background.js', 'popup.js', 'icons'].sort()
const entries = readdirSync(folder, { recursive: true }).map((p) => p.replaceAll('\\', '/'))
assert.deepEqual(entries.sort(), expected, 'Unexpected extension output. Inspect dist before loading.')
console.log(`Momentum ${manifest.version} built and checked in ${folder} (MV3).`)
