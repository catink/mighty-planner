// Local smoke tests, or pass the published Pages URL to repeat against its public build.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
const local = new URL('../output/mighty-planner-demo.html', import.meta.url).href
const url = process.argv[2] || local
const live = url !== local
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    for (const width of [1280, 390]) {
      const phone = width < 500
      const p = await browser.newPage({
        viewport: { width, height: phone ? 844 : 880 },
        locale: 'zh-CN',
        hasTouch: phone,
        isMobile: phone,
        serviceWorkers: 'block',
      })
      const errors = [],
        network = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('request', (r) => {
        if (r.url() !== url && !r.url().startsWith('data:')) network.push(r.url())
      })
      p.setDefaultTimeout(live ? 20000 : 4000)
      await p.goto(url)
      const t = (id) => p.locator('[data-task="' + id + '"]')
      const box = (id) => t(id).getByRole('checkbox')
      const act = async (item) => (phone ? item.tap() : item.click())
      const score = async (s) => {
        await p.waitForFunction(
          (s) =>
            [...document.querySelectorAll('[data-level] b')].map((b) => b.textContent).join(',') === s,
          s,
        )
      }
      await score('0/6,0/5,0/4,0/3')
      assert.equal(
        await p.locator('input,textarea,form,[contenteditable],iframe,script[src]').count(),
        0,
      )
      assert.equal(
        await p
          .locator('a')
          .evaluateAll((as) =>
            as.every((a) => a.href.startsWith('https://github.com/catink/mighty-planner')),
          ),
        true,
      )
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await act(t('pdf').locator('.label'))
      await score('1/6,1/5,1/4,1/3')
      await act(t('search').locator('.when'))
      await act(p.getByRole('button', { name: '周四', exact: true }))
      assert.equal(await t('search').locator('.when').innerText(), '周四')
      await act(box('search'))
      await act(box('check'))
      await score('3/6,3/5,3/4,3/3')
      await act(p.locator('.attach'))
      await score('3/7,3/6,3/5,3/4')
      await act(box('extra'))
      await score('4/7,4/6,4/5,4/4')
      await act(p.locator('.undo'))
      await score('3/7,3/6,3/5,3/4')
      await act(p.locator('.unlink'))
      await score('3/6,3/5,3/4,3/3')
      await act(p.locator('.reset'))
      await score('0/6,0/5,0/4,0/3')
      if (engine === chromium && !phone) {
        await t('pdf').dragTo(p.getByRole('button', { name: '周五', exact: true }))
        assert.equal(await t('pdf').locator('.when').innerText(), '周五')
        await t('extra').dragTo(p.locator('.goalname'))
        await score('0/7,0/6,0/5,0/4')
      }
      await act(box('pdf'))
      await p.reload()
      await score('0/6,0/5,0/4,0/3')
      assert.equal(await t('pdf').locator('.when').innerText(), '周一')
      if (live)
        assert.deepEqual(await p.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
      assert.deepEqual(errors, [])
      assert.deepEqual(network, [])
      console.log(
        'PASS',
        engine.name(),
        width,
        'progress, reschedule, link, undo, reset, no external requests',
      )
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
