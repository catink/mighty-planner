import assert from 'node:assert/strict'
import test from 'node:test'
import { reminderMillis } from '../src/beijing'
import { alertWindow, dueQueue } from '../src/due'
import { newTask } from '../src/model'

const now = reminderMillis('2026-12-21T00:01')
const due = newTask({ id: 'a', title: '甲', remind: '2026-12-21T00:01' })

test('北京时间跨日时在指定的毫秒到点，下一次检查直接到该时刻', () => {
  assert.equal(now, Date.UTC(2026, 11, 20, 16, 1))
  assert.equal(reminderMillis('2026-07-01T08:00'), Date.UTC(2026, 6, 1))
  const before = dueQueue([due], new Map(), now - 200)
  assert.deepEqual(before, { items: [], wake: now })
  const current = dueQueue([due], new Map(), now)
  assert.deepEqual(current.items, [{ task: due, at: now }])
})

test('补发最近24小时内的未处理提醒，无效日期、完成、删除、未到时间均不提示', () => {
  const recent = { ...due, id: 'recent', remind: '2026-12-20T00:02' }
  const items = [
    { ...due, id: 'deleted', deleted: now - 5 },
    { ...due, id: 'done', done: now - 20 },
    { ...due, id: 'expired', remind: '2026-12-20T00:01' },
    { ...due, id: 'none', remind: '' },
    { ...due, id: 'invalid', remind: '2026-02-30T00:01' },
    { ...due, id: 'later', remind: '2026-12-21T00:02' },
    recent,
  ]
  assert.equal(alertWindow, 86400000)
  assert.deepEqual(
    dueQueue(items, new Map(), now + 500).items.map((i) => i.task.id),
    ['recent'],
  )
  assert.deepEqual(
    dueQueue(items, new Map(), now + 60000).items.map((i) => i.task.id),
    ['later'],
  )
})

test('按到点顺序逐个处理，精确到同一条计划同一提醒时间，修改提醒可再提示', () => {
  const second = { ...due, id: 'b' },
    earlier = { ...due, id: 'c', remind: '2026-12-20T23:59' }
  const seen = new Map<string, number>()
  const tasks = [due, second, earlier]
  const initial = structuredClone(tasks)
  const queue = () => dueQueue(tasks, seen, now).items
  assert.deepEqual(
    queue().map((i) => i.task.id),
    ['c', 'a', 'b'],
  )
  for (const id of ['c', 'a', 'b']) {
    const [item] = queue()
    assert.equal(item.task.id, id)
    seen.set(id, item.at)
  }
  assert.equal(queue().length, 0)
  assert.deepEqual(tasks, initial)
  assert.equal(dueQueue([{ ...due, title: '修改标题' }], seen, now).items.length, 0)
  const changed = { ...due, remind: '2026-12-21T00:03' }
  assert.equal(dueQueue([changed], seen, now).items.length, 0)
  assert.equal(dueQueue([changed], seen, now + 120000).items.length, 1)
})
