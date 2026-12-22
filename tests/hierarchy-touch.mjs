// Full-app phone gestures, backed by a fresh local fixture. No accounts/network.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { tsImport } from 'tsx/esm/api'
const { newTask, today } = await tsImport('../src/model.ts', import.meta.url)
const make = (id, span, slot = 'any') => newTask({ id, span, slot, title: id, date: today() })
const tasks = [
  make('读论文', 'day', 'morning'),
  make('问老师', 'day', 'morning'),
  make('选题', 'week'),
  make('备课', 'week'),
]
const data = { version: 1, tasks, lists: [], habits: [], focus: [], reviews: {} }
for (const engine of [webkit, chromium]) {
  const b = await engine.launch(engine === chromium ? { channel: 'chrome' } : {})
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
    })
    p.setDefaultTimeout(4500)
    await p.route(/^https?:/, (r) => r.abort())
    await p.addInitScript((d) => localStorage.setItem('shixu-plans-v1', JSON.stringify(d)), data)
    await p.goto(new URL('../dist/index.html', import.meta.url).href)
    await p.locator('.scope [title=周计划]').tap()
    const target = p.locator('.goalSummary[data-goal-id="选题"]')
    const source = p.locator('.weekGrid [data-plan-id="读论文"] .taskTitle')
    await source.scrollIntoViewIfNeeded()
    const midpoint = (el) =>
      el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
    const a = await midpoint(source),
      z = await midpoint(target)
    const cd = engine === chromium ? await p.context().newCDPSession(p) : null
    // WebKit Playwright exposes tap but no continuous native touch. Exercise the
    // handlers with synthetic events there, and use Chromium's device emulation for touch input.
    const fire = (type, point) =>
      cd
        ? cd.send('Input.dispatchTouchEvent', {
            type: 'touch' + type,
            touchPoints: type === 'End' ? [] : [{ ...point, id: 1 }],
          })
        : source.evaluate(
            (e, { type, point }) => {
              const event = new Event('touch' + type.toLowerCase(), { bubbles: true, cancelable: true })
              const touches = [{ clientX: point.x, clientY: point.y, identifier: 1 }]
              Object.assign(event, { touches: type === 'End' ? [] : touches, changedTouches: touches })
              e.dispatchEvent(event)
            },
            { type, point },
          )
    await fire('Start', a)
    await p.locator('.goalSummary[data-drag-goal=ready]').first().waitFor()
    await fire('Move', z)
    await p.locator('.goalSummary[data-drag-goal=over]').waitFor()
    await fire('End', z)
    const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')).tasks)
    await p.locator('.goalChild[data-plan-id="读论文"]').waitFor()
    const original = await read()
    assert.deepEqual(original[0], { ...tasks[0], parent: '选题' })
    assert.equal(await p.getByRole('dialog').count(), 0)
    const link = target.locator('.goalConnect')
    await link.tap()
    const options = p.locator('.pickerOption')
    await options.filter({ hasText: '问老师' }).tap()
    await p.getByRole('button', { name: /保存关联/ }).tap()
    assert.equal((await read())[1].parent, '选题')
    await p.locator('.goalSummary[data-goal-id="备课"] .goalConnect').tap()
    await options.filter({ hasText: '问老师' }).tap()
    await p.getByRole('button', { name: /保存关联/ }).tap()
    assert.equal((await read())[1].parent, '备课')
    await p.locator('.goalChild[data-plan-id="问老师"] [aria-label^="解除关联"]').tap()
    assert.deepEqual(await read(), original)
    await p.locator('.toast').getByText('撤销', { exact: true }).tap()
    assert.equal((await read())[1].parent, '备课')
    console.log('PASS', engine.name(), 'touch drag, selection, reparent, unlink and undo')
  } finally {
    await b.close()
  }
}
