import test from 'node:test'
import assert from 'node:assert/strict'
import { canAttach, changeLinks, overlaps, peerRows } from '../src/hierarchy'
import { newTask, progress, reconcile, toggleDone } from '../src/model'
import type { Task } from '../src/types'

const task = (id: string, span: Task['span'], extra: Partial<Task> = {}) =>
  newTask({ id, title: id, span, date: '2026-12-30', ...extra })
const index = (ts: Task[]) => new Map(ts.map((t) => [t.id, t]))

test('跨年周与两个月相交，改上级只转移已有分支，不复制任务', () => {
  const week = task('w', 'week', { parent: 'dec' })
  const before = [
    task('dec', 'month'),
    task('jan', 'month', { date: '2027-01-03' }),
    week,
    task('a', 'day', {
      parent: 'w',
      remind: '2026-12-30T09:00',
      deadline: '2026-12-31',
      tags: ['书'],
      time: '13:00',
      slot: 'afternoon',
    }),
    task('b', 'day', { parent: 'w', done: 42 }),
  ]
  assert(overlaps(before[0], week) && overlaps(before[1], week))
  const next = reconcile(changeLinks(before, 'jan', new Map([['w', true]])))
  assert.deepEqual(
    next,
    before.map((t) => (t.id === 'w' ? { ...t, parent: 'jan' } : t)),
  )
  assert.equal(before[2].parent, 'dec')
  assert.deepEqual(progress(next, 'jan'), { done: 1, total: 2 })
  const cut = reconcile(changeLinks(next, 'jan', new Map([['w', false]])))
  assert.deepEqual(
    cut,
    before.map((t) => (t.id === 'w' ? { ...t, parent: '' } : t)),
  )
})

test('排除删除、重复上级、循环、反向和过期解除请求，批量修改全部成功才应用', () => {
  const ts = [
    task('x', 'day'),
    task('d', 'day', { deleted: 88 }),
    task('w', 'week'),
    task('bad', 'week', { repeat: 'weekly' }),
    task('m', 'month', { parent: 'x' }),
    task('y', 'year'),
  ]
  const map = index(ts)
  for (const [c, g] of [
    ['x', 'x'],
    ['x', 'bad'],
    ['d', 'w'],
    ['w', 'bad'],
    ['y', 'w'],
    ['x', 'm'],
    ['w', 'x'],
    ['missing', 'w'],
    ['x', 'missing'],
  ])
    assert(!canAttach(map, c, g))
  assert(canAttach(map, 'x', 'y'))
  assert.equal(
    changeLinks(
      ts,
      'w',
      new Map([
        ['x', true],
        ['y', true],
      ]),
    ),
    ts,
  )
  assert.equal(changeLinks(ts, 'w', new Map([['x', false]])), ts)
})

test('多选、改挂、勾选与重新开启同步更新各级进度', () => {
  const base = [
    task('w', 'week', { parent: 'm' }),
    task('w2', 'week', { parent: 'm' }),
    task('m', 'month'),
    task('a', 'day', { parent: 'w2' }),
    task('b', 'day', { done: 3 }),
    task('c', 'day', { parent: 'w2', done: 2 }),
  ]
  const next = reconcile(
    changeLinks(
      base,
      'w',
      new Map([
        ['a', true],
        ['b', true],
      ]),
    ),
  )
  assert.equal(index(next).get('w2')?.done, 2)
  assert.deepEqual(progress(next, 'm'), { done: 2, total: 3 })
  const done = toggleDone(next, 'a', 82)
  assert.deepEqual(progress(done, 'm'), { done: 3, total: 3 })
  assert.equal(index(done).get('m')?.done, 82)
  assert.deepEqual(toggleDone(done, 'a'), next)
})

test('same-level branches retain their own schedule, cannot cycle, and only indent visible peers', () => {
  for (const span of ['day', 'week', 'month', 'quarter', 'year', 'range'] as const) {
    const a = task('a', span, { end: span === 'range' ? '2026-12-31' : '' })
    const b = task('b', span, { date: '2026-12-31', end: span === 'range' ? '2027-01-03' : '' })
    const c = task('c', span, { parent: b.id, end: span === 'range' ? '2026-12-31' : '' })
    const input = [c, b, a]
    assert(canAttach(index(input), 'b', 'a'))
    const after = changeLinks(input, 'a', new Map([['b', true]]))
    assert.deepEqual(after[1], { ...b, parent: 'a' })
    assert(!canAttach(index(after), 'a', 'c'))
    assert.deepEqual(
      peerRows(after).map(({ task, depth }) => [task.id, depth]),
      [
        ['a', 0],
        ['b', 1],
        ['c', 2],
      ],
    )
    assert.deepEqual(
      peerRows(after.slice(0, 2)).map(({ task, depth }) => [task.id, depth]),
      [
        ['b', 0],
        ['c', 1],
      ],
    )
    assert.deepEqual(progress(toggleDone(after, 'c'), 'a'), { done: 1, total: 1 })
  }
})
