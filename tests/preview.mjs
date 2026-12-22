import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1340, height: 820 } })
p.on('pageerror', (e) => console.error(e))
p.on('console', (e) => {
  if (e.type() === 'error') console.log(e.text())
})
await p.goto(pathToFileURL(resolve('dist/index.html')).href)
const shot = async (name) => {
  await p.waitForTimeout(220)
  await p.screenshot({ path: 'output/playwright/' + name + '.png' })
}
await shot('start')
await p.getByText('体验一组示例计划').click({ timeout: 2000 })
await shot('demo')
await p.locator('.primary').first().click()
await shot('editor')
await p.keyboard.press('Escape')
for (const title of ['周计划', '月计划', '季度计划', '年度计划']) {
  await p.locator('.scope button[title="' + title + '"]').click()
  await shot(title)
}
await p.getByText('目标树', { exact: true }).click()
await shot('tree')
await p.setViewportSize({ width: 1000, height: 680 })
await p.getByText('时间规划', { exact: true }).first().click()
await shot('small')
await browser.close()
