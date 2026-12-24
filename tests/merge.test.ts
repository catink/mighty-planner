import assert from 'node:assert/strict'
import test from 'node:test'
import { mergePlans } from '../src/merge'
import { newTask, progress, toggleDone, validData } from '../src/model'
import type { Data, Task } from '../src/types'

function plan(id: string, patch: Partial<Task> = {}): Task {
  return newTask({ id, title: id, date: '2026-12-20', created: 1, order: 1, ...patch })
}
function data(tasks: Task[] = [plan('A'), plan('B')]): Data {
  return {
    version: 1,
    tasks,
    lists: [{ id: 'work', name: '工作', color: '#44f' }],
    habits: [{ id: 'walk', title: '散步', color: '#f73', days: ['2026-12-18', '2026-12-19'] }],
    focus: [],
    reviews: { 'week-2026-12-14': '有进展' },
  }
}

function copies(tasks?: Task[]) {
  const base = data(tasks)
  return [base, structuredClone(base), structuredClone(base)] as const
}

function verify(base: Data, local: Data, remote: Data, expectedConflict = false) {
  const inputs = [base, local, remote]
  assert.ok(inputs.every(validData), 'invalid input fixture')
  const original = structuredClone(inputs)
  const { data, conflicts } = mergePlans(base, local, remote)
  assert.deepEqual(inputs, original)
  assert.ok(validData(data), 'must return valid data')
  assert.equal(conflicts.length > 0, expectedConflict, JSON.stringify(conflicts))
  return data
}

test('以 ID 合并同时追加和同名任务，不依赖数组位置', () => {
  const [b, l, r] = copies()
  l.tasks.reverse()
  l.tasks.push(plan('C', { title: '读书' }))
  r.tasks.unshift(plan('D', { title: '读书' }))
  l.tasks[1].time = '10:00'
  l.tasks[1].slot = 'morning'
  r.tasks[1].date = '2027-01-01'
  const m = verify(b, l, r)
  assert.deepEqual(m.tasks.map((t) => t.id).sort(), ['A', 'B', 'C', 'D'])
  assert.deepEqual(
    m.tasks.find((t) => t.id === 'A'),
    plan('A', { date: '2027-01-01', slot: 'morning', time: '10:00' }),
  )
  m.tasks[0].title = '修改输出不影响源对象'
  assert.equal(r.tasks[0].title, '读书')
})

test('不同字段、星标、备注、标签和优先级合并，撤销标签不复活', () => {
  const [b, l, r] = copies([plan('A', { tags: ['旧', '保留'] })])
  Object.assign(l.tasks[0], { starred: true, notes: '内容', tags: ['保留', '新'] })
  Object.assign(r.tasks[0], {
    priority: 2,
    time: '14:00',
    slot: 'afternoon',
    tags: ['旧', '保留', '另一项'],
  })
  const t = verify(b, l, r).tasks[0]
  assert.deepEqual(
    t,
    plan('A', {
      tags: ['保留', '新', '另一项'],
      starred: true,
      notes: '内容',
      priority: 2,
      time: '14:00',
      slot: 'afternoon',
    }),
  )
})

test('同字段不采用最后写入覆盖，建议本机值并保留云端其他修改', () => {
  const [b, l, r] = copies()
  Object.assign(l.tasks[0], { title: '改名甲', time: '10:00', slot: 'morning' })
  Object.assign(r.tasks[0], { title: '改名乙', time: '16:00', slot: 'afternoon', priority: 3 })
  r.tasks[1].notes = '另一个条目'
  const m = verify(b, l, r, true)
  assert.deepEqual(m.tasks[0], { ...l.tasks[0], priority: 3 })
  assert.equal(m.tasks[1].notes, '另一个条目')
  assert.equal(mergePlans(b, l, r).conflicts.length, 2)
  assert.equal(verify(b, r, l, true).tasks[0].title, '改名乙')
  assert.deepEqual(verify(b, r, r), r)
})

test('收集箱与排期冲突不得留下错误日期或时间', () => {
  const [b, l, r] = copies()
  Object.assign(l.tasks[0], { date: '', span: 'inbox' })
  Object.assign(r.tasks[0], { slot: 'morning', time: '09:00' })
  assert.deepEqual(verify(b, l, r, true), l)
  assert.deepEqual(verify(b, r, l, true), r)
})

test('分别完成两项后逐级重算共同的上级计划', () => {
  const [b, l, r] = copies([
    plan('年'),
    plan('月', { parent: '年' }),
    plan('1', { parent: '月' }),
    plan('2', { parent: '月' }),
  ])
  l.tasks = toggleDone(l.tasks, '1', 111)
  r.tasks = toggleDone(r.tasks, '2', 222)
  const m = verify(b, l, r)
  assert.deepEqual(
    m.tasks.map((t) => t.done),
    [222, 222, 111, 222],
  )
  assert.deepEqual(progress(m.tasks, '年'), { done: 2, total: 2 })
  const extra = structuredClone(m)
  extra.tasks.push(plan('3', { parent: '月' }))
  const reopened = verify(m, m, extra)
  assert.equal(reopened.tasks[0].done, 0)
  assert.equal(reopened.tasks[1].done, 0)
})

test('跨周重复任务同时勾选后使用同一个云端后继 ID，并合并后继编辑与引用', () => {
  const [b, l, r] = copies([
    plan('月', { span: 'month' }),
    plan('周', { span: 'week', parent: '月' }),
    plan('读书', { parent: '周', repeat: 'daily', deadline: '2026-12-21', remind: '2026-12-20T09:00' }),
  ])
  l.tasks = toggleDone(l.tasks, '读书', 10)
  r.tasks = toggleDone(r.tasks, '读书', 12)
  const nextId = r.tasks[3].id
  assert.notEqual(nextId, l.tasks[3].id)
  l.tasks[3].notes = '第六章'
  r.tasks[3].starred = true
  l.focus.push({ task: l.tasks[3].id, title: '读书', minutes: 30, at: 14 })
  const m = verify(b, l, r)
  assert.equal(m.tasks.length, 4)
  assert.equal(m.tasks[2].nextId, nextId)
  assert.equal(m.tasks[2].done, 10)
  assert.deepEqual(m.tasks[3], {
    ...r.tasks[3],
    notes: '第六章',
    parent: '月',
    deadline: '2026-12-22',
    remind: '2026-12-21T09:00',
  })
  assert.equal(m.focus[0].task, nextId)
  assert.deepEqual(verify(b, l, m), m)
})

test('两端各自离线推进多次后继，保留最长的链，不累计重复任务', () => {
  const [b, l, r] = copies([plan('读书', { repeat: 'daily' })])
  for (let i = 0; i < 6; i++) {
    l.tasks = toggleDone(l.tasks, l.tasks[i].id, 10 + i)
    if (i < 4) r.tasks = toggleDone(r.tasks, r.tasks[i].id, 20 + i)
  }
  l.tasks[2].title = '第二期'
  r.tasks[3].title = '第三期'
  l.tasks.push(plan('笔记', { parent: l.tasks[3].id, done: 12 }))
  const m = verify(b, l, r)
  assert.equal(m.tasks.length, 8)
  for (let i = 0; i < 6; i++) assert.equal(m.tasks[i].nextId, m.tasks[i + 1].id)
  assert.equal(m.tasks[2].title, '第二期')
  assert.equal(m.tasks[3].title, '第三期')
  assert.equal(m.tasks.at(-1)!.parent, r.tasks[3].id)
  assert.equal(m.tasks[6].date, '2026-12-26')
  assert.equal(m.tasks[6].done, 0)
  assert.deepEqual(verify(b, l, m), m)
})

test('两端编辑同一后继标题提示冲突且不丢云端新任务', () => {
  const [b, l, r] = copies([plan('读书', { repeat: 'weekly' })])
  l.tasks = toggleDone(l.tasks, '读书', 10)
  r.tasks = toggleDone(r.tasks, '读书', 20)
  l.tasks[1].title = '在家阅读'
  r.tasks[1].title = '图书馆阅读'
  r.tasks.push(plan('书签'))
  const m = verify(b, l, r, true)
  assert.equal(m.tasks.length, 3)
  assert.equal(m.tasks[1].title, '在家阅读')
  assert.equal(m.tasks[1].id, r.tasks[1].id)
})

test('软删、还原、再次删除不互相覆盖，删除与改动相撞时明确报告', () => {
  const [b, l, r] = copies()
  l.tasks[0].deleted = 10
  r.tasks[1].deleted = 20
  const deleted = verify(b, l, r)
  assert.deepEqual(
    deleted.tasks.map((t) => t.deleted),
    [10, 20],
  )
  const restored = structuredClone(deleted)
  restored.tasks[0].deleted = 0
  assert.deepEqual(verify(deleted, deleted, restored), restored)
  r.tasks[0].notes = '新内容'
  assert.deepEqual(verify(b, l, r, true).tasks[0], { ...r.tasks[0], deleted: 10 })
  assert.deepEqual(verify(b, r, l, true).tasks[0], r.tasks[0])
})

test('删除上级与另一设备添加子项发生冲突时，新任务仍可见', () => {
  const [b, l, r] = copies()
  l.tasks[0].deleted = 10
  r.tasks.push(plan('C', { parent: 'A' }))
  const m = verify(b, l, r, true)
  assert.equal(m.tasks[0].deleted, 10)
  assert.equal(m.tasks[2].parent, '')
  assert.equal(m.tasks[2].deleted, 0)
})

test('合并清单的改名与改色，兼顾删除以及新增任务引用', () => {
  const [b, l, r] = copies([plan('A', { list: 'work' })])
  l.lists[0].name = '工作计划'
  r.lists[0].color = '#f00'
  assert.deepEqual(verify(b, l, r).lists, [{ id: 'work', color: '#f00', name: '工作计划' }])
  l.lists = []
  l.tasks[0].list = ''
  const m = verify(b, l, r, true)
  assert.equal(m.lists.length, 0)
  assert.equal(m.tasks[0].list, '')
  const added = structuredClone(b)
  added.tasks.push(plan('B', { list: 'work' }))
  assert.equal(verify(b, l, added, true).tasks[1].list, '')
  const k = verify(b, added, l, true)
  assert.equal(k.lists[0].id, 'work')
  assert.equal(k.tasks[1].list, 'work')
  assert.deepEqual(verify(b, l, b), l)
})

test('习惯打卡日期合并新增、取消和标题修改，删除遇到打卡提示冲突', () => {
  const [b, l, r] = copies()
  l.habits[0].days = ['2026-12-19', '2026-12-20']
  r.habits[0].days = ['2026-12-18', '2026-12-19', '2026-12-21']
  r.habits[0].title = '步行'
  const m = verify(b, l, r)
  assert.deepEqual(m.habits[0], { ...r.habits[0], days: ['2026-12-19', '2026-12-20', '2026-12-21'] })
  l.habits = []
  assert.deepEqual(verify(b, l, r, true).habits, [])
  assert.deepEqual(verify(b, r, l, true).habits, r.habits)
})

test('专注记录按完整字段去重，同一结束时间不同任务及导入重复记录均保留', () => {
  const f = { task: 'A', title: '工作', minutes: 30, at: 7 }
  const b = data()
  b.focus = [f, { ...f }]
  const l = structuredClone(b),
    r = structuredClone(b)
  l.focus.push({ ...f, at: 11 }, { ...f, at: 12 })
  r.focus.push({ ...f, at: 11 }, { ...f, at: 12, task: 'B' }, { ...f, at: 13 })
  const m = verify(b, l, r)
  assert.deepEqual(
    m.focus.map((x) => x.at),
    [7, 7, 11, 12, 12, 13],
  )
  assert.equal(new Set(m.focus.filter((x) => x.at === 12).map((x) => x.task)).size, 2)
  assert.deepEqual(verify(b, l, m), m)
  l.focus.shift()
  assert.deepEqual(verify(b, l, b), l)
})

test('按周期合并复盘，支持空白、删除、同键冲突和合法的特殊键', () => {
  const [b, l, r] = copies()
  l.reviews = {}
  r.reviews['day-2026-12-18'] = '写完第二章'
  l.reviews['day-2026-12-17'] = ''
  Object.defineProperty(r.reviews, '__proto__', { value: '旧备份', enumerable: true })
  const m = verify(b, l, r)
  assert.equal(m.reviews['day-2026-12-17'], '')
  assert.equal(m.reviews['day-2026-12-18'], '写完第二章')
  assert.equal(m.reviews['__proto__'], '旧备份')
  assert(!Object.hasOwn(m.reviews, 'week-2026-12-14'))
  r.reviews['week-2026-12-14'] = '同时编辑'
  assert(!Object.hasOwn(verify(b, l, r, true).reviews, 'week-2026-12-14'))
  l.reviews['week-2026-12-14'] = '本机编辑'
  assert.equal(verify(b, l, r, true).reviews['week-2026-12-14'], '本机编辑')
})

test('两端独自合法、合并后成环或日期失效时回退本机快照', () => {
  for (const key of ['parent', 'nextId'] as const) {
    const [b, l, r] = copies()
    l.tasks[0][key] = 'B'
    r.tasks[1][key] = 'A'
    r.tasks[1].notes = '不可覆盖'
    assert.deepEqual(verify(b, l, r, true), l)
  }
  const [b, l, r] = copies([plan('自定义', { span: 'range', end: '2026-12-31' })])
  l.tasks[0].date = '2026-12-26'
  r.tasks[0].end = '2026-12-25'
  assert.deepEqual(verify(b, l, r, true), l)
})

test('硬删除不复活，备份恢复造成的悬空引用必须回退', () => {
  const [b, l, r] = copies()
  l.tasks.pop()
  assert.deepEqual(verify(b, l, r), l)
  r.focus = [{ task: 'B', title: '阅读', minutes: 25, at: 10 }]
  assert.deepEqual(verify(b, l, r, true), l)
  assert.deepEqual(verify(b, r, l, true), r)
})

test('链条很深时采用迭代计算，避免嵌套过深', () => {
  const [b, l, r] = copies(
    Array.from({ length: 3000 }, (_, i) => plan('t' + i, { parent: i ? 't' + (i - 1) : '' })),
  )
  l.tasks.at(-1)!.done = 7
  r.tasks[0].title = '合并后'
  const m = verify(b, l, r)
  assert.equal(m.tasks[0].done, 7)
  assert.equal(m.tasks[0].title, '合并后')
})

test('离线生成重复项后重新打开旧任务，保留本机状态并提示完成冲突', () => {
  const [b, l, r] = copies([plan('跑步', { repeat: 'daily' })])
  l.tasks = toggleDone(toggleDone(l.tasks, '跑步', 11), '跑步', 12)
  r.tasks = toggleDone(r.tasks, '跑步', 13)
  const m = verify(b, l, r, true)
  assert.equal(m.tasks.length, 2)
  assert.equal(m.tasks[0].done, 0)
  assert.equal(m.tasks[0].nextId, r.tasks[1].id)
  assert.equal(verify(b, r, l, true).tasks[0].done, 13)
})

test('本机新增子任务而云端整条分支删除时，备选结果保留本机完整层级', () => {
  const [b, l, r] = copies([plan('季'), plan('月', { parent: '季' }), plan('周', { parent: '月' })])
  l.tasks.push(plan('日', { parent: '周' }))
  r.tasks = r.tasks.map((t) => ({ ...t, deleted: 123 }))
  assert.deepEqual(verify(b, l, r, true), l)
  const other = verify(b, r, l, true)
  assert.equal(other.tasks[3].parent, '')
  assert.equal(other.tasks[2].deleted, 123)
})

test('同一个 ID 的新增记录内容不同时提示，两个独立新增即使重名也保留', () => {
  const [b, l, r] = copies([])
  l.tasks.push(plan('id', { title: '相同标题', notes: '本机' }))
  r.tasks.push(plan('id', { title: '相同标题', notes: '远端' }), plan('other', { title: '相同标题' }))
  const m = verify(b, l, r, true)
  assert.equal(m.tasks.length, 2)
  assert.equal(m.tasks[0].notes, '本机')
})

test('两端分别改期和设置提醒时，两个解决方案都保留各自的日期和提醒', () => {
  for (const remind of ['', '2026-12-20T08:00']) {
    const [base, a, b] = copies([plan('同步', { remind })])
    Object.assign(a.tasks[0], { date: '2026-12-21', remind: '', notes: '保留备注' })
    Object.assign(b.tasks[0], { remind: '2026-12-20T09:00', starred: true })
    assert.deepEqual(verify(base, a, b, true).tasks[0], { ...a.tasks[0], starred: true })
    assert.deepEqual(verify(base, b, a, true).tasks[0], { ...b.tasks[0], notes: '保留备注' })
  }
})

test('改期与清空旧提醒可以和另一端的改名一起同步', () => {
  const [base, a, b] = copies([plan('同步', { remind: '2026-12-19T09:00' })])
  Object.assign(a.tasks[0], { date: '2026-12-21', remind: '' })
  b.tasks[0].title = '新标题'
  const expected = { ...a.tasks[0], title: '新标题' }
  assert.deepEqual(verify(base, a, b).tasks[0], expected)
  assert.deepEqual(verify(base, b, a).tasks[0], expected)
})

test('两端改到不同日期，不能把另一端新选的提醒挂到本机日期上', () => {
  const [base, a, b] = copies([plan('同步')])
  a.tasks[0].date = '2026-12-21'
  Object.assign(b.tasks[0], { date: '2026-12-22', remind: '2026-12-21T20:00' })
  assert.deepEqual(verify(base, a, b, true), a)
  assert.deepEqual(verify(base, b, a, true), b)
  a.tasks[0].date = b.tasks[0].date
  assert.deepEqual(verify(base, a, b), b)
})
