// Optional integration test. Never supply a real user profile.
import assert from 'node:assert/strict'
import { cpSync, mkdtempDisposableSync, readFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const current = fileURLToPath(new URL(process.argv.includes('--store') ? '../../release/Momentum-ChromeStore' :
  process.argv.includes('--release') && process.argv.includes('--desktop') ? '../../release/Momentum-Brave' : 'dist', import.meta.url))
const origin = 'http://localhost:4173'
const native = process.argv.includes('--desktop')
const release = process.argv.includes('--release')
const profile = mkdtempDisposableSync(join(tmpdir(), 'momentum-test-'))
const previous = process.env.MOMENTUM_PREVIOUS_DIST
const extension = join(profile.path, 'unpacked')
const launch = () => chromium.launchPersistentContext(join(profile.path, 'profile'), {
  ...(process.argv.includes('--brave')
    ? { executablePath: join(process.env.ProgramFiles, 'BraveSoftware/Brave-Browser/Application/brave.exe') }
    : { channel: process.argv.includes('--edge') ? 'msedge' : 'chromium' }),
  headless: true,
  args: ['--headless=new', '--disable-extensions-except=' + extension, '--load-extension=' + extension],
})
let context
try {
  cpSync(previous || current, extension, { recursive: true })
  context = await launch()
  context.setDefaultTimeout(10000)
  console.log(await context.pages()[0].evaluate(() => navigator.userAgent))
  const worker = context.serviceWorkers().find(w => w.url().startsWith('chrome-extension://')) ??
    await context.waitForEvent('serviceworker', w => w.url().startsWith('chrome-extension://'))
  const id = new URL(worker.url()).hostname
  let popup = await context.newPage()
  let app = context.pages()[0]
  await popup.goto('chrome-extension://' + id + '/popup.html')
  const manifest = await popup.evaluate(() => chrome.runtime.getManifest())
  assert.equal(manifest.name, 'momentum')
  if (process.argv.includes('--store')) assert.equal(manifest.key, undefined)
  else if (release && native) {
    const { createHash } = await import('node:crypto')
    const expectedId = createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex')
      .slice(0,32).replace(/./g,d=>String.fromCharCode(97+parseInt(d,16)))
    assert.equal(id,expectedId)
  }
  assert.equal(manifest.incognito, 'not_allowed')
  assert.deepEqual(manifest.externally_connectable?.matches, release || native ? undefined : [origin + '/*'])
  const granted = await popup.evaluate(() => chrome.permissions.getAll())
  console.log('Granted', granted)
  const expected = ['alarms', 'idle', 'storage', 'tabs']
  if (native) expected.push('nativeMessaging')
  assert.deepEqual(granted.permissions.sort(), expected.sort())
  assert.deepEqual(granted.origins, [])
  await popup.getByText('Enable tracking', { exact: true }).waitFor()
  assert.equal(await popup.locator('output').innerText(), 'Off')
  const send = message => popup.evaluate(m => chrome.runtime.sendMessage(m), message)
  const setupSite = () => app.route('https://www.example.org/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<title>private-sentinel</title>test' }))
  await setupSite()
  await app.goto('https://www.example.org/private-sentinel?q=private-sentinel')
  await app.bringToFront()
  assert.equal((await send('status')).domain, null)
  let active = await send('enable')
  if (active.device !== 'active') {
    assert.equal(active.domain, null)
    console.log('Native idle gate passed. Simulating active device in the test process.')
    await worker.evaluate(() => { chrome.idle.queryState = async () => 'active' })
    await delay(1600)
    active = await send('status')
  }
  console.log('Synthetic foreground', active)
  assert.equal(active.domain, 'example.org')
  await delay(1100)
  console.log('Checkpoint', await send('status'))
  assert.equal((await send('pause')).enabled, false)
  const read = () => popup.evaluate(async () => {
    const get = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const db = await get(indexedDB.open('momentum_browser'))
    try {
      const tx = db.transaction(['intervals', 'state'])
      return await Promise.all(['intervals', 'state'].map(name => get(tx.objectStore(name).getAll())))
    } finally { db.close() }
  })
  const saved = await read()
  assert.ok(!JSON.stringify(saved).includes('private-sentinel'))
  assert.equal(saved[0].length, 1)
  assert.equal(saved[0][0].domain, 'example.org')
  assert.ok(saved[0][0].durationMs >= 1000)
  // Reload the same installed path. Session storage resets but the v1 queue must survive.
  const marker = await popup.evaluate(async () => (await chrome.storage.session.get('marker')).marker)
  assert.ok(marker)
  await context.close()
  renameSync(extension, join(profile.path, 'before-restart'))
  cpSync(current, extension, { recursive: true })
  context = await launch()
  context.setDefaultTimeout(10000)
  app = context.pages()[0]
  await setupSite()
  popup = await context.newPage()
  await popup.goto('chrome-extension://' + id + '/popup.html')
  await popup.getByText('Enable tracking', { exact: true }).waitFor()
  const version = await popup.evaluate(() => chrome.runtime.getManifest().version)
  assert.equal(version, JSON.parse(readFileSync(join(current, 'manifest.json'), 'utf8')).version)
  console.log('Browser restart', manifest.version, 'to', version)
  const fresh = await popup.evaluate(async () => (await chrome.storage.session.get('marker')).marker)
  assert.ok(fresh && fresh !== marker)
  assert.deepEqual((await read())[0], saved[0])
  console.log('Reload preserved disabled state and completed queue')
  if (previous && (await send('status')).popupProtocol !== 1) {
    await popup.locator('#upgrade').waitFor()
    assert.equal(await popup.getByText('Enable tracking', { exact: true }).isDisabled(), true)
    assert.equal(await popup.getByText('Connect to momentum').isVisible(), false)
    assert.equal(await popup.getByText('Website privacy').isVisible(), false)
    throw Error('Stale worker detected and controls blocked. Reload the unpacked extension explicitly.')
  }
  if (!native) {
    await app.goto(origin + '/settings')
    await app.bringToFront()
    await app.getByLabel('Extension ID').waitFor()
  }
  if (native) {
    assert.equal(await popup.getByText('Connect to momentum').isVisible(), false)
    await popup.locator('#desktop').waitFor()
    assert.equal((await send({ op:'desktop' })).paired, false)
  } else if (release) {
    assert.equal(await popup.getByText('Connect to momentum').isVisible(), false)
    const response = await app.evaluate(async id => {
      if (!window.chrome?.runtime?.sendMessage) return null
      try {
        return await chrome.runtime.sendMessage(id, { version: 1, op: 'pair', token: crypto.randomUUID() })
      } catch { return null }
    }, id)
    assert.ok(response == null, 'Release build unexpectedly accepted a pairing request')
  } else {
    await app.getByLabel('Extension ID').fill(id)
    await app.getByRole('button', { name: 'Pair extension' }).click()
    await app.getByText(/within 90 seconds/).waitFor()
    assert.equal(await send('pairStatus'), 'pending')
    assert.equal(await send('approve'), 'connected')
    await app.getByText(/1 imported this session/).waitFor()
    await app.getByRole('link', { name: 'Reports' }).first().click()
    await app.getByRole('tab', { name: 'Websites' }).click()
    await app.getByRole('rowheader', { name: /example[.]org/ }).waitFor()
    assert.equal(await send('revoke'), 'none')
    console.log('Pair, import, report and revoke passed')
  }
  const policy = await send({ op: 'privacy', change: { action: 'exclude', domain: 'example.org' } })
  assert.deepEqual(policy, { days: 0, excluded: ['example.org'] })
  assert.equal((await read())[0].length, 0)
  await app.goto('https://www.example.org/private-sentinel')
  await app.bringToFront()
  const resumed = context.serviceWorkers().find(w => new URL(w.url()).hostname === id)
  if ((await send('enable')).device !== 'active') {
    await resumed.evaluate(() => { chrome.idle.queryState = async () => 'active' })
  }
  const excluded = await send('status')
  assert.equal(excluded.device, 'active')
  assert.equal(excluded.domain, null)
  await send('pause')
  assert.equal((await read())[0].length, 0)
  if (process.argv.includes('--capacity')) {
    // Synthetic history in the temporary profile only. No writes to user databases.
    const producer = saved[0][0].producerId
    const baseline = await popup.evaluate(() => navigator.storage.estimate())
    const start = performance.now()
    await popup.evaluate(async producerId => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('momentum_browser')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const end = Date.now() + 1
      const tx = db.transaction(['state', 'intervals'], 'readwrite')
      const tracker = tx.objectStore('state').get('tracker')
      tracker.onsuccess = () => {
        const lastEnd = Math.max(tracker.result.lastEnd, end)
        tx.objectStore('state').put({ ...tracker.result, lastEnd }, 'tracker')
        // The first delivery was acknowledged before erasure in the local build.
        const cursor = tx.objectStore('state').get('delivery')
        cursor.onsuccess = () => {
          if (cursor.result) tx.objectStore('state').put({ ...cursor.result, endedAt: end - 100000 }, 'delivery')
        }
      }
      const store = tx.objectStore('intervals')
      for (let i = 0; i < 50000; i++) {
        const endedAt = end - 2 * i
        store.add({ version: 1, source: 'browser', producerId, intervalId: crypto.randomUUID(),
          domain: 'example.net', startedAt: endedAt - 1, endedAt, durationMs: 1 })
      }
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
      })
      db.close()
    }, producer)
    const inserted = performance.now()
    console.log('Synthetic history committed')
    const samples = []
    for (let i = 0; i < 3; i++) {
      const before = performance.now()
      const status = await send('status')
      assert.equal(status.backlogFull, true)
      assert.equal(status.enabled, false)
      samples.push(Math.round(performance.now() - before))
    }
    const storage = await popup.evaluate(() => navigator.storage.estimate())
    console.log('50k pending', { insertMs: Math.round(inserted - start), statusMs: samples,
      storageDelta: storage.usage - baseline.usage })
  }
  console.log('PASS', native ? 'desktop' : release ? 'release' : 'local')
} finally {
  try { await context?.close() } finally { profile.remove() }
}
