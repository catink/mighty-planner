// Run after npm run build. All plans are synthetic and stay in an isolated browser profile.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask, validData } = await tsImport('../src/model.ts', import.meta.url)
const monday = '2026-12-28'
const friday = '2027-01-01'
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
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const pick = page.locator('.childTypes button')
    const days = page.locator('.childDays button')
    const link = async () => {
      await act(row('B').locator('.goalConnect'))
      await act(btn('新建子计划'))
      await pick.first().waitFor()
      assert.equal(await page.locator('.toast').count(), 0)
      assert.equal(await page.locator('.childTypes [aria-pressed=true]').count(), 0)
    }
    const create = async (title) => {
      await page.locator('.titleInput').fill(title)
      await act(btn('创建计划'))
      await page.locator('.titleInput').waitFor({ state: 'hidden' })
    }
    const verify = async (title, span, date) => {
      const tasks = (await read()).tasks.filter((t) => t.title === title)
      assert.equal(tasks.length, 1)
      const t = tasks[0]
      assert.deepEqual(
        [t.span, t.date, t.parent, t.list, t.slot, t.time],
        [span, date, 'B', 'design', 'any', ''],
      )
      if (span === 'week') {
        assert.equal(await row(t.id).count(), 1)
        assert.equal(await page.locator('.weekGrid [data-plan-id="' + t.id + '"]').count(), 0)
      }
    }
    await page.goto(url)
    await week()
    await link()
    await act(pick.first())
    await create('周内沟通')
    await verify('周内沟通', 'week', friday)
    await link()
    await act(pick.last())
    assert.equal(await days.count(), 7)
    await act(days.first())
    await create('周一沟通')
    await verify('周一沟通', 'day', monday)
    const details = async () => {
      await act(row('B').locator('.goalTitle').first())
      await act(btn('更多选项'))
    }
    await details()
    const text = page.getByLabel('添加子计划', { exact: true })
    await text.fill('联络甲方\n联络乙方')
    await act(btn('保存修改'))
    await page.getByText('请选择周任务或日任务', { exact: true }).waitFor()
    await act(pick.last())
    await act(btn('保存修改'))
    await page.getByText('请选择日任务的日期', { exact: true }).waitFor()
    await act(days.last())
    await act(pick.first())
    await act(btn('保存修改'))
    await verify('联络甲方', 'week', friday)
    await verify('联络乙方', 'week', friday)
    await details()
    await text.fill('周日沟通')
    await act(pick.last())
    await act(days.last())
    await act(btn('保存修改'))
    await verify('周日沟通', 'day', '2027-01-03')
    assert.deepEqual(errors, [])
    console.log(engine.name(), 'weekly child choices passed')
  } finally {
    await browser.close()
  }
}
