import assert from 'node:assert/strict'
import test from 'node:test'
import { operate } from './lib/team-ops.mjs'

const now = Date.UTC(2026, 11, 21)
const day = 86400000
const owner = 'owner'
const user = (n) => n.toString(16).padStart(32, '0')
const [a, b, c, d] = [1, 2, 3, 4].map(user)
const task = {
  title: '发布准备',
  notes: '先核对清单',
  span: 'day',
  date: '2026-12-21',
  end: '',
  slot: 'afternoon',
  priority: 1,
  assignee: '',
}

function fixture(founder = owner) {
  const state = { teams: [], identities: ['unchanged'] }
  const { result } = operate(state, founder, { op: 'create', name: '项目组', nickname: '小明' }, now)
  const teamId = result.team.id
  const send = (actor, op, data = {}, time = now) => {
    const outcome = operate(state, actor, { teamId, op, ...data }, time)
    assert.equal(outcome.changed, op !== 'list')
    assert.deepEqual(state.identities, ['unchanged'])
    return outcome.result
  }
  // A failed operation must never consume an invitation or partly apply an edit.
  const deny = (reason, actor, op, data = {}, time = now) => {
    const before = JSON.stringify(state)
    assert.throws(() => send(actor, op, data, time), { message: reason })
    assert.equal(JSON.stringify(state), before)
  }
  const invite = (role = 'editor', uses = 1, by = founder) => send(by, 'invite', { role, uses, days: 1 })
  const join = (actor, nickname, role = 'editor') =>
    send(actor, 'join', { code: invite(role).code, nickname })
  return { state, teamId, send, deny, invite, join }
}

test('list only returns the caller’s own memberships, with no site-wide privileges', () => {
  const { teamId, send, deny, join } = fixture(a)
  assert.deepEqual(send(owner, 'list', { teamId: '' }), { teams: [] })
  deny('FORBIDDEN', owner, 'list')
  deny('FORBIDDEN', b, 'list', { teamId: user(99) })
  deny('FORBIDDEN', '', 'create', { nickname: '甲', name: '组' })
  deny('FORBIDDEN', null, 'list')
  join(owner, '站长', 'viewer')
  assert.equal(send(owner, 'list').teams[0].role, 'viewer')
  deny('FORBIDDEN', owner, 'add', { task, role: 'owner', actor: a })
  const other = send(owner, 'create', { name: '另一组', nickname: '站长' })
  assert.equal(other.teams.length, 2)
  assert.equal(other.team.rev, 1)
  assert.deepEqual(send(a, 'list', { teamId: undefined }), {
    teams: [{ id: teamId, name: '项目组', rev: 3, role: 'owner' }],
  })
  deny('FORBIDDEN', a, 'list', { teamId: other.team.id })
  deny('FORBIDDEN', a, 'add', { teamId: other.team.id, task })
  assert.equal(send(owner, 'leave').teams.length, 1)
  deny('FORBIDDEN', owner, 'list')
})

test('single-use invitations are stored as digests and cannot be recovered from listings', () => {
  const { state, invite, send, deny } = fixture()
  const { team, code } = invite('viewer')
  assert.match(code, /^[A-HJ-NP-Z2-9]{20}$/)
  assert.equal(JSON.stringify(state).includes(code), false)
  assert.deepEqual(Object.keys(team.invites[0]).sort(), ['expires', 'id', 'remaining', 'role'])
  const stored = state.teams[0].invites[0].digest
  assert.ok(stored)
  for (const output of [team, send(owner, 'list')]) {
    assert.equal(JSON.stringify(output).includes(stored), false)
    assert.equal(JSON.stringify(output).includes(code), false)
  }
  deny('INVITE_INVALID', a, 'join', { code: 'bad', nickname: '甲' })
  deny('DUPLICATE', a, 'join', { code, nickname: ' 小明 ' })
  deny('INVALID', a, 'join', { code, nickname: ' ' })
  const formatted = code.toLowerCase().match(/.{4}/g).join(' - ')
  const joined = send(a, 'join', { code: formatted, nickname: '甲', role: 'owner', actor: owner })
  assert.equal(joined.teams[0].role, 'viewer')
  assert.equal(joined.team.members[1].id, a)
  assert.equal(send(owner, 'list').team.invites.length, 0)
  deny('INVITE_INVALID', b, 'join', { code, nickname: '乙' })
})

test('shared invitations enforce count, expiry and cancellation, including name conflicts', () => {
  const { send, deny, invite } = fixture()
  const { code, team } = invite('editor', 10)
  send(a, 'join', { code, nickname: 'Alice' })
  deny('ALREADY_MEMBER', a, 'join', { code, nickname: '甲' })
  deny('DUPLICATE', b, 'join', { code, nickname: 'ＡＬＩＣＥ' })
  assert.deepEqual(send(a, 'list').team.invites, [])
  assert.equal(send(owner, 'list').team.invites[0].remaining, 9)
  send(owner, 'cancel', { id: team.invites[0].id })
  deny('INVITE_INVALID', b, 'join', { code, nickname: '乙' })
  const second = invite('editor', 10)
  send(b, 'join', { code: second.code, nickname: '乙' }, now + day - 1)
  deny('INVITE_INVALID', c, 'join', { code: second.code, nickname: '丙' }, now + day)
  assert.deepEqual(send(owner, 'list', {}, now + day).team.invites, [])
  const multi = invite('editor', 10)
  for (let n = 10; n < 20; n++) send(user(n), 'join', { code: multi.code, nickname: String(n) })
  deny('INVITE_INVALID', c, 'join', { code: multi.code, nickname: '丙' })
})

test('team ownership, manager boundaries, role changes and invitation invalidation', () => {
  const { send, deny, invite, join } = fixture()
  for (const [actor, name] of [
    [a, '甲'],
    [b, '乙'],
    [c, '丙'],
  ])
    join(actor, name)
  for (const actor of [a, b]) send(owner, 'role', { id: actor, role: 'admin' })
  for (const id of [a, b, owner]) {
    deny('FORBIDDEN', a, 'role', { id, role: 'viewer' })
    deny('FORBIDDEN', a, 'remove', { id })
  }
  deny('FORBIDDEN', owner, 'leave')
  deny('FORBIDDEN', owner, 'remove', { id: owner })
  deny('FORBIDDEN', a, 'rename', { name: '新组' })
  deny('FORBIDDEN', a, 'disband', { name: '项目组' })
  deny('FORBIDDEN', a, 'role', { id: c, role: 'admin' })
  deny('INVALID', owner, 'role', { id: c, role: 'owner' })
  deny('INVALID', a, 'invite', { role: 'admin', uses: 1, days: 7 })
  send(a, 'role', { id: c, role: 'viewer' })
  deny('FORBIDDEN', c, 'add', { task })
  send(a, 'role', { id: c, role: 'editor' })
  const id = send(c, 'add', { task }).team.tasks[0].id
  send(a, 'delete', { id, version: 1 })
  send(a, 'remove', { id: c })
  deny('FORBIDDEN', c, 'list')
  const linkA = invite('viewer', 10, a),
    linkB = invite('editor', 1, b)
  send(owner, 'role', { id: a, role: 'viewer' })
  deny('INVITE_INVALID', d, 'join', { code: linkA.code, nickname: '丁' })
  send(b, 'leave')
  deny('INVITE_INVALID', d, 'join', { code: linkB.code, nickname: '丁' })
  assert.equal(send(owner, 'rename', { name: '终稿' }).teams[0].name, '终稿')
  deny('INVALID', owner, 'disband', { name: '项目组' })
  deny('INVALID', owner, 'disband', { name: ' 终稿 ' })
  assert.deepEqual(send(owner, 'disband', { name: '终稿' }), { teams: [] })
  deny('FORBIDDEN', a, 'list')
})

test('editors can change shared work, viewers are read-only, authors and timestamps are server-side', () => {
  const { join, send, deny } = fixture()
  join(a, '编辑')
  join(b, '读者', 'viewer')
  const original = send(owner, 'add', { task, createdBy: b }).team.tasks[0]
  assert.equal(original.createdBy, owner)
  assert.equal(original.updated, now)
  assert.equal(original.version, 1)
  const { id, version } = original
  for (const op of [
    'add',
    'edit',
    'check',
    'delete',
    'remove',
    'role',
    'cancel',
    'invite',
    'rename',
    'disband',
  ]) {
    deny('FORBIDDEN', b, op, { id, version, task, done: true })
  }
  for (const op of ['invite', 'role', 'cancel', 'remove']) deny('FORBIDDEN', a, op, { id: b })
  const edited = send(a, 'edit', { id, version, task: { ...task, assignee: a, notes: '已校对' } }).team
    .tasks[0]
  assert.equal(edited.createdBy, owner)
  assert.equal(edited.updatedBy, a)
  assert.equal(edited.version, 2)
  deny('FORBIDDEN', a, 'delete', { id, version: 2 })
  for (const op of ['edit', 'delete', 'check'])
    deny('CONFLICT', owner, op, { id, version, task, done: true })
  const done = send(a, 'check', { id, version: 2, done: true, doneBy: owner }, now + 500).team.tasks[0]
  assert.equal(done.done, now + 500)
  assert.equal(done.doneBy, a)
  const reopened = send(owner, 'check', { id, version: 3, done: false }, now + 600).team.tasks[0]
  assert.equal(reopened.done, 0)
  assert.equal(reopened.doneBy, '')
  const own = send(a, 'add', { task }).team.tasks[0]
  send(a, 'delete', { id: own.id, version: 1 })
  deny('NOT_FOUND', a, 'check', { id: own.id, version: 1, done: true })
  assert.equal(send(b, 'list').team.tasks[0].version, 4)
  assert.deepEqual(send(b, 'leave'), { teams: [] })
})

test('remove and leave release assignments and change versions without dropping work', () => {
  const { join, send, deny } = fixture()
  join(a, '甲')
  join(b, '乙')
  const first = send(a, 'add', { task: { ...task, assignee: a } }).team.tasks[0]
  send(owner, 'add', { task: { ...task, assignee: b } })
  send(a, 'check', { id: first.id, version: 1, done: true })
  const [other, changed] = send(owner, 'remove', { id: a }).team.tasks
  assert.equal(other.version, 1)
  assert.equal(changed.version, 3)
  assert.equal(changed.assignee, '')
  assert.equal(changed.doneBy, a)
  deny('FORBIDDEN', a, 'edit', { id: first.id, version: 3, task })
  deny('CONFLICT', owner, 'edit', { id: first.id, version: 2, task })
  send(b, 'leave')
  assert.equal(send(owner, 'list').team.tasks[0].assignee, '')
})

test('input validation covers all spans, weekday boundaries, roles and forbidden task fields', () => {
  const { send, deny } = fixture()
  for (const span of ['inbox', 'day', 'week', 'month', 'quarter', 'year', 'range']) {
    send(owner, 'add', {
      task: {
        ...task,
        span,
        date: span === 'inbox' ? '' : '2028-02-29',
        end: span === 'range' ? '2028-03-03' : '',
        slot: 'any',
      },
    })
  }
  for (const input of [
    { title: '' },
    { title: 'a'.repeat(121) },
    { notes: '字'.repeat(2001) },
    { assignee: a },
    { priority: 4 },
    { span: 'inbox' },
    { span: 'month' },
    { span: 'range', slot: 'any', end: '2025-12-31' },
    { date: '2026-02-29' },
    { date: '0000-01-01' },
    { date: '2026-1-1' },
    { end: '2026-12-23' },
    { slot: 'late' },
    { priority: '1' },
    { id: 'evil' },
    { createdBy: a },
    { updated: 123 },
    { version: 5 },
    { done: 1 },
  ]) {
    deny('INVALID', owner, 'add', { task: { ...task, ...input } })
  }
  const { id } = send(owner, 'list').team.tasks[0]
  deny('INVALID', owner, 'check', { id, version: 1, done: 'true' })
  deny('INVALID', owner, 'check', { id, done: true })
  deny('INVALID', owner, 'rename', { name: 'x'.repeat(33) })
  deny('INVALID', owner, 'create', { name: '好', nickname: 'n'.repeat(21) })
  for (const input of [{ uses: 0 }, { uses: '10' }, { days: 30 }, { role: 'owner' }]) {
    deny('INVALID', owner, 'invite', { uses: 1, days: 1, role: 'editor', ...input })
  }
  deny('INVALID', owner, 'unrecognized')
})

test('membership, invitation, task, and personal team limits', () => {
  const { send, deny, invite, state } = fixture()
  for (let n = 1; n < 10; n++) send(owner, 'create', { name: String(n), nickname: '我' })
  deny('LIMIT', owner, 'create', { name: '额外组', nickname: '我' })
  const link1 = invite('editor', 30),
    link2 = invite('editor', 30)
  for (let n = 1; n <= 49; n++)
    send(user(n), 'join', { code: (n <= 30 ? link1 : link2).code, nickname: String(n) })
  deny('LIMIT', user(50), 'join', { code: link2.code, nickname: '新人' })
  for (let n = 1; n < 20; n++) invite()
  deny('LIMIT', owner, 'invite', { role: 'editor', days: 7, uses: 1 })
  send(owner, 'invite', { role: 'editor', days: 7, uses: 1 }, now + day)
  assert.equal(state.teams[0].invites.length, 1)
  const original = send(owner, 'add', { task }).team.tasks[0]
  state.teams[0].tasks = Array.from({ length: 500 }, (_, i) => ({ ...original, id: user(i) }))
  deny('LIMIT', owner, 'add', { task })
})
