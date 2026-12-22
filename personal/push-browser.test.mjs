// Run with node --test personal/push-browser.test.mjs. No real application, push service,
// device permission or user account participates. Only the component is bundled, in memory.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, webkit, devices } from 'playwright'
import { generateVAPIDKeys } from 'web-push'

const bundle = await build({
  stdin: {
    contents: `import {createRoot} from 'react-dom/client'
      import {PushSettings} from './src/PushSettings'
      createRoot(document.querySelector('main')).render(<PushSettings/>)`,
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
    loader: 'tsx',
  },
  jsx: 'automatic',
  bundle: true,
  write: false,
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
})
const publicKey = generateVAPIDKeys().publicKey

// The stub deliberately models a stricter gesture lifetime than desktop browsers:
// a standalone permission request consumes the tap. It can leave permission granted
// while no subscription exists. A fresh tap can still register that same device.
function simulate({ mode, publicKey }) {
  const log = (window.operations = [])
  const payload = {
    endpoint: 'https://notifications.invalid/device',
    keys: { p256dh: publicKey, auth: 'AAAAAAAAAAAAAAAAAAAAAA' },
  }
  let activeTap = false
  let allowed = ['granted', 'local'].includes(mode)
  let local = mode === 'local'
  let enabled = false
  let first = true
  window.addEventListener(
    'click',
    (event) => {
      activeTap = event.isTrusted && navigator.userActivation.isActive
    },
    true,
  )
  const sub = {
    endpoint: payload.endpoint,
    toJSON: mode === 'key-fallback' ? undefined : () => payload,
    getKey: (name) =>
      Uint8Array.from(atob(payload.keys[name].replace(/-/g, '+').replace(/_/g, '/')), (c) =>
        c.charCodeAt(0),
      ).buffer,
    async unsubscribe() {
      log.push('remove-local')
      local = false
      return true
    },
  }
  const reg = {
    async update() {
      activeTap = false
    },
    pushManager: {
      async getSubscription() {
        activeTap = false
        return local ? sub : null
      },
      async subscribe(options) {
        log.push(activeTap ? 'tap' : 'lost')
        if (!activeTap) throw new DOMException('Gesture expired', 'NotAllowedError')
        activeTap = false
        allowed = true
        if (mode === 'interrupted' && first) {
          first = false
          throw new DOMException('Subscription needs a second tap', 'NotAllowedError')
        }
        const raw = new Uint8Array(options.applicationServerKey)
        if (!options.userVisibleOnly || raw.length !== 65 || raw[0] !== 4) throw Error('Bad key')
        local = true
        return sub
      },
    },
  }
  Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg) } })
  Object.defineProperty(navigator, 'standalone', { value: mode !== 'tab' })
  Object.defineProperty(window, 'PushManager', { value: class {} })
  Object.defineProperty(window, 'Notification', {
    value: {
      get permission() {
        return allowed ? 'granted' : 'default'
      },
      async requestPermission() {
        log.push('permission-prompt')
        activeTap = false
        allowed = true
        return 'granted'
      },
    },
  })
  window.fetch = async (url, options) => {
    activeTap = false
    if (
      url !== '/api/push' ||
      options.method !== 'POST' ||
      options.mode !== 'same-origin' ||
      options.credentials !== 'same-origin' ||
      options.referrerPolicy !== 'same-origin' ||
      options.cache !== 'no-store' ||
      options.redirect !== 'error' ||
      new Headers(options.headers).get('X-Shixu-Client') !== 'planner'
    )
      throw Error('Invalid request')
    const { op, zone, subscription, endpoint } = JSON.parse(options.body)
    log.push(op)
    if (op === 'config') {
      if (mode === 'first' && enabled)
        await new Promise((resolve) => {
          window.confirmRegistration = resolve
        })
      const cfg = { enabled, publicKey, zone: 'Asia/Shanghai' }
      if (mode !== 'granted') cfg.matches = enabled && endpoint === payload.endpoint
      if (mode === 'mismatch' && enabled && first) {
        cfg.matches = false
        first = false
      }
      return Response.json(cfg)
    }
    if (op === 'subscribe') {
      if (
        zone !== 'Asia/Shanghai' ||
        !local ||
        subscription?.endpoint !== payload.endpoint ||
        subscription?.keys?.p256dh !== publicKey ||
        subscription?.keys?.auth !== payload.keys.auth
      )
        throw Error('Bad subscription')
      if (first && ['offline', 'refused', 'unconfirmed'].includes(mode)) {
        first = false
        if (mode === 'offline') throw new TypeError('Network request failed')
        if (mode === 'refused') return Response.json({ error: 'UNAVAILABLE' }, { status: 503 })
        // A 200 write response is insufficient if config never reports enabled.
        return Response.json({ ok: true })
      }
      enabled = true
    } else if (op === 'unsubscribe') enabled = false
    else if (op !== 'test' || !enabled) throw Error('Unexpected operation')
    return Response.json({ ok: true })
  }
}

async function scenario(browser, mode) {
  const phone = await browser.newPage({
    ...devices['iPhone 15'],
    viewport: { width: 320, height: 568 },
    locale: 'zh-CN',
    timezoneId: 'America/Los_Angeles',
  })
  phone.setDefaultTimeout(3500)
  const errors = []
  phone.on('pageerror', (e) => errors.push(e.message))
  const log = () => phone.evaluate(() => window.operations)
  const testButton = phone.getByText('发送测试通知', { exact: true })
  const retry = phone.getByText('继续登记本机', { exact: true })
  try {
    await phone.route('**/*', (route) =>
      route.request().url() === 'https://planner.test/'
        ? route.fulfill({ contentType: 'text/html', body: '<meta charset=utf-8><main></main>' })
        : route.abort(),
    )
    await phone.goto('https://planner.test/')
    await phone.evaluate(simulate, { mode, publicKey })
    if (mode === 'legacy-control') {
      // Show that the simulated platform really can be in the reported state.
      await phone.evaluate(() => {
        const button = document.createElement('button')
        button.textContent = 'Old permission flow'
        button.onclick = async () => {
          const registration = await navigator.serviceWorker.ready
          await Notification.requestPermission()
          try {
            await registration.pushManager.subscribe({ userVisibleOnly: true })
          } catch (e) {
            button.textContent = e.name
          }
        }
        document.body.append(button)
      })
      await phone.getByText('Old permission flow').click()
      await phone.getByText('NotAllowedError').waitFor()
      assert.equal(await phone.evaluate(() => Notification.permission), 'granted')
      assert.deepEqual(await log(), ['permission-prompt', 'lost'])
      return
    }
    await phone.addScriptTag({ content: bundle.outputFiles[0].text })
    if (mode === 'tab') {
      await phone.getByText(/添加到主屏幕/).waitFor()
      assert.deepEqual(await log(), [])
      assert.equal(await phone.getByRole('switch').count(), 0)
      return
    }
    const initial = ['granted', 'local'].includes(mode)
      ? retry
      : phone.getByText('开启后台通知', { exact: true })
    await initial.waitFor()
    assert.deepEqual(await log(), ['config'])
    assert.equal(await testButton.count(), 0)
    await initial.click()
    const started = await log()
    assert(
      !started.includes('permission-prompt') && !started.includes('lost'),
      'Tap lost before subscribe: ' + started.join(', '),
    )
    if (mode === 'first') {
      await phone.waitForFunction(() => typeof window.confirmRegistration === 'function')
      assert.equal(await testButton.count(), 0)
      await phone.evaluate(() => window.confirmRegistration())
    }
    if (['interrupted', 'offline', 'refused', 'unconfirmed', 'mismatch'].includes(mode)) {
      await phone.getByRole('alert').waitFor()
      await retry.waitFor()
      assert.equal(await phone.evaluate(() => Notification.permission), 'granted')
      assert.equal(await testButton.count(), 0)
      const events = await log()
      assert.equal(events[1], 'tap')
      if (mode === 'interrupted') assert(!events.includes('subscribe'))
      else {
        assert(events.includes('subscribe'))
        if (mode === 'unconfirmed' || mode === 'mismatch') assert.equal(events.at(-1), 'config')
      }
      await retry.click()
    }
    await testButton.waitFor()
    const events = await log()
    assert(!events.includes('permission-prompt') && !events.includes('lost'))
    if (mode !== 'local') assert.equal(events[1], 'tap')
    if (mode === 'interrupted') assert.equal(events.filter((op) => op === 'tap').length, 2)
    assert.deepEqual(events.slice(-2), ['subscribe', 'config'])
    assert(!events.includes('test'))
    await testButton.click()
    await phone.getByText('关闭后台通知', { exact: true }).click()
    await phone.waitForFunction(() => window.operations.includes('remove-local'))
    await testButton.waitFor({ state: 'detached' })
    const after = await log()
    assert.equal(after.filter((op) => op === 'test').length, 1)
    assert.equal(after.filter((op) => op === 'unsubscribe').length, 1)
  } finally {
    await phone.close()
    assert.deepEqual(errors, [])
  }
}

for (const engine of [webkit, chromium]) {
  test(engine.name() + ' — isolated push registration', async (t) => {
    const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
    try {
      for (const mode of [
        'legacy-control',
        'first',
        'interrupted',
        'granted',
        'local',
        'offline',
        'refused',
        'unconfirmed',
        'mismatch',
        'key-fallback',
        'tab',
      ]) {
        await t.test(mode, () => scenario(browser, mode))
      }
    } finally {
      await browser.close()
    }
  })
}
