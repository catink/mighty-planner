// Local desktop build only. Seed once so reload exercises the saved hierarchy.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask, today, addDays, progress } = await tsImport('../src/model.ts', import.meta.url)
const date = today()
const tasks = [
  newTask({
    id: 'day',
    title: '整理阅读笔记',
    date,
    list: 'study',
    time: '10:30',
    duration: 45,
    priority: 2,
    tags: ['阅读'],
    notes: '记录疑问',
    deadline: addDays(date, 2),
    remind: addDays(date, 1) + 'T09:00',
  }),
  newTask({ id: 'week', span: 'week', date, title: '完成本周阅读' }),
  newTask({ id: 'month', span: 'month', date, title: '整理月度书单' }),
  newTask({ id: 'quarter', span: 'quarter', date, title: '完成季度专题' }),
  newTask({ id: 'year', span: 'year', date, title: '年度阅读目标' }),
  newTask({ id: 'other', date, title: '散步', slot: 'evening' }),
]
const expected = {
  version: 1,
  tasks,
  lists: [{ id: 'study', name: '学业', color: '#a174e8' }],
  habits: [],
  focus: [],
  reviews: {},
}
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 }, locale: 'zh-CN' })
  page.setDefaultTimeout(6000)
  await page.route(/^https?:/, (route) => route.abort())
  await page.addInitScript((data) => {
    if (!localStorage.getItem('shixu-plans-v1'))
      localStorage.setItem('shixu-plans-v1', JSON.stringify(data))
  }, expected)
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')))
  const scope = (title) => page.locator('.scope [title="' + title + '"]').click()
  const row = (id) => page.locator('[data-plan-id="' + id + '"]:visible').first()
  const goal = (id) => page.locator('[data-goal-id="' + id + '"]:visible').first()
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const scopes = ['周计划', '月计划', '季度计划', '年度计划']
  for (const [index, label] of scopes.entries()) {
    await scope(label)
    const child = tasks[index]
    const parent = tasks[index + 1]
    await row(child.id).dragTo(goal(parent.id))
    await page.waitForFunction(
      ([id, parent]) =>
        JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks.find((t) => t.id === id)?.parent ===
        parent,
      [child.id, parent.id],
    )
    child.parent = parent.id
    assert.deepEqual(await read(), expected, label + '拖动关联只能修改子项的上级')
  }

  const checkChain = async (stamp) => {
    const saved = await read()
    for (const task of tasks.slice(0, 5)) {
      task.done = stamp
      assert.deepEqual(progress(saved.tasks, task.id), { done: stamp ? 1 : 0, total: 1 })
    }
    assert.deepEqual(saved, expected)
  }
  await scope('日计划')
  await checkChain(0)
  await row('day').getByRole('button', { name: '完成 整理阅读笔记', exact: true }).click()
  const completedAt = (await read()).tasks[0].done
  assert(completedAt > 0)
  await checkChain(completedAt)
  await page.reload()
  await row('day').waitFor()
  await checkChain(completedAt)
  await row('day').getByRole('button', { name: '重新打开 整理阅读笔记', exact: true }).click()
  await checkChain(0)
  await page.reload()
  await row('day').waitFor()
  await checkChain(0)
  console.log('PASS drag day → week → month → quarter → year, progress, completion, reopen and reload')
} finally {
  await browser.close()
}
