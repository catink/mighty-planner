// Purely local. Los Angeles still sees Dec 30 at this Beijing instant.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask, validData } = await tsImport('../src/model.ts', import.meta.url)
const today = '2026-12-31'
const tomorrow = '2027-01-01'
const task = newTask({
  id: 'today',
  title: '整理项目数据',
  date: today,
  time: '10:30',
  slot: 'morning',
  remind: today + 'T09:00',
  deadline: '2027-01-05',
  tags: ['测试'],
})
const fixture = { version: 1, tasks: [task], lists: [], habits: [], focus: [], reviews: {} }
assert.ok(validData(fixture))

async function exercise(page, engine) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.route(/^https?:/, (r) => r.abort())
  await page.clock.setFixedTime(new Date(today + 'T08:00:00+08:00'))
  await page.addInitScript((d) => localStorage.setItem('shixu-plans-v1', JSON.stringify(d)), fixture)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const source = page.locator('.day [data-plan-id="today"] .taskTitle')
  const bar = page.locator('.dateDropBar')
  const target = bar.locator('button[data-drop-date="' + tomorrow + '"]')
  const toast = page.locator('.toast')
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks)
  const midpoint = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
  const session = engine === chromium ? await page.context().newCDPSession(page) : null
  // WebKit's Playwright adapter only supports native tap, not continuous touch.
  const fire = (type, point) => {
    const ended = type === 'End' || type === 'Cancel'
    if (session)
      return session.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: ended ? [] : [{ ...point, id: 1 }],
      })
    return source.evaluate(
      (el, { type, point, ended }) => {
        const e = new Event('touch' + type.toLowerCase(), { bubbles: true, cancelable: true })
        const changedTouches = [{ clientX: point.x, clientY: point.y, identifier: 1 }]
        Object.assign(e, { touches: ended ? [] : changedTouches, changedTouches })
        el.dispatchEvent(e)
      },
      { type, point, ended },
    )
  }
  async function hold() {
    await source.scrollIntoViewIfNeeded()
    const start = await midpoint(source)
    await fire('Start', start)
    await target.waitFor()
    assert.match(await target.innerText(), /明天/)
    const end = await midpoint(target)
    assert.ok(
      await target.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), end),
      'tomorrow must be visible and hit-testable without scrolling',
    )
    return { start, end }
  }
  async function moved() {
    await bar.waitFor({ state: 'hidden' })
    await source.waitFor({ state: 'hidden' })
    await toast.getByText('重设提醒', { exact: true }).waitFor()
    const tasks = await read()
    assert.deepEqual(tasks, [{ ...task, date: tomorrow, remind: '', order: tasks[0].order }])
    assert.equal(await page.getByRole('dialog').count(), 0)
  }

  await source.tap()
  const editor = page.getByRole('dialog')
  await editor.getByRole('button', { name: '取消', exact: true }).tap()
  await editor.waitFor({ state: 'hidden' })
  assert.equal(await bar.isVisible(), false)
  assert.deepEqual(await read(), [task])

  const origin = await midpoint(source)
  const swipe = { ...origin, y: origin.y - 45 }
  await fire('Start', origin)
  await fire('Move', swipe)
  await page.waitForTimeout(440)
  assert.equal(await bar.isVisible(), false)
  await fire('End', swipe)
  assert.deepEqual(await read(), [task])
  const same = await hold()
  const originalDay = bar.locator('button[data-drop-date="' + today + '"]')
  assert.equal(await originalDay.isDisabled(), true)
  const current = await midpoint(originalDay)
  await fire('Move', current)
  await fire('End', current)
  await bar.waitFor({ state: 'hidden' })
  assert.deepEqual(await read(), [task])
  const cancelled = await hold()
  await fire('Move', cancelled.end)
  await fire('Cancel', cancelled.end)
  await bar.waitFor({ state: 'hidden' })
  assert.deepEqual(await read(), [task])

  const drag = await hold()
  await fire('Move', drag.end)
  await fire('End', drag.end)
  await moved()
  await toast.getByText('撤销', { exact: true }).tap()
  await source.waitFor()
  assert.deepEqual(await read(), [task])
  if (await toast.isVisible()) await toast.getByLabel('关闭提示').tap()

  const tap = await hold()
  await fire('End', tap.start)
  await target.tap()
  await moved()
  await toast.getByText('重设提醒', { exact: true }).tap()
  const reminderDate = editor.getByLabel('快捷提醒日期')
  await reminderDate.waitFor()
  assert.equal(await reminderDate.inputValue(), tomorrow)
  assert.deepEqual(errors, [])
}

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: 'zh-CN',
      timezoneId: 'America/Los_Angeles',
    })
    await exercise(page, engine)
    console.log(
      'PASS',
      engine.name(),
      'day touch: tap, cancel, Dec 31 → Jan 1, undo, hold and tap, reminder reset',
    )
  } finally {
    await browser.close()
  }
}
