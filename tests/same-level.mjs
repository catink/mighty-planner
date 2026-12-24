// Run after npm run build. All plans are synthetic and stay in an isolated browser profile.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask, validData } = await tsImport('../src/model.ts', import.meta.url)
const monday = '2026-05-11'
const friday = '2026-05-15'
const fixture = {
  version: 1,
  lists: [{ id: 'design', name: '设计', color: '#3177af' }],
  tasks: [
    newTask({ id: 'A', title: '准备作品展示', date: monday, span: 'week' }),
    newTask({
      id: 'B',
      title: '完善展板',
      date: friday,
      span: 'week',
      list: 'design',
      remind: friday + 'T14:00',
    }),
    newTask({
      id: 'D',
      title: '画出布局草图',
      date: monday,
      slot: 'morning',
      parent: 'B',
      list: 'design',
    }),
  ],
  habits: [],
  focus: [],
  reviews: {},
}
assert.ok(validData(fixture))
const url = new URL('../dist/index.html', import.meta.url).href
for (const engine of [chromium, webkit]) {
  const mobile = engine === webkit
  const browser = await engine.launch(mobile ? {} : { channel: 'chrome' })
  try {
    const page = await browser.newPage({
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      hasTouch: mobile,
      isMobile: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    })
    page.setDefaultTimeout(5500)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route(/^https?:/, (route) => route.abort())
    await page.clock.setFixedTime(new Date(monday + 'T09:00:00+08:00'))
    await page.addInitScript((data) => {
      if (!localStorage.getItem('shixu-plans-v1'))
        localStorage.setItem('shixu-plans-v1', JSON.stringify(data))
    }, fixture)
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')))
    const act = (locator) => (mobile ? locator.tap() : locator.click())
    const week = () => act(page.locator('.scope [title="周计划"]'))
    const shelf = page.locator('.goalShelf')
    const row = (id) => shelf.locator('[data-plan-id="' + id + '"]')
    const score = async (n) => {
      await shelf.locator('.goalTop small').waitFor()
      assert.equal((await shelf.locator('.goalTop small').innerText()).replace(/\s/g, ''), '0/' + n)
      assert.equal(await row('B').count(), 1, 'the weekly child occurs once in the shelf')
      assert.equal(
        await page.locator('.weekGrid [data-plan-id="B"]').count(),
        0,
        'a week anchor must not create a day task',
      )
      assert.equal(await page.locator('.weekGrid [data-plan-id="D"]').count(), 1)
    }
    const nested = async () => {
      await shelf.locator('.goalChildren [data-plan-id="B"]').waitFor()
      await score(1)
      await row('D').waitFor()
      const expected = structuredClone(fixture)
      expected.tasks[1].parent = 'A'
      assert.deepEqual(
        await read(),
        expected,
        'link only the parent, never rewrite the date, reminder or children',
      )
    }

    await page.goto(url)
    await week()
    await score(2)
    if (mobile) {
      await act(row('A').locator('.goalConnect'))
      await act(
        page.locator('.pickerOption').filter({ has: page.getByText('完善展板', { exact: true }) }),
      )
      await act(page.getByRole('button', { name: /保存关联/ }))
    } else await row('B').dragTo(row('A'))
    await nested()
    await page.reload()
    await week()
    await nested()

    await act(page.locator('[title="筛选和排序"]'))
    const filter = page.getByLabel('筛选清单', { exact: true })
    await filter.selectOption('design')
    await row('A').waitFor({ state: 'detached' })
    await row('B').waitFor()
    await score(1)
    await filter.selectOption('')
    await nested()
    await act(shelf.getByRole('button', { name: '解除关联 · 完善展板', exact: true }))
    await shelf.locator('.goalChildren [data-plan-id="B"]').waitFor({ state: 'detached' })
    await score(2)
    assert.deepEqual(await read(), fixture)
    assert.deepEqual(errors, [])
    console.log(
      'PASS',
      engine.name(),
      'week → week → day: single nested row, count, reload, filter and unlink',
    )
  } finally {
    await browser.close()
  }
}
