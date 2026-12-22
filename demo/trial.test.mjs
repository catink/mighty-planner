// node demo/trial.test.mjs [public Pages URL]. No accounts, permissions or real plans.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const local = new URL('../output/mighty-planner-demo.html', import.meta.url).href
const url = process.argv[2] || local
const title = '标注答案页码'
const week = '跑通单篇论文检索'
const seed = '按页提取一篇 PDF 的文本'

async function exercise(page, phone) {
  const act = (link) => (phone ? link.tap() : link.click())
  const inDay = (text) => page.locator('.day .task').filter({ hasText: text })
  const quick = page.getByLabel('快速添加', { exact: true })
  async function add(text) {
    await quick.fill(text)
    await quick.press('Enter')
  }
  async function initial() {
    await page.locator('.trialBar').waitFor()
    await inDay(seed).waitFor()
    assert.equal(await inDay(title).count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await page.locator('input[type=file],a[download]').count(), 0)
  }
  await initial()
  await act(inDay(seed).locator('.taskTitle'))
  const name = page.getByLabel('计划名称', { exact: true })
  await name.fill('提取论文正文')
  await act(page.getByRole('button', { name: '保存修改' }))
  await inDay('提取论文正文').waitFor()
  await act(page.locator(phone ? '.mobileDock' : '.tm-tabs').getByRole('button', { name: /团队/ }))
  await page.locator('.tb-readonly').waitFor()
  await page.getByLabel('按负责人筛选').selectOption('editor')
  assert.equal(await page.locator('.tb-row').count(), 2)
  assert.equal(await page.locator('.tb-toggle:enabled').count(), 0)
  await act(page.locator('.tm-back'))
  await inDay('提取论文正文').waitFor()
  await act(page.locator('.trialBar button').last())
  const info = page.locator('.trialInfo')
  assert.equal(
    await info.getByRole('link').getAttribute('href'),
    'https://github.com/catink/mighty-planner/blob/main/AI-SETUP.md',
  )
  await info.getByRole('button', { name: '复制给 AI' }).waitFor()
  await act(page.locator('.dialog [aria-label="关闭"]'))
  await add(title)
  await inDay(title).waitFor()
  await act(page.locator('.scope [title="周计划"]'))
  const target = page.locator('.goalSummary').filter({ hasText: week })
  const score = (value) => target.locator('.goalProgress').filter({ hasText: value }).waitFor()
  await score('0/3')
  const task = page.locator('.weekGrid .task').filter({ hasText: title })
  if (phone) {
    await act(target.locator('.goalConnect'))
    await act(page.locator('.pickerOption').filter({ hasText: title }))
    await act(page.getByRole('button', { name: /保存关联/ }))
  } else {
    // Start on Wednesday and move to Friday, then attach that same item.
    const friday = page.locator('.weekGrid section').nth(4).locator('.morning')
    await task.dragTo(friday)
    await friday.locator('.task').filter({ hasText: title }).waitFor()
    // The first drag may scroll the top edge of the goal behind the toolbar.
    await target.scrollIntoViewIfNeeded()
    await task.dragTo(target)
  }
  await score('0/4')
  await act(task.locator('.check'))
  await score('1/4')
  if (phone) {
    const dock = page.locator('.mobileDock')
    const tree = dock.getByRole('button', { name: '目标', exact: true })
    if (await tree.isVisible()) await act(tree)
    else {
      await act(dock.getByRole('button', { name: '我的', exact: true }))
      await act(page.locator('.side .nav').filter({ hasText: '目标树' }))
    }
  } else await act(page.locator('.side .nav').filter({ hasText: '目标树' }))
  for (const [goal, count] of [
    [week, '1/4'],
    ['让回答标出原文页码', '1/5'],
    ['做出论文问答助手原型', '1/6'],
    ['发布我的第一个 LLM 项目', '1/7'],
  ]) {
    const row = page.locator('.tree .task').filter({ has: page.getByText(goal, { exact: true }) })
    await row.locator('.subCount').filter({ hasText: count }).waitFor()
  }

  await act(page.locator('.trialBar').getByRole('button', { name: /重置/ }))
  await initial()
  // Limit is real, not a cosmetic counter. Reload must discard even the five allowed additions.
  for (let i = 1; i <= 5; i++) {
    await add(title + i)
    await inDay(title + i).waitFor()
  }
  await add(title + 6)
  await page.locator('.toast.trialWarning').waitFor()
  assert.equal(await quick.inputValue(), title + 6)
  assert.equal(await inDay(title + 6).count(), 0)
  assert.equal(await inDay(title).count(), 5)
  if (!phone) {
    await act(page.locator('[title="批量添加"]'))
    const batch = page.getByRole('dialog', { name: '批量添加计划' })
    await batch.locator('textarea').fill('草稿甲\n草稿乙')
    await act(batch.getByRole('button', { name: '添加 2 项' }))
    assert.equal(await batch.locator('textarea').inputValue(), '草稿甲\n草稿乙')
    await act(batch.getByRole('button', { name: '取消' }))
    assert.equal(await inDay('草稿甲').count(), 0)
  }
  await page.reload()
  await initial()
  await act(page.locator('.scope [title="周计划"]'))
  await score('0/3')
  if (phone) await act(page.locator('.mobileDock').getByRole('button', { name: '我的', exact: true }))
  const settings = page.locator('.side .nav').filter({ hasText: '设置与备份' })
  if (await settings.isVisible()) await act(settings)
  assert.equal(await page.locator('input[type=file],a[download]').count(), 0)
  assert.equal(
    await page
      .getByRole('button', { name: /导出完整备份|从备份恢复|导出未完成日程/ })
      .and(page.locator(':enabled'))
      .count(),
    0,
  )
}

for (const engine of [chromium, webkit]) {
  const phone = engine === webkit
  const browser = await engine.launch(phone ? {} : { channel: 'chrome' })
  try {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1024 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      hasTouch: phone,
      isMobile: phone,
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(url === local ? 5000 : 20000)
    await page.clock.setFixedTime(new Date('2026-05-13T08:00:00+08:00'))
    const errors = [],
      network = [],
      downloads = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (req) => {
      if (req.url() !== url && !req.url().startsWith('data:')) network.push(req.url())
    })
    page.on('download', (download) => downloads.push(download.suggestedFilename()))
    page.on('dialog', (d) => d.accept())
    await page.goto(url)
    await exercise(page, phone)
    if (/^https?:/.test(url)) {
      assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
      const storage = await page.context().storageState({ indexedDB: true })
      assert.ok(storage.origins.every((o) => !o.indexedDB?.length))
    }
    assert.deepEqual(downloads, [])
    assert.deepEqual(network, [])
    assert.deepEqual(errors, [])
    console.log(
      'PASS',
      engine.name(),
      page.viewportSize().width,
      'edit, read-only team, setup, quick add, weekly link, goal progress, cap, reset, no files or external requests',
    )
  } finally {
    await browser.close()
  }
}
