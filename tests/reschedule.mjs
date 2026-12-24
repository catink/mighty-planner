// Synthetic Monday in Beijing, using only the local desktop build and fresh browser contexts.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask } = await tsImport('../src/model.ts', import.meta.url)
const monday = '2026-05-11'
const tuesday = '2026-05-12'
const plan = newTask({
  id: 'day',
  title: '核对检索结果',
  date: monday,
  time: '10:30',
  remind: monday + 'T09:00',
  deadline: '2026-05-15',
  tags: ['测试'],
})
const goal = newTask({ id: 'week', title: '完成检索', span: 'week', date: monday })
const other = newTask({ id: 'other', title: '准备演示', date: tuesday, remind: tuesday + 'T16:00' })
const fixture = { version: 1, tasks: [plan, goal, other], lists: [], habits: [], focus: [], reviews: {} }
const browser = await chromium.launch({ channel: 'chrome' })

async function setup(mobile = false) {
  const p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1024 },
    hasTouch: mobile,
    isMobile: mobile,
    locale: 'zh-CN',
    timezoneId: 'America/Los_Angeles',
  })
  p.setDefaultTimeout(5000)
  await p.route(/^https?:/, (route) => route.abort())
  await p.clock.setFixedTime(new Date(monday + 'T08:00:00+08:00'))
  await p.addInitScript((data) => {
    if (!localStorage.getItem('shixu-plans-v1'))
      localStorage.setItem('shixu-plans-v1', JSON.stringify(data))
  }, fixture)
  await p.goto(new URL('../dist/index.html', import.meta.url).href)
  await p.locator('.day [data-plan-id="day"]').waitFor()
  return p
}

async function check(p, changes = {}) {
  const { tasks } = await p.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')))
  assert.deepEqual(
    tasks.find((t) => t.id === other.id),
    other,
  )
  const current = tasks.find((t) => t.id === plan.id)
  // A drag can reorder the task in the destination slot.
  assert.deepEqual(current, { ...plan, ...changes, order: current.order })
}

async function dragAndUndo(p) {
  await p.locator('.scope [title="周计划"]').click()
  const source = p.locator('.weekGrid [data-plan-id="day"]')
  const mornings = p.locator('.weekGrid .morning')
  await source.dragTo(mornings.nth(0), { targetPosition: { x: 5, y: 5 } })
  await check(p)
  await source.dragTo(p.locator('.goalSummary[data-goal-id="week"]'))
  await p.locator('.goalChild[data-plan-id="day"]').waitFor()
  await check(p, { parent: goal.id })
  await source.dragTo(mornings.nth(1))
  await mornings.nth(1).locator('[data-plan-id="day"]').waitFor()
  await check(p, { date: tuesday, remind: '', parent: goal.id })
  await p.locator('[title="撤销上一步"]').click()
  await check(p, { parent: goal.id })
  await source.dragTo(mornings.nth(1))
  await p.locator('.toast').getByText('重设提醒', { exact: true }).click()
  const dialog = p.getByRole('dialog')
  await dialog.getByLabel('提醒', { exact: true }).waitFor()
  assert.equal(await dialog.getByLabel('计划名称').inputValue(), plan.title)
  assert.equal(await dialog.getByLabel('快捷提醒日期').inputValue(), tuesday)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await check(p, { date: tuesday, remind: '', parent: goal.id })
  console.log('PASS same slot, goal link, Monday → Tuesday drag, undo and reminder shortcut')
}

async function editor(p) {
  const dialog = p.getByRole('dialog')
  const button = (name) => dialog.getByRole('button', { name, exact: true })
  const field = (name) => dialog.getByLabel(name, { exact: true })
  async function changeDate() {
    await p.locator('.day [data-plan-id="day"] .taskTitle').click()
    await button('时间安排').click()
    await field('计划日期').fill(tuesday)
    assert.equal(await field('提醒').inputValue(), '')
    await check(p) // Changing a draft cannot cancel a saved alarm.
  }
  await changeDate()
  await field('计划日期').fill(monday)
  assert.equal(await field('提醒').inputValue(), plan.remind)
  await field('计划日期').fill(tuesday)
  await button('取消').click()
  await check(p)
  await changeDate()
  await button('保存修改').click()
  await check(p, { date: tuesday, remind: '' })
  await p.locator('.toast').getByText('撤销', { exact: true }).click()
  await check(p)
  await changeDate()
  if (!(await field('提醒').isVisible())) await button('提醒设置').click()
  assert.equal(await field('快捷提醒日期').inputValue(), tuesday)
  await button('上午 09:00').click()
  await button('保存修改').click()
  await check(p, { date: tuesday, remind: tuesday + 'T09:00' })

  // At the old alarm time, reopening must stay quiet. The new time is still actionable.
  await p.clock.setFixedTime(new Date(monday + 'T09:00:01+08:00'))
  await p.reload()
  await p.locator('.day').waitFor()
  assert.equal(await p.locator('.dueAlert').count(), 0)
  await p.clock.setFixedTime(new Date(tuesday + 'T09:00:01+08:00'))
  await p.reload()
  await p.locator('.dueAlert').getByText('北京时间 09:00').waitFor()
  console.log('PASS editor cancel, clear, reselect, reload and Beijing alarm', p.viewportSize().width)
}

async function board(p) {
  await p.locator('.nav').filter({ hasText: '看板' }).first().click()
  const moveTo = (id, column) =>
    p
      .locator('.board [data-plan-id="' + id + '"]')
      .dragTo(p.locator('.board h3').filter({ hasText: column }))
  const dialog = p.getByRole('dialog')
  for (const [column, date] of [
    ['其他日期', tuesday],
    ['待安排', ''],
  ]) {
    await moveTo(plan.id, column)
    await dialog.waitFor()
    assert.equal(await dialog.getByLabel('提醒', { exact: true }).inputValue(), '')
    await dialog.getByRole('button', { name: '保存修改', exact: true }).click()
    await check(
      p,
      date ? { date, remind: '' } : { date, span: 'inbox', time: '', slot: 'any', remind: '' },
    )
    await p.locator('[title="撤销上一步"]').click()
    await check(p)
  }
  await moveTo(other.id, '今天')
  const tasks = await p.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks)
  const moved = tasks.find((t) => t.id === other.id)
  assert.equal(moved.date, monday)
  assert.equal(moved.remind, '')
  console.log('PASS board date change, return to inbox and move to today')
}

try {
  for (const [run, mobile] of [
    [dragAndUndo, false],
    [board, false],
    [editor, false],
    [editor, true],
  ]) {
    const p = await setup(mobile)
    await run(p)
    await p.close()
  }
} finally {
  await browser.close()
}
