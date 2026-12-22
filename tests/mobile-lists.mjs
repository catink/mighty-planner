// Run node tests/mobile-lists.mjs after the regular build. No live accounts or APIs.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'

const { newTask } = await tsImport('../src/model.ts', import.meta.url)
const lists = [
  { id: 'work', name: '工作', color: '#5481f9' },
  { id: 'study', name: '学业', color: '#a174e8' },
  { id: 'long', name: '跨部门年度项目策划与执行进度跟踪', color: '#26b49b' },
]
const tasks = [
  newTask({ title: '提交周报', list: 'work', slot: 'morning' }),
  newTask({
    title: '整理本周课程笔记和需要请教的问题，阅读 DesignSystemsReadingGroup 的材料',
    list: 'study',
    time: '14:30',
    priority: 3,
    tags: ['阅读'],
  }),
  newTask({ title: '核对会议纪要', list: 'long', slot: 'evening' }),
  newTask({ title: '暂未分类', tags: ['工作'] }),
]
const fixture = { version: 1, tasks, lists, habits: [], focus: [], reviews: {} }

async function checkRows(page, view) {
  const rows = page.locator(view + ' .task')
  await rows.first().waitFor()
  assert.equal(await rows.count(), tasks.length)
  for (const task of tasks) {
    const row = rows.filter({ has: page.getByText(task.title, { exact: true }) })
    const badge = row.locator('button.cat')
    const list = lists.find((l) => l.id === task.list)
    if (!list) {
      assert.equal(await badge.count(), 0, 'A tag must not turn into a list badge')
      continue
    }
    const where = [view, page.viewportSize().width, list.name].join(' ')
    assert(await badge.isVisible(), where)
    assert.equal(await badge.locator('span').textContent(), list.name)
    const dot = badge.locator('i')
    assert(await dot.isVisible(), where)
    const expected = list.color
      .slice(1)
      .match(/../g)
      .map((hex) => parseInt(hex, 16))
    assert.equal(
      await dot.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(' + expected.join(', ') + ')',
    )
    if (list.id === 'long') assert((await badge.getAttribute('title'))?.includes(list.name), where)
    else assert(await badge.locator('span').evaluate((s) => s.scrollWidth <= s.clientWidth + 1), where)
    const fits = await row.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const badge = el.querySelector('.cat').getBoundingClientRect()
      const controls = el.querySelectorAll('.taskTitle, .check, .actions')
      return (
        el.scrollWidth <= el.clientWidth + 1 &&
        badge.left >= box.left - 1 &&
        badge.right <= box.right + 1 &&
        Array.from(controls).every((control) => {
          const r = control.getBoundingClientRect()
          return (
            r.right <= badge.left + 1 ||
            r.left >= badge.right - 1 ||
            r.bottom <= badge.top + 1 ||
            r.top >= badge.bottom - 1
          )
        })
      )
    })
    assert(fits, where + ' overlaps a control or overflows the row')
  }
}

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const page = await browser.newPage({ isMobile: true, hasTouch: true, locale: 'zh-CN' })
    page.setDefaultTimeout(5000)
    await page.route(/^https?:/, (route) => route.abort())
    await page.addInitScript(
      (data) => localStorage.setItem('shixu-plans-v1', JSON.stringify(data)),
      fixture,
    )
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 812 })
      await checkRows(page, '.day')
      assert(await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    }
    await page.locator('.scope [title="周计划"]').click()
    await checkRows(page, '.weekGrid')
    await page.locator('.mobileDock').getByText('我的').click()
    await page.locator('.side').getByText('看板', { exact: true }).click()
    await checkRows(page, '.board')
    await page.locator('.mobileDock').getByText('今天').click()
    const work = page.locator('.day .task').filter({ hasText: '提交周报' })
    await work.locator('.cat').tap()
    await page.getByRole('heading', { name: '工作', exact: true }).waitFor()
    const row = page.locator('.listView .task')
    assert.equal(await row.count(), 1)
    await row.locator('.check').tap()
    await row.locator('.taskTitle').tap()
    await page.getByLabel('计划名称', { exact: true }).fill('提交本周周报')
    await page.getByRole('button', { name: '保存修改' }).tap()
    await page.getByText('提交本周周报', { exact: true }).waitFor()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks)
    assert(saved[0].done > 0)
    assert.deepEqual(saved, [
      { ...tasks[0], done: saved[0].done, title: '提交本周周报' },
      ...tasks.slice(1),
    ])
    console.log('PASS', engine.name(), 'mobile lists, navigation, completion and editing')
  } finally {
    await browser.close()
  }
}
