import { execFileSync } from 'node:child_process'
// Only called against the temporary, loopback HTTPS server in test.mjs.
import { chromium, webkit, devices } from 'playwright'
import assert from 'node:assert/strict'
export async function teamBrowser(address, grant, fingerprint) {
  assert.equal(new URL(address).hostname, '127.0.0.1')
  const desktop = await chromium.launch({
    channel: 'chrome',
    args: ['--ignore-certificate-errors-spki-list=' + fingerprint],
  })
  const safari = await webkit.launch()
  const errors = []
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const click = async (p, name) => button(p, name).click()
  const ready = async (p) => p.locator('.sync-ready').waitFor()
  const shot = (p, name) => p.screenshot({ path: 'output/playwright/team-' + name + '.png' })
  const pair = async (p, code) => {
    await p.goto(address)
    await p.getByLabel('一次性配对码').fill(code)
    await click(p, '连接这台设备')
    await ready(p)
  }
  const add = async (p, title) => {
    const input = p.getByLabel('快速添加团队事项')
    await input.fill(title)
    await input.press('Enter')
    await button(p, title).waitFor()
  }
  try {
    const mac = await desktop.newPage({ viewport: { width: 1180, height: 790 } })
    const mobile = await safari.newPage({ ...devices['iPhone 15'], ignoreHTTPSErrors: true })
    const android = await desktop.newPage({ ...devices['Pixel 7'] })
    const other = await desktop.newPage({ viewport: { width: 1300, height: 850 } })
    for (const page of [mac, mobile, android, other]) {
      page.setDefaultTimeout(13000)
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('dialog', (d) => d.accept())
    }
    await pair(mac, await grant())
    await click(mac, '团队')
    await click(mac, '创建团队')
    await mac.getByLabel('团队名称').fill('云雀工作室')
    await mac.getByLabel('团队昵称').fill('小林')
    await click(mac, '确认创建')
    await add(mac, '筹备春季读书会')
    await click(mac, '邀请成员')
    await mac.getByLabel('可加入人数').selectOption('10')
    await click(mac, '生成邀请链接和二维码')
    await mac.locator('.tm-share svg[role="img"], .tm-share>svg').first().waitFor()
    const link = await mac.locator('.tm-url').innerText()
    assert(link.startsWith(address + '/#join='))
    if (process.platform === 'darwin') {
      const png = await mac.locator('.tm-share>svg').screenshot()
      const scanned = execFileSync('swift', ['personal/invite-qr.swift'], {
        input: png,
        encoding: 'utf8',
      }).trim()
      assert(scanned === link, 'Rendered QR must encode the exact invitation')
      console.log('PASS Apple Core Image decoded displayed team QR and matched invitation URL')
    }
    await click(mac, '关闭窗口')
    await mobile.goto(link)
    await mobile.getByLabel('团队昵称').fill('周周')
    assert.equal(mobile.url(), address + '/')
    await click(mobile, '确认加入团队')
    await button(mobile, '完成 筹备春季读书会').waitFor()
    await click(mobile, '完成 筹备春季读书会')
    await button(mac, '重新打开 筹备春季读书会').waitFor()
    await add(mobile, '整理嘉宾书单')
    await button(mac, '整理嘉宾书单').waitFor()
    await click(mac, '整理嘉宾书单')
    await mac.getByLabel('负责人', { exact: true }).selectOption({ label: '周周' })
    await mac.getByLabel('计划周期').selectOption('week')
    await mac.getByLabel('事项名称').fill('整理本期共读清单')
    await click(mac, '保存修改')
    await button(mobile, '整理本期共读清单').waitFor()
    await shot(mac, 'desktop')
    await shot(mobile, 'iphone')
    console.log(
      'PASS desktop create, QR/fragment invitation, real WebKit edit & check, automatic updates both ways',
    )
    await android.goto(address)
    await click(android, '加入团队')
    await android.getByLabel('团队邀请码').fill(link)
    await android.getByLabel('团队昵称').fill('小陈')
    await click(android, '确认加入团队')
    await button(android, '整理本期共读清单').waitFor()
    await click(mac, '成员 3')
    await mac.getByLabel('小陈的角色').selectOption('viewer')
    await android.getByText('仅查看', { exact: true }).waitFor()
    assert.equal(await android.getByLabel('快速添加团队事项').count(), 0)
    await shot(android, 'readonly')
    await mac.getByLabel('小陈的角色').selectOption('admin')
    await button(android, '邀请成员').waitFor()
    await click(mac, '关闭窗口')
    console.log(
      'PASS Android-size Chromium invitation by paste, read-only downgrade and administrator promotion',
    )
    await click(mobile, '我的其他设备')
    await click(mobile, '生成配对码')
    const linkCode = await mobile.locator('.tm-mycode b').innerText()
    await click(mobile, '关闭窗口')
    await click(mobile, '个人计划')
    await ready(mobile)
    const quick = mobile.getByLabel('快速添加', { exact: true })
    await quick.fill('私人读书笔记')
    await quick.press('Enter')
    await mobile.locator('.day .task').waitFor()
    await ready(mobile)
    await pair(other, linkCode)
    await other.locator('.task').filter({ hasText: '私人读书笔记' }).waitFor()
    await click(other, '团队')
    await button(other, '整理本期共读清单').waitFor()
    await click(mac, '个人计划')
    await ready(mac)
    assert.equal(await mac.getByText('私人读书笔记').count(), 0)
    await click(android, '个人计划')
    await ready(android)
    assert.equal(await android.getByText('私人读书笔记').count(), 0)
    // The same browser returning as the original paired owner must not see the previous guest's data.
    await mobile.context().clearCookies()
    await pair(mobile, await grant())
    assert.equal(await mobile.getByText('私人读书笔记').count(), 0)
    await click(mobile, '团队')
    await button(mobile, '邀请成员').waitFor()
    for (const w of [320, 375, 402, 820, 1024]) {
      await mobile.setViewportSize({ width: w, height: 770 })
      assert(
        await mobile.locator('.teamWorkspace').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        'horizontal team overflow ' + w,
      )
    }
    await click(mobile, '成员 3')
    await mobile
      .locator('.tm-row')
      .filter({ hasText: '周周' })
      .getByRole('button', { name: '移除' })
      .click()
    await other.getByText('创建团队', { exact: true }).waitFor()
    assert.equal(await button(other, '整理本期共读清单').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      'PASS guest second device, identity separation in IndexedDB, role-based removal, 5 responsive widths',
    )
  } finally {
    await desktop.close()
    await safari.close()
  }
}
