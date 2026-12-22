import { getStore } from '@netlify/blobs'
import { BlobsServer } from '@netlify/blobs/server'
import { makeHandler } from './lib/server.mjs'
import { validData } from './lib/model.mjs'
import { createHash, randomBytes, X509Certificate } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:https'
import { execFileSync } from 'node:child_process'
import { chromium, webkit } from 'playwright'
const tmp = mkdtempSync(tmpdir() + '/shixu-')
const server = new BlobsServer({ directory: tmp, logger: () => {} })
const { port } = await server.start()
const store = getStore({
  name: 'shixu-private',
  siteID: 'planner-test',
  apiURL: 'http://127.0.0.1:' + port,
  token: 'unit-test',
  consistency: 'strong',
})
const k = randomBytes(32).toString('hex')
const handler = makeHandler(store, createHash('sha256').update(k).digest('hex'), validData)
const req = (path, body = {}, owner = false, cookie = '') =>
  handler(
    new Request('https://example.test/api/' + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-shixu-client': 'planner',
        authorization: owner ? 'Bearer ' + k : '',
        cookie,
      },
      body: JSON.stringify(body),
    }),
  )
let web, browser
try {
  assert.equal((await req('plan', { rev: 0 })).status, 401)
  assert.equal((await req('pair')).status, 401)
  const grant = async () => {
    const r = await req('pair', {}, true)
    assert.equal(r.status, 200)
    return (await r.json()).code
  }
  const code = await grant()
  assert.equal((await req('session', { code: 'bad' })).status, 401)
  const session = await req('session', { code })
  assert.equal(session.status, 200)
  const cookie = session.headers.get('Set-Cookie').split(';')[0]
  assert.equal((await req('session', { code })).status, 401)
  assert.equal((await req('pair', {}, false, cookie)).status, 401)
  const { user } = await (await req('plan', { rev: -1 }, true)).json()
  const data = { version: 1, tasks: [], lists: [], focus: [], habits: [], reviews: {} }
  assert.equal((await req('plan', { user, rev: 0, data }, true)).status, 200)
  assert.equal((await req('plan', { user, rev: 0, data }, false, cookie)).status, 409)
  assert.deepEqual((await (await req('plan', { rev: 0 }, false, cookie)).json()).data, data)
  assert.equal(
    (await req('plan', { user, rev: 1, data: { ...data, reviews: { A: 'A' } } }, false, cookie)).status,
    200,
  )
  assert.equal((await (await req('plan', { rev: 1 }, true)).json()).rev, 2)
  assert.equal((await req('revoke', {}, true)).status, 200)
  assert.equal((await req('plan', { rev: 2 }, false, cookie)).status, 401)
  console.log('PASS owner isolation, one-use pairing, stale revision, strong read, revoke')
  // Match the hosted HTTPS response policy, including WebKit's same-origin POST behavior.
  const referrerPolicy = readFileSync(new URL('netlify.toml', import.meta.url), 'utf8').match(
    /^Referrer-Policy\s*=\s*"(.*?)"/m,
  )?.[1]
  assert.equal(referrerPolicy, 'same-origin')
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-keyout',
      tmp + '/test.key',
      '-out',
      tmp + '/test.pem',
    ],
    { stdio: 'ignore' },
  )
  // Chrome's worker process needs to trust this ephemeral certificate too.
  const testCert = new X509Certificate(readFileSync(tmp + '/test.pem'))
  const fingerprint = createHash('sha256')
    .update(testCert.publicKey.export({ type: 'spki', format: 'der' }))
    .digest('base64')
  const origins = []
  web = createServer(
    { cert: readFileSync(tmp + '/test.pem'), key: readFileSync(tmp + '/test.key') },
    async (q, r) => {
      const route = q.url
      if (route.startsWith('/api/')) {
        origins.push([route, q.headers.origin])
        const chunks = []
        for await (const chunk of q) chunks.push(chunk)
        const res = await handler(
          new Request('https://' + q.headers.host + route, {
            method: q.method,
            headers: q.headers,
            body: Buffer.concat(chunks),
          }),
        )
        r.writeHead(res.status, Object.fromEntries(res.headers))
        r.end(await res.text())
        return
      }
      const types = {
        '/': 'text/html; charset=UTF-8',
        '/sw.js': 'text/javascript',
        '/favicon.svg': 'image/svg+xml',
        '/manifest.webmanifest': 'application/manifest+json',
        '/icon-192.png': 'image/png',
      }
      if (!Object.hasOwn(types, route)) return r.writeHead(404).end()
      r.writeHead(200, { 'content-type': types[route], 'referrer-policy': referrerPolicy })
      r.end(readFileSync(new URL('public' + (route === '/' ? '/index.html' : route), import.meta.url)))
    },
  )
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok))
  const address = 'https://127.0.0.1:' + web.address().port
  if (!process.env.TEAMS_ONLY)
    for (const engine of [webkit, chromium]) {
      origins.length = 0
      browser = await engine.launch(
        engine === chromium
          ? { channel: 'chrome', args: ['--ignore-certificate-errors-spki-list=' + fingerprint] }
          : {},
      )
      const phone = await browser.newPage({
        ignoreHTTPSErrors: engine === webkit, // ephemeral self-signed certificate on loopback only
        isMobile: true,
        hasTouch: true,
        viewport: { width: 390, height: 844 },
      })
      phone.setDefaultTimeout(9000)
      phone.on('pageerror', (e) => console.error(e.message))
      await phone.goto(address)
      await phone.getByLabel('一次性配对码').waitFor()
      await phone.screenshot({ path: 'output/playwright/iphone-pair-' + engine.name() + '.png' })
      await phone.getByLabel('一次性配对码').fill('000000000000')
      await phone.getByText('连接这台设备').click()
      await phone.getByText('配对码无效或已过期', { exact: false }).waitFor()
      assert.equal(origins.at(-1)?.[1], address)
      await phone.getByLabel('一次性配对码').fill(await grant())
      await phone.getByText('连接这台设备').click()
      await phone.locator('.sync-ready').waitFor()
      const input = phone.getByLabel('快速添加', { exact: true })
      await input.fill('下午 联动验证')
      await input.press('Enter')
      await phone.locator('.afternoon .task').waitFor()
      await phone.locator('.sync-ready').waitFor()
      const updated = await (await req('plan', { rev: -1 }, true)).json()
      assert.equal(updated.data.tasks[0].title, '联动验证')
      updated.data.tasks[0].done = Date.now()
      assert.equal((await req('plan', updated, true)).status, 200)
      await phone.locator('.day .completed').waitFor()
      await phone.reload()
      await phone.locator('.day .completed').waitFor()
      assert(origins.some(([route]) => route === '/api/plan'))
      assert(
        origins.every(([, origin]) => origin === address),
        'All pairing and sync POST requests must carry the app origin',
      )
      console.log(
        'PASS',
        engine.name(),
        'paired over HTTPS, correct Origin on session and sync, bidirectional writes, persisted cookie',
      )
      if (engine === chromium) {
        await phone.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, {
          timeout: 8000,
        })
        await phone.context().setOffline(true)
        await phone.reload()
        await phone.locator('.day .completed').waitFor()
        await phone.context().setOffline(false)
        console.log('PASS offline reopen')
      }
      await req('revoke', {}, true)
      await phone.reload()
      await phone.getByLabel('一次性配对码').waitFor()
      await browser.close()
      browser = undefined
      const snapshot = await (await req('plan', { rev: -1 }, true)).json()
      assert.equal((await req('plan', { rev: snapshot.rev, user, data }, true)).status, 200)
      console.log('PASS', engine.name(), 'revoke')
    }
  const { teamBrowser } = await import('./team-browser.mjs')
  await teamBrowser(address, grant, fingerprint)
} finally {
  await browser?.close()
  web?.close()
  await server.stop()
  rmSync(tmp, { recursive: true, force: true })
}
