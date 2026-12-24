import assert from 'node:assert/strict'
import test from 'node:test'
import type { Task, Data } from '../src/types'
import {
  addDays,
  addMonths,
  bounds,
  samePlanPeriod,
  descendants,
  inPeriod,
  iso,
  newTask,
  parseQuick,
  periodLabel,
  progress,
  reconcile,
  slotFor,
  today,
  toggleDone,
  validData,
} from '../src/model'

const monday = '2026-12-21'
const task = (id: string, values: Partial<Task> = {}) =>
  newTask({ id, title: id, date: monday, ...values })

test('北京时间与纯日历运算，跨夏令时及闰年', () => {
  assert.equal(iso(new Date('2026-12-21T15:59:00Z')), monday)
  assert.equal(iso(new Date('2026-12-20T16:01:00Z')), monday)
  assert.equal(today(), iso(new Date()))
  assert.equal(addDays('2026-03-08', 1), '2026-03-09')
  assert.equal(addDays('2026-11-01', 1), '2026-11-02')
  assert.equal(addDays('2028-03-01', -1), '2028-02-29')
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29')
  assert.equal(addMonths('2028-02-29', -12), '2027-02-28')
  assert.equal(addMonths('2026-03-31', -1), '2026-02-28')
  assert.equal(addMonths('2026-12-31', 3), '2027-03-31')
})

test('周一至周日、跨年、季度、区间及中文标签', () => {
  assert.deepEqual(bounds('week', monday), [monday, '2026-12-27'])
  assert.deepEqual(bounds('week', '2027-01-03'), ['2026-12-28', '2027-01-03'])
  assert.deepEqual(bounds('month', '2028-02-27'), ['2028-02-01', '2028-02-29'])
  assert.deepEqual(bounds('quarter', '2026-04-01'), ['2026-04-01', '2026-06-30'])
  assert.deepEqual(bounds('quarter', '2026-12-31'), ['2026-10-01', '2026-12-31'])
  assert.deepEqual(bounds('year', monday), ['2026-01-01', '2026-12-31'])
  assert.deepEqual(bounds('range', monday, '2027-04-12'), [monday, '2027-04-12'])
  assert.deepEqual(bounds('inbox', monday), ['', ''])
  assert.equal(periodLabel('week', '2027-01-01'), '2026年12月28日 – 2027年1月3日')
  assert.equal(periodLabel('range', monday, '2026-12-24'), '2026年12月21日 – 24日')
})

test('收件箱独立，较小跨度汇入上级，区间按包含端点的相交判定', () => {
  const inbox = newTask({ title: '购物', span: 'inbox' })
  assert.equal(inbox.date, '')
  assert.equal(inPeriod(inbox, 'day', monday), false)
  assert.equal(inPeriod(inbox, 'inbox', ''), true)
  const w = task('w', { span: 'week', date: '2027-01-01' })
  assert.equal(inPeriod(w, 'inbox', ''), false)
  assert.equal(inPeriod(w, 'day', '2027-01-01'), false)
  assert.equal(inPeriod(w, 'week', '2026-12-28'), true)
  assert.equal(inPeriod(w, 'month', '2026-12-01'), true)
  assert.equal(inPeriod(w, 'quarter', '2027-01-01'), true)
  assert.equal(inPeriod(w, 'year', '2026-01-01'), true)
  assert.equal(inPeriod(w, 'range', monday, '2026-12-27'), false)
  assert.equal(inPeriod(w, 'range', monday, '2026-12-28'), true)
  const custom = task('自选', { span: 'range', end: '2026-12-25' })
  assert.equal(inPeriod(custom, 'day', '2026-12-25'), true)
  assert.equal(inPeriod(custom, 'day', '2026-12-26'), false)
  assert.equal(inPeriod({ ...custom, done: 1000 }, 'year', monday), true)
  assert.equal(inPeriod({ ...custom, deleted: 10 }, 'year', monday), false)
  const spans = ['day', 'week', 'month', 'quarter', 'year'] as const
  for (const [i, span] of spans.entries()) {
    for (const [j, query] of spans.entries()) {
      assert.equal(inPeriod(task(span, { span }), query, monday), i <= j)
    }
  }
})

test('上午、下午和晚上的边界，未定时间保持未分段', () => {
  assert.deepEqual(['', '00:00', '11:59', '12:00', '17:59', '18:00', '23:59'].map(slotFor), [
    'any',
    'morning',
    'morning',
    'afternoon',
    'afternoon',
    'evening',
    'evening',
  ])
  assert.equal(newTask().slot, 'any')
  assert.equal(newTask({ time: '13:23' }).slot, 'afternoon')
})

test('孙项汇总只统计叶子，递归完成及重开不改动输入和已删除项', () => {
  const tree = [
    task('year', { span: 'year' }),
    task('week', { parent: 'year', span: 'week' }),
    task('day', { parent: 'week', done: 3 }),
    task('day2', { parent: 'week' }),
    task('side', { parent: 'year' }),
    task('gone', { parent: 'week', deleted: 4 }),
  ]
  const original = structuredClone(tree)
  assert.deepEqual(
    descendants(tree, 'year').map((t) => t.id),
    ['week', 'side', 'day', 'day2'],
  )
  assert.deepEqual(progress(tree, 'year'), { done: 1, total: 3 })
  assert.deepEqual(progress(tree, 'day'), { done: 1, total: 1 })
  assert.deepEqual(progress(tree, 'gone'), { done: 0, total: 0 })
  const one = toggleDone(tree, 'day2', 5)
  assert.deepEqual(
    one.map((t) => t.done),
    [0, 5, 3, 5, 0, 0],
  )
  const all = toggleDone(one, 'year', 7)
  assert.deepEqual(
    all.map((t) => t.done),
    [7, 5, 3, 5, 7, 0],
  )
  const reopened = toggleDone(all, 'day', 8)
  assert.deepEqual(
    reopened.map((t) => t.done),
    [0, 0, 0, 5, 7, 0],
  )
  const none = toggleDone(all, 'year', 9)
  assert.ok(none.every((t) => !t.done))
  assert.deepEqual(tree, original)
  assert.equal(reconcile([...all, task('fresh', { parent: 'week' })])[0].done, 0)
  assert.equal(reconcile(tree.map((t) => (t.id === 'day2' ? { ...t, deleted: 10 } : t)))[1].done, 3)
  assert.equal(reconcile([task('standalone', { done: 8 })])[0].done, 8)
})

test('重复任务按原始日锚定，保留提醒和截止的相对天数，取消再完成不增生', () => {
  const t = task('a', {
    repeat: 'monthly',
    date: '2028-01-30',
    remind: '2028-01-29T10:15',
    deadline: '2028-02-02',
    slot: 'evening',
    time: '19:00',
  })
  const once = toggleDone([t], t.id, 10)
  const next = once[1]
  assert.equal(next.date, '2028-02-29')
  assert.equal(next.remind, '2028-02-28T10:15')
  assert.equal(next.deadline, '2028-03-03')
  assert.equal(next.done, 0)
  assert.equal(next.time, t.time)
  assert.equal(once[0].nextId, next.id)
  assert.equal(toggleDone(once, next.id, 20)[2].date, '2028-03-30')
  const reopened = toggleDone(once, t.id, 30)
  const checked = toggleDone(reopened, t.id, 40)
  assert.equal(checked.length, 2)
  assert.equal(checked[0].nextId, next.id)
  assert.equal(t.nextId, '')
})

test('重复任务支持工作日、双周、月末、季末及闰年', () => {
  for (const [repeat, date, expected] of [
    ['daily', '2026-12-31', '2027-01-01'],
    ['weekdays', '2026-12-25', '2026-12-28'],
    ['weekdays', '2026-12-26', '2026-12-28'],
    ['weekdays', '2026-12-27', '2026-12-28'],
    ['weekdays', '2026-12-28', '2026-12-29'],
    ['weekly', '2026-12-27', '2027-01-03'],
    ['biweekly', '2026-12-27', '2027-01-10'],
    ['monthly', '2027-02-28', '2027-03-31'],
    ['quarterly', '2027-06-30', '2027-09-30'],
    ['yearly', '2028-02-29', '2029-02-28'],
  ] as const) {
    assert.equal(toggleDone([task('r', { repeat, date })], 'r')[1].date, expected)
  }
  const tree = [task('root', { repeat: 'daily' }), task('leaf', { parent: 'root' })]
  assert.equal(toggleDone(tree, 'root', 20).length, 2)
})

test('快速录入自然时间、指定周、跨年、标签、优先级及用时', () => {
  const quick = (s: string) => parseQuick(s, monday)
  assert.deepEqual(quick('明天下午3点 开会 30分钟 #工作 #设计 #工作 !'), {
    title: '开会',
    date: '2026-12-22',
    span: 'day',
    time: '15:00',
    slot: 'afternoon',
    duration: 30,
    tags: ['工作', '设计'],
    priority: 3,
  })
  assert.deepEqual(quick('周五晚上八点半健身 1.5h !2'), {
    title: '健身',
    date: '2026-12-25',
    span: 'day',
    time: '20:30',
    slot: 'evening',
    duration: 90,
    priority: 2,
  })
  assert.deepEqual(quick('今天12:30 午餐'), {
    title: '午餐',
    date: monday,
    span: 'day',
    time: '12:30',
    slot: 'afternoon',
  })
  assert.deepEqual(quick('晚上读书'), { title: '读书', slot: 'evening' })
  assert.deepEqual(quick('下周复盘'), { title: '复盘', date: '2026-12-28', span: 'week' })
  assert.deepEqual(quick('下个月搬家'), { title: '搬家', date: '2027-01-01', span: 'month' })
  assert.deepEqual(quick('下季度旅行'), { title: '旅行', date: '2027-01-01', span: 'quarter' })
  assert.deepEqual(quick('明年出发'), { title: '出发', date: '2027-01-01', span: 'year' })
  assert.equal(parseQuick('周一 开会', '2026-12-27').date, '2026-12-28')
  assert.equal(parseQuick('本周一 开会', '2026-12-27').date, monday)
  assert.equal(quick('下周二 开会').date, '2026-12-29')
  for (const title of [
    '确认明天的安排',
    '明天的早餐',
    '下午茶',
    '周报',
    '三点建议',
    '别忘了！',
    '30分钟后再试',
    '2027-02-29 错误日期',
  ]) {
    assert.deepEqual(quick(title), { title })
  }
})

const fixture = (): Data => ({
  version: 1,
  reviews: { year: '年度复盘' },
  lists: [{ id: 'l', name: '工作', color: '#575ABC' }],
  focus: [{ task: 'action', title: '专注', minutes: 25, at: 77 }],
  habits: [{ id: 'h', title: '喝水', color: '#f41', days: [monday] }],
  tasks: [task('goal'), task('action', { list: 'l', parent: 'goal', repeat: 'daily' })],
})
test('备份往返，错误日期、字段、重复 ID、循环、悬空引用会拒绝', () => {
  const good = fixture()
  good.tasks = toggleDone(good.tasks, 'action')
  assert.equal(validData(JSON.parse(JSON.stringify(good))), true)
  for (const bad of [
    null,
    false,
    0,
    [],
    {},
    undefined,
    { ...good, version: 2 },
    { ...good, reviews: [] },
    { ...good, tasks: [null] },
    { ...good, lists: [null] },
    { ...good, focus: [null] },
    { ...good, habits: [null] },
    { ...good, lists: [] },
    { ...good, tasks: good.tasks.slice(0, 2) },
    { ...good, tasks: [...good.tasks, good.tasks[0]] },
    { ...good, tasks: [task('a', { parent: 'b' }), task('b', { parent: 'a' })], focus: [] },
    { ...good, tasks: [task('a', { nextId: 'b' }), task('b', { nextId: 'a' })], focus: [] },
  ])
    assert.equal(validData(bad), false)
  for (const patch of [
    { tags: [123] },
    { created: '2026' },
    { deleted: true },
    { deadline: '2027-02-29' },
    { end: null },
    { remind: '2026-12-21T25:00' },
    { time: '3:5' },
    { parent: 'absent' },
    { span: 'range', end: '2026-12-20' },
    { priority: 4 },
    { span: 'monthy' },
    { repeat: 0 },
    { nextId: false },
    { order: Infinity },
    { duration: -1 },
    { title: '  ' },
  ]) {
    const bad = fixture()
    Object.assign(bad.tasks[0], patch)
    assert.equal(validData(bad), false, JSON.stringify(patch))
  }
})

test('较深的导入仍可安全验证、勾选并汇总', () => {
  const data = fixture()
  data.focus = []
  data.tasks = Array.from({ length: 10000 }, (_, i) =>
    task(String(i), { parent: i ? String(i - 1) : '' }),
  ).reverse()
  assert.equal(validData(data), true)
  const done = toggleDone(data.tasks, '0', 15)
  assert.equal(
    done.every((t) => t.done === 15),
    true,
  )
  assert.deepEqual(progress(done, '0'), { done: 1, total: 1 })
  data.tasks.at(-1)!.parent = '9999'
  assert.equal(validData(data), false)
})

test('跨周生成的任务上挂至仍覆盖新日期的最近祖先，跨年后独立', () => {
  const tree = [
    task('year', { span: 'year' }),
    task('month', { span: 'month', parent: 'year' }),
    task('week', { span: 'week', parent: 'month' }),
    task('daily', { date: '2026-12-27', parent: 'week', repeat: 'daily' }),
  ]
  let tasks = toggleDone(tree, 'daily', 10)
  assert.equal(tasks.at(-1)!.date, '2026-12-28')
  assert.equal(tasks.at(-1)!.parent, 'month')
  assert.deepEqual(
    tasks.map((t) => t.done),
    [0, 0, 10, 10, 0],
  )
  for (let i = 1; i <= 4; i++) tasks = toggleDone(tasks, tasks.at(-1)!.id, 10 + i)
  assert.equal(tasks.at(-1)!.date, '2027-01-01')
  assert.equal(tasks.at(-1)!.parent, '')
  assert.equal(tasks[0].done, 14)
  assert.deepEqual(progress(tasks, 'year'), { done: 5, total: 5 })
  assert.equal(tasks.at(-1)!.done, 0)
  const weekdays = [
    task('period', { span: 'range', date: monday, end: '2026-12-22' }),
    task('daily', { parent: 'period', repeat: 'daily' }),
  ]
  const within = toggleDone(weekdays, 'daily', 20)
  assert.equal(within[2].parent, 'period')
  assert.equal(within[0].done, 0)
  const after = toggleDone(within, within[2].id, 30)
  assert.equal(after[3].parent, '')
  assert.equal(after[0].done, 30)
})

test('今天、明早、今晚等口语及普通标题保持', () => {
  assert.deepEqual(parseQuick('今日整理文档'), { title: '整理文档', span: 'day', date: today() })
  assert.deepEqual(parseQuick('明早买菜', '2026-12-31'), {
    title: '买菜',
    span: 'day',
    date: '2027-01-01',
    slot: 'morning',
  })
  assert.deepEqual(parseQuick('明早7:15 晨跑', monday), {
    title: '晨跑',
    span: 'day',
    date: '2026-12-22',
    slot: 'morning',
    time: '07:15',
  })
  assert.deepEqual(parseQuick('今晚十点半读书', monday), {
    title: '读书',
    span: 'day',
    date: monday,
    slot: 'evening',
    time: '22:30',
  })
  assert.deepEqual(parseQuick('后天上午十点 开会', monday), {
    title: '开会',
    span: 'day',
    date: '2026-12-23',
    slot: 'morning',
    time: '10:00',
  })
  for (const title of ['C#开发', '校对 https://example.org/#part', '申请明年的经费']) {
    assert.deepEqual(parseQuick(title), { title })
  }
})

test('改期按计划实际覆盖日期判断，周内换锚点、改标题或调整时段不算换日期', () => {
  const t = newTask({ title: '改期', date: '2026-12-21', slot: 'morning', remind: '2026-12-20T19:00' })
  const sameDay = { ...t, title: '改名', slot: 'afternoon' as const }
  assert.ok(samePlanPeriod(t, sameDay))
  assert.ok(!samePlanPeriod(t, { ...t, date: '2026-12-22' }))
  assert.ok(!samePlanPeriod(t, { ...t, span: 'inbox', date: '' }))
  const week = { ...t, span: 'week' as const }
  assert.ok(samePlanPeriod(week, { ...week, date: '2026-12-27' }))
  assert.ok(!samePlanPeriod(week, { ...week, date: '2026-12-28' }))
  const range = { ...t, span: 'range' as const, end: '2026-12-23' }
  assert.ok(!samePlanPeriod(range, { ...range, end: '2026-12-24' }))
})
