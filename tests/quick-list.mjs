// Run against the local build only, with a separate in-memory browser profile per engine.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const lists = [
  { id: 'work', name: '工作', color: '#5481f9' },
  { id: 'study', name: '学业', color: '#a174e8' },
  { id: 'long', name: '跨部门项目协作与年度进度跟踪', color: '#26b49b' },
]
for (const engine of [webkit, chromium]) {
  const mobile = engine === webkit
  const browser = await engine.launch(mobile ? {} : { channel: 'chrome' })
  try {
    const page = await browser.newPage({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: mobile ? { width: 320, height: 568 } : { width: 1244, height: 680 },
      locale: 'zh-CN',
    })
    page.setDefaultTimeout(5000)
    await page.route(/^https?:/, (route) => route.abort())
    await page.addInitScript((data) => localStorage.setItem('shixu-plans-v1', JSON.stringify(data)), {
      version: 1,
      tasks: [],
      lists,
      habits: [],
      reviews: {},
      focus: [],
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const form = page.locator('form.quick')
    const input = form.getByLabel('快速添加', { exact: true })
    const picker = form.locator('select[aria-label="快速添加清单"]')
    const button = (name) => page.getByRole('button', { name, exact: true })
    const submit = async (title) => {
      await input.fill(title)
      await input.press('Enter')
    }
    assert.equal(await picker.inputValue(), '')
    const draft = '下午3点 讨论课题 #工作 #资料'
    await input.fill(draft)
    await picker.selectOption('long')
    for (const el of [form, page.locator('main')])
      assert(await el.evaluate((x) => x.scrollWidth <= x.clientWidth + 1), 'Horizontal overflow')
    await picker.selectOption('study')
    assert.equal(await input.inputValue(), draft)
    await input.press('Enter')
    assert.equal(await picker.inputValue(), '')
    await picker.selectOption('work')
    await input.fill('核对会议安排')
    await form.locator('button[type=submit]').click()

    await input.fill('整理课程笔记')
    await picker.selectOption('study')
    await button('补充详情').click()
    assert.equal(await page.getByLabel('新计划清单', { exact: true }).inputValue(), 'study')
    await button('创建计划').click()

    await picker.selectOption('study')
    await form.locator('[title="批量添加"]').click()
    const bulk = page.locator('.bulk select[aria-label="批量添加清单"]')
    assert.equal(await bulk.inputValue(), 'study')
    await page.locator('.bulk textarea').fill('准备周报\n复核数据')
    await bulk.selectOption('work')
    await button('添加 2 项').click()
    assert.equal(await picker.inputValue(), '')

    await page.locator('[title="筛选和排序"]').click()
    await page.getByLabel('筛选清单', { exact: true }).selectOption('study')
    assert.equal(await picker.inputValue(), 'study')
    await submit('筛选页添加')
    await page.locator('.day .task').filter({ hasText: '整理课程笔记' }).locator('.cat').click()
    await page.getByRole('heading', { name: '学业', exact: true }).waitFor()
    assert.equal(await picker.inputValue(), 'study')
    await submit('清单页添加')
    await picker.selectOption('')
    await submit('暂不分类')
    assert.equal(await picker.inputValue(), 'study')

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks)
    assert.equal(saved[0].time, '15:00')
    assert.deepEqual(
      saved.map((t) => [t.title, t.list, t.tags]),
      [
        ['讨论课题', 'study', ['工作', '资料']],
        ['核对会议安排', 'work', []],
        ['整理课程笔记', 'study', []],
        ['准备周报', 'work', []],
        ['复核数据', 'work', []],
        ['筛选页添加', 'study', []],
        ['清单页添加', 'study', []],
        ['暂不分类', '', []],
      ],
    )
    console.log('PASS', engine.name(), 'quick list, details, batch, filter, list defaults and no list')
  } finally {
    await browser.close()
  }
}
