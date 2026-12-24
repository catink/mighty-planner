// npm run build && node tests/year-film.mjs
// Use a new browser profile for each case. No real plans, server, or network.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask, validData } = await tsImport('../src/model.ts', import.meta.url)
const url = new URL('../dist/index.html', import.meta.url).href
const cache = '@year-film-2026'
const title = '验证检索结果'
const when = Date.parse('2026-06-01T14:25:00+08:00')
const fixture = {
  version: 1,
  tasks: [
    newTask({ id: 'one', title, date: '2026-06-01', created: when - 600000, done: when, list: 'work' }),
    newTask({ id: 'two', title: '待完成的任务', date: '2026-09-01', created: when, list: 'work' }),
  ],
  lists: [{ id: 'work', name: '研究', color: '#537dec' }],
  habits: [{ id: 'habit', title: '做笔记', days: ['2026-06-01'], color: '#238a85' }],
  focus: [{ task: 'one', title, minutes: 25, at: when }],
  reviews: { 'year-2026-01-01': '年度原始笔记', 'week-2026-06-01': '每周原始笔记' },
}
assert.ok(validData(fixture))

async function check(browser, phone, day) {
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: phone,
    hasTouch: phone,
    locale: 'zh-CN',
    // At 00:15 in Beijing it is still the previous day in California.
    timezoneId: 'America/Los_Angeles',
  })
  try {
    const unexpected = []
    page.on('pageerror', (e) => unexpected.push(e.message))
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) unexpected.push(req.url())
    })
    await page.route(/^https?:/, (r) => r.abort())
    page.setDefaultTimeout(6500)
    await page.clock.setFixedTime(new Date(day + 'T00:15:00+08:00'))
    await page.addInitScript((data) => {
      if (!localStorage.getItem('shixu-plans-v1'))
        localStorage.setItem('shixu-plans-v1', JSON.stringify(data))
    }, fixture)
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')))
    const activate = (loc) => (phone ? loc.tap() : loc.click())
    const button = (name) => page.getByRole('button', { name, exact: true })
    const invite = page.locator('.reviewInvite')
    const film = page.locator('.yearFeature')
    const canvas = page.locator('canvas:visible')
    await page.goto(url)
    await page.locator('.app').waitFor()
    if (day === '2026-09-30') {
      assert.equal(await invite.count(), 0)
      assert.equal(
        await page.getByRole('button', { name: /查看季度|季度总结|季度回顾|查看年度回顾/ }).count(),
        0,
      )
      assert.deepEqual(await data(), fixture)
    } else {
      await invite.getByText(/2026/).waitFor()
      assert.equal(await film.count(), 0)
      assert.equal((await data()).reviews[cache], undefined)
      await activate(button('查看年度回顾'))
      await film.waitFor()
      await page.getByText(fixture.reviews['year-2026-01-01'], { exact: true }).waitFor()
      await button('生成年度短片').waitFor()
      assert.equal(await canvas.count(), 0)
      assert.equal((await data()).reviews[cache], undefined)
      assert.equal(await page.locator('.review textarea').count(), 0)
      await activate(button('生成年度短片'))
      await canvas.waitFor()
      await page.waitForFunction(
        (k) => !!JSON.parse(localStorage.getItem('shixu-plans-v1')).reviews[k],
        cache,
      )
      const saved = await data()
      assert.ok(validData(saved))
      assert.ok(saved.reviews[cache].trim())
      assert.equal(saved.reviews['@year-film-2027'], undefined)
      for (const [k, v] of Object.entries(fixture.reviews)) assert.equal(saved.reviews[k], v)
      for (const k of ['tasks', 'lists', 'habits', 'focus']) assert.deepEqual(saved[k], fixture[k])
      await activate(button('关闭短片'))
      await canvas.waitFor({ state: 'hidden' })
      await activate(button('播放年度短片'))
      await canvas.waitFor()
      await activate(button('关闭短片'))
      assert.equal((await data()).reviews[cache], saved.reviews[cache])
      await page.reload()
      await page.locator('.app').waitFor()
      assert.equal(await invite.count(), 0)
      assert.deepEqual(await data(), saved)
    }
    assert.deepEqual(unexpected, [])
    console.log(
      'PASS',
      phone ? 'mobile WebKit' : 'desktop Chrome',
      day,
      day === '2026-09-30'
        ? 'no quarter invitation'
        : 'year 2026, explicit local generation, replay and persistence',
    )
  } finally {
    await page.close()
  }
}
for (const engine of [chromium, webkit]) {
  const phone = engine === webkit
  const browser = await engine.launch(phone ? {} : { channel: 'chrome' })
  try {
    for (const day of ['2026-09-30', '2026-12-31', '2027-01-03']) await check(browser, phone, day)
  } finally {
    await browser.close()
  }
}
