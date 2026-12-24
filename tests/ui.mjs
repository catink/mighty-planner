import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1136, height: 720 } })
p.setDefaultTimeout(3500)
const errors = []
p.on('pageerror', (e) => {
  console.error(e)
  errors.push(e)
})
p.on('dialog', (d) => d.accept())
const $ = (s) => p.locator(s)
const click = async (s) => $(s).first().click()
const btn = (name) => p.getByRole('button', { name, exact: true }).first()
const panel = (name) => $('.edit').getByRole('button', { name, exact: true }).click()
const visibleFields = async (expected = []) => {
  const fields = $('.edit :is([aria-label="开始时间"],[aria-label="提醒"],[aria-label="标签"]):visible')
  const names = await fields.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  assert.deepEqual(names, expected)
}
const nav = (label) => p.locator('.nav').filter({ hasText: label }).first().click()
const label = (s) => p.getByLabel(s, { exact: true })
const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('shixu-plans-v1')))
const quick = async (t) => {
  await label('快速添加').fill(t)
  await label('快速添加').press('Enter')
  await p.waitForTimeout(80)
}
const check = async (name) => {
  await btn('完成 ' + name).click()
  await p.waitForTimeout(80)
}
const firstTask = async (title) => (await data()).tasks.find((t) => t.title === title)
const assertVisible = async (selector) => await $(selector).first().waitFor({ state: 'visible' })
try {
  await p.goto(pathToFileURL(resolve('dist/index.html')).href)
  await assertVisible('.block')
  await click('.morning .slotName')
  await quick('先做准备')
  assert.equal((await firstTask('先做准备')).slot, 'morning')
  assert.equal(await $('.day .block').count(), 1)
  await click('.allParts')
  await click('[title=批量添加]')
  await $('.bulk textarea').fill(
    '明年 学会游泳\n本季度 读书\n上午9点 运动 30分钟\n上午9点10分 跑步 45分钟',
  )
  await btn('添加 4 项').click()
  await assertVisible('.collision')
  assert.equal((await firstTask('学会游泳')).span, 'year')
  assert.equal((await firstTask('读书')).span, 'quarter')
  await click('[title=撤销上一步]')
  await click('[title=撤销上一步]')
  console.log('PASS part focus, batch preview, calendar conflict, undo')

  await click('.block.afternoon .partAdd')
  const title = label('计划名称')
  const longName =
    '整理本月的学习记录和读书笔记，补齐遗漏的章节，再把每一章需要进一步讨论的问题分类汇总，准备在下次读书会上分享'
  await visibleFields()
  await title.fill(longName)
  await label('备注').fill('带上纸质笔记')
  await panel('时间安排')
  await visibleFields(['开始时间'])
  await label('开始时间').fill('15:30')
  await label('截止日期').fill('2030-10-01')
  await panel('提醒设置')
  await visibleFields(['提醒'])
  await label('提醒').fill('2030-09-01T10:30')
  await panel('更多选项')
  await visibleFields(['标签'])
  await label('清单').selectOption('life')
  await label('优先级').selectOption('3')
  await label('标签').fill('纸笔 书')
  await panel('更多选项')
  await visibleFields()
  await btn('创建计划').click()
  await assertVisible('.afternoon .task')
  const task = await firstTask(longName)
  assert.equal(task.time, '15:30')
  assert.equal(task.slot, 'afternoon')
  assert.equal(task.deadline, '2030-10-01')
  assert.equal(task.remind, '2030-09-01T10:30')
  assert.equal(task.notes, '带上纸质笔记')
  assert.equal(task.list, 'life')
  assert.equal(task.priority, 3)
  assert.deepEqual(task.tags, ['纸笔', '书'])

  await click('.afternoon .taskTitle')
  await visibleFields()
  assert.equal(await title.inputValue(), longName)
  assert(
    await title.evaluate(
      (el) =>
        el.clientHeight >= 2 * parseFloat(getComputedStyle(el).fontSize) &&
        el.scrollHeight <= el.clientHeight + 1 &&
        el.scrollWidth <= el.clientWidth + 1,
    ),
    'The saved title must wrap and be fully readable when the editor opens',
  )
  await title.fill('专项录入')
  for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
    await title.dispatchEvent('keydown', { key: 'Enter', ...ime })
    assert(await title.isVisible(), 'Confirming an IME candidate must not submit')
  }
  await title.press('Enter')
  await title.waitFor({ state: 'hidden' })
  const renamed = { ...task, title: '专项录入' }
  assert.deepEqual(await firstTask(renamed.title), renamed)
  await click('.afternoon .taskTitle')
  await title.fill('放弃这次修改')
  await panel('提醒设置')
  await label('清除提醒').click()
  await btn('取消').click()
  assert.deepEqual(await firstTask(renamed.title), renamed)
  console.log('PASS long title, collapsed options, draft preservation, IME, rename and cancel')

  await $('.afternoon .task').dragTo($('.block.evening'))
  await assertVisible('.evening .task')
  assert.equal((await firstTask('专项录入')).time, '')
  assert.equal((await firstTask('专项录入')).deadline, '2030-10-01')
  await click('.scope [title=周计划]')
  await $('.weekGrid .task').dragTo($('.weekGrid .morning').nth(2))
  await p.waitForTimeout(100)
  assert.equal((await firstTask('专项录入')).slot, 'morning')
  await click('.scope [title=月计划]')
  await $('.monthGrid .task').dragTo($('.monthGrid section').nth(12))
  await p.waitForTimeout(100)
  assert.equal((await firstTask('专项录入')).slot, 'morning')
  console.log(
    'PASS add, time, priorities, tags, reminder, drag among parts, week, month and deadline preservation',
  )
  await click('.todayBtn')
  await quick('明天下午3点 团队会议 45分钟 #项目 !高')
  let meeting = await firstTask('团队会议')
  assert.equal(meeting.time, '15:00')
  assert.equal(meeting.duration, 45)
  assert.equal(meeting.priority, 3)
  await quick('今年 年度目标')
  await nav('目标树')
  for (const [root, name, span] of [
    ['年度目标', '季度目标', 'quarter'],
    ['季度目标', '月度目标', 'month'],
    ['月度目标', '周目标', 'week'],
    ['周目标', '日目标', 'day'],
  ]) {
    await $('.task').filter({ hasText: root }).locator('[title=拆分子计划]').click()
    if (span === 'day') {
      await $('.childTypes button').last().click()
      await $('.childDays button').first().click()
    }
    await $('.titleInput').fill(name)
    await btn('创建计划').click()
    await p.waitForTimeout(80)
    assert.equal((await firstTask(name)).span, span)
    assert.equal((await firstTask(name)).parent, (await firstTask(root)).id)
  }
  await check('日目标')
  assert((await firstTask('年度目标')).done > 0)
  await p.reload()
  await nav('已完成')
  assert.equal(await $('.listView .task').count(), 5)
  await btn('重新打开 日目标').click()
  await p.waitForTimeout(120)
  assert.equal((await firstTask('年度目标')).done, 0)
  console.log('PASS quick input, five-level drilldown, progress, reload, reopen')
  await nav('时间规划')
  await click('.block.morning .partAdd')
  await $('.titleInput').fill('习题')
  await panel('时间安排')
  await label('重复').selectOption('daily')
  await btn('创建计划').click()
  await check('习题')
  assert.equal((await data()).tasks.filter((t) => t.title === '习题').length, 2)
  await btn('重新打开 习题').click()
  await check('习题')
  assert.equal((await data()).tasks.filter((t) => t.title === '习题').length, 2)
  await click('.scope [title=自定义计划]')
  await quick('跨周调研')
  assert.equal((await firstTask('跨周调研')).span, 'range')
  await nav('收集箱')
  await quick('待整理')
  assert.equal((await firstTask('待整理')).span, 'inbox')
  await click('[title=安排到今天]')
  await p.waitForTimeout(80)
  assert.equal((await firstTask('待整理')).span, 'day')
  await click('.searchBtn')
  await $('.quick input').fill('项目')
  assert.equal(await $('.listView .task').count(), 1)
  await click('.listView .taskTitle')
  await panel('更多选项')
  await $('.edit').getByRole('button', { name: '移到回收站', exact: true }).click()
  await nav('回收站')
  assert((await firstTask('团队会议')).deleted)
  await click('[title=恢复]')
  await p.waitForTimeout(80)
  assert.equal((await firstTask('团队会议')).deleted, 0)
  console.log('PASS recurrence, range, inbox, search by tag, recycle, restore')
  await nav('习惯打卡')
  await click('.blank')
  await $('.field').fill('散步')
  await btn('保存').click()
  await $('.habitDay').last().click()
  assert.equal((await data()).habits[0].days.length, 1)
  await nav('统计复盘')
  assert.equal(await $('.review textarea').count(),0)
  await $('.review .segments').getByText('年',{exact:true}).click()
  await $('.yearFeature').waitFor()
  assert.equal(await $('.yearFeature canvas').count(),0)
  await nav('专注计时')
  await btn('5 分钟').click()
  await btn('开始专注').click()
  await btn('暂停').click()
  await btn('重置').click()
  await click('[title=新建清单]')
  await $('.field').fill('运动')
  await btn('保存').click()
  assert.equal((await data()).lists.length, 4)
  await nav('设置与备份')
  const dl = p.waitForEvent('download')
  await p.getByText('导出完整备份').click()
  const backup = await (await dl).path()
  const snap = await data()
  await p.getByText('体验示例计划').click()
  await quick('只存在示例')
  await click('.demo button')
  assert.deepEqual(await data(), snap)
  await quick('待撤销')
  assert((await firstTask('待撤销')).created > 0)
  await nav('设置与备份')
  await $('input[type=file]').setInputFiles(backup)
  await p.waitForTimeout(200)
  assert.deepEqual(await data(), snap)
  await nav('设置与备份')
  const cal = p.waitForEvent('download')
  await p.getByText('导出未完成日程').click()
  assert((await cal).suggestedFilename().endsWith('ics'))
  await p.keyboard.press('Escape')
  console.log(
    'PASS habits, planning reviews, focus controls, lists, demo isolation, backup, import, calendar export',
  )
  for (const name of [
    '看板',
    '全部计划',
    '最近 7 天',
    '重要计划',
    '目标树',
    '习惯打卡',
    '统计复盘',
    '专注计时',
    '时间规划',
  ]) {
    await nav(name)
    await p.waitForTimeout(85)
    const overflow = await p.evaluate(
      () => document.querySelector('main').scrollWidth - document.querySelector('main').clientWidth,
    )
    assert(overflow <= 1, name + ' has horizontal overflow ' + overflow)
  }
  assert.equal(errors.length, 0)
  assert.equal(await $('.danger[role=alert]').count(), 0)
  console.log('PASS full page sweep, no browser exceptions')
} catch (e) {
  await p.screenshot({ path: 'output/playwright/error.png' })
  console.error(e)
  process.exitCode = 1
} finally {
  await browser.close()
}
