// node demo/guide.test.mjs [path to the built HTML, file URL, or public Pages URL]
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'

const input = process.argv[2]
const url = !input
  ? new URL('../output/mighty-planner-demo.html', import.meta.url).href
  : /^(https?|file):/.test(input)
    ? new URL(input).href
    : pathToFileURL(input).href
const title = '核对引用页码'
const goal = '跑通单篇论文检索'

async function exercise(page, phone) {
  const act = (button) => (phone ? button.tap() : button.click())
  const dayTask = (text) => page.locator('.day .task').filter({ hasText: text })
  async function step(name) {
    const card = page.locator(`.trialGuide[data-step="${name}"]`)
    await card.waitFor()
    const fits = await card.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return (
        left >= -1 &&
        right <= innerWidth + 1 &&
        top >= -1 &&
        bottom <= innerHeight + 1 &&
        document.documentElement.scrollWidth <= innerWidth &&
        el.scrollWidth <= el.clientWidth + 1
      )
    })
    assert.ok(fits, `guide clipped or page overflowing at ${name}`)
  }

  // Skipping and reopening the tour must leave existing edits alone.
  await step('week')
  await dayTask(title).waitFor()
  await page.locator('.scope [title="周计划"][data-lesson=tap]').waitFor()
  await act(page.getByRole('button', { name: '跳过', exact: true }))
  await page.locator('.trialGuide').waitFor({ state: 'hidden' })
  await act(dayTask('整理模型调用笔记').locator('.taskTitle'))
  const renamed = '补充模型评测笔记'
  await page.getByLabel('计划名称', { exact: true }).fill(renamed)
  await act(page.getByRole('button', { name: '保存修改' }))
  await dayTask(renamed).waitFor()
  await act(page.getByRole('button', { name: '新手引导', exact: true }))
  await step('week')
  await dayTask(renamed).waitFor()

  await act(page.locator('.scope [title="周计划"]'))
  await step('link')
  const target = page.locator('.goalSummary').filter({ hasText: goal })
  const score = (count) => target.locator('.goalProgress').filter({ hasText: count }).waitFor()
  const task = page.locator('.weekGrid .current .morning .task').filter({ hasText: title })
  await score('0/3')
  const id = await task.getAttribute('data-plan-id')
  assert.ok(id)
  if (phone) {
    await act(target.locator('.goalConnect'))
    const option = page.locator('.pickerOption').filter({ hasText: title })
    assert.equal(await option.getAttribute('aria-pressed'), 'false')
    await page.getByText('选中「核对引用页码」，保留已勾选的任务。').waitFor()
    await act(option)
    await page.getByText('选好了，点下方「保存关联」。').waitFor()
    await act(page.locator('.linkFooter').getByRole('button', { name: '取消' }))
    await step('link')
    await score('0/3')
    await act(target.locator('.goalConnect'))
    await act(option)
    assert.equal(await option.getAttribute('aria-pressed'), 'true')
    await act(page.getByRole('button', { name: /保存关联/ }))
  } else {
    await page.locator('.guideTrace:visible').waitFor()
    assert.equal(await task.getAttribute('data-lesson'), 'source')
    assert.equal(await target.getAttribute('data-lesson'), 'target')
    await task.dragTo(target)
  }
  await step('check')
  await score('0/4')
  // Verify the underlying relationship, not just the guide's wording.
  await task.locator(`[aria-label="上级计划 · ${goal}"]`).waitFor({ state: 'attached' })
  const child = page.locator(`.goalChild[data-plan-id="${id}"]`)
  await act(((await child.isVisible()) ? child : task).locator('.check'))
  await score('1/4')
  await step('tree')
  await act(page.locator('.toast').getByRole('button', { name: '撤销' }))
  await step('check')
  await score('0/4')
  await act(child.locator('.check'))
  await step('tree')
  if (phone) {
    await act(page.locator('.mobileDock').getByRole('button', { name: '我的', exact: true }))
  }
  await act(page.locator('.side .nav').filter({ hasText: '目标树' }))
  await step('done')
  for (const [label, count] of [
    [goal, '1/4'],
    ['让回答标出原文页码', '1/5'],
    ['做出论文问答助手原型', '1/6'],
    ['发布我的第一个 LLM 项目', '1/7'],
  ]) {
    const row = page.locator('.tree .task').filter({ has: page.getByText(label, { exact: true }) })
    await row.locator('.subCount').filter({ hasText: count }).waitFor()
    await page.locator('.guideScores').getByText(count, { exact: true }).waitFor()
  }
}

for (const engine of [chromium, webkit]) {
  const phone = engine === webkit
  const browser = await engine.launch(phone ? {} : { channel: 'chrome' })
  try {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 760 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      hasTouch: phone,
      isMobile: phone,
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(url.startsWith('file:') ? 5000 : 20000)
    await page.clock.setFixedTime(new Date('2026-05-13T08:00:00+08:00'))
    const unexpected = []
    page.on('pageerror', (error) => unexpected.push(error.message))
    page.on('request', (request) => {
      if (request.url() !== url && !request.url().startsWith('data:')) unexpected.push(request.url())
    })
    page.on('dialog', (dialog) => {
      unexpected.push(dialog.message())
      return dialog.dismiss()
    })
    page.on('download', (item) => unexpected.push(item.suggestedFilename()))
    await page.goto(url)
    await exercise(page, phone)
    if (/^https?:/.test(url)) {
      assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
      const storage = await page.context().storageState({ indexedDB: true })
      assert.equal(storage.cookies.length, 0)
      assert.ok(storage.origins.every((o) => !o.indexedDB?.length))
    }
    assert.deepEqual(unexpected, [])
    console.log(
      'PASS',
      engine.name(),
      page.viewportSize().width,
      'guide steps, skip and resume, edits preserved, weekly attachment, progress up to year, isolation',
    )
  } finally {
    await browser.close()
  }
}
