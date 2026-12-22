// Run with node personal/member.test.mjs. Every identity, device and snapshot is synthetic.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getStore } from '@netlify/blobs'
import { BlobsServer } from '@netlify/blobs/server'
import { makeHandler } from './lib/server.mjs'
import { validData } from './lib/model.mjs'

const directory = mkdtempSync(join(tmpdir(), 'planner-members-'))
const server = new BlobsServer({ directory, logger: () => {} })
const hash = (value) => createHash('sha256').update(value).digest('hex')
const secret = () => randomBytes(32).toString('hex')
const privatePlans = (text) => ({
  version: 1,
  tasks: [],
  lists: [],
  habits: [],
  focus: [],
  reviews: { '2026-12-21': text },
})

try {
  const { port } = await server.start()
  const blobs = getStore({
    name: 'shixu-private',
    siteID: 'members-test',
    apiURL: 'http://127.0.0.1:' + port,
    token: 'local-test',
    consistency: 'strong',
  })

  // The local SDK's conditional PUT checks the file before its asynchronous rename.
  // Interleave *handler* calls at the write boundary, keeping those local PUTs sequential.
  let beforeWrite
  const store = new Proxy(blobs, {
    get(target, property) {
      const value = target[property]
      if (property !== 'set' && property !== 'setJSON')
        return typeof value === 'function' ? value.bind(target) : value
      return async (...args) => {
        const hook = beforeWrite
        beforeWrite = undefined
        if (hook) await hook()
        return value.apply(target, args)
      }
    },
  })

  // Seed the existing single-user storage format before loading the upgraded application.
  const key = secret()
  const phoneToken = secret()
  const mac = { authorization: 'Bearer ' + key }
  const phone = { cookie: '__Host-shixu=' + phoneToken }
  const initial = privatePlans('仅最初的两台设备可见')
  const at = Date.now()
  await blobs.setJSON('devices', {
    challenge: '',
    expires: 0,
    sessions: [{ digest: hash(phoneToken), until: at + 86400000 }],
  })
  await blobs.setJSON(
    'plans',
    { data: initial, rev: 11, at },
    {
      metadata: { revision: 11, savedAt: at },
    },
  )
  const handle = makeHandler(store, hash(key), validData)
  async function post(auth, path, payload, expected = 200) {
    const res = await handle(
      new Request('https://planner.test/api/' + path, {
        method: 'POST',
        headers: {
          origin: 'https://planner.test',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-shixu-client': 'planner',
          ...auth,
        },
        body: JSON.stringify(payload),
      }),
    )
    const data = await res.json()
    const operation = payload.team?.op || path
    const info = operation + ' returned ' + res.status + ' ' + (data.error || '')
    if (expected === 'denied') assert(res.status >= 400 && res.status < 500, info)
    else assert.equal(res.status, expected, info)
    assert.match(res.headers.get('cache-control') || '', /no-store/)
    if (res.status >= 400) {
      assert(!data.team && !data.teams && !data.data && !data.code, 'No records on rejected request')
    }
    const header = res.headers.get('set-cookie')
    if (header) {
      assert.match(header, /;\s*HttpOnly/i)
      assert.match(header, /;\s*Secure/i)
      assert.match(header, /;\s*SameSite=Strict/i)
    }
    return { ...data, session: header ? { cookie: header.split(';')[0] } : undefined }
  }
  const team = (who, op, args = {}, expected) => post(who, 'plan', { team: { op, ...args } }, expected)
  const read = (who, expected) => post(who, 'plan', { rev: -1 }, expected)
  const owner = await read(mac)
  assert.equal(owner.user, 'shixu-' + hash(hash(key)).slice(0, 24))
  assert.equal(owner.rev, 11)
  assert.deepEqual(owner.data, initial)
  assert.deepEqual(await read(phone), owner)
  await read({}, 'denied')
  await team({}, 'list', {}, 'denied')
  await team({}, 'create', { name: '外部团队', nickname: '外部' }, 'denied')
  const first = await team(mac, 'create', { name: '项目组', nickname: '负责人' })
  const teamId = first.team.id
  const act = (who, op, args = {}, expected) => team(who, op, { teamId, ...args }, expected)
  assert.equal((await act(phone, 'list')).me, first.me)
  assert.equal(first.team.members.find((m) => m.id === first.me).role, 'owner')
  const invite = async (role) => (await act(mac, 'invite', { role, days: 1, uses: 1 })).code
  const editorCode = await invite('editor')
  const viewerCode = await invite('viewer')
  for (const code of [editorCode, viewerCode])
    assert(code && !JSON.stringify(await act(phone, 'list')).includes(code))
  await post({}, 'session', { code: editorCode }, 'denied')
  const joinTeam = (code, nickname, expected) => team({}, 'join', { code, nickname }, expected)
  await team({ origin: 'null' }, 'join', { code: editorCode, nickname: '来源异常' }, 403)
  const editor = await joinTeam(editorCode, '小明')
  const viewer = await joinTeam(viewerCode, '小玲')
  const a = editor.session
  const b = viewer.session
  assert(a?.cookie && b?.cookie && a.cookie !== b.cookie)
  assert.equal(new Set([first.me, editor.me, viewer.me]).size, 3)
  await joinTeam(editorCode, '重复使用', 'denied')
  assert.equal((await act(a, 'list')).me, editor.me)
  assert.equal((await act(b, 'list')).me, viewer.me)
  assert.equal((await act(mac, 'list')).team.members.length, 3)
  console.log(
    'PASS legacy Mac and phone, invitation-only entry, single-use codes and separate identities',
  )

  const aPlan = await read(a)
  const bPlan = await read(b)
  assert.equal(new Set([owner.user, aPlan.user, bPlan.user]).size, 3)
  for (const [who, plan, label] of [
    [a, aPlan, '成员甲'],
    [b, bPlan, '成员乙'],
  ]) {
    assert(plan.user)
    assert.equal(plan.rev, 0)
    assert.equal((await post(who, 'session', {})).user, plan.user)
    await post(who, 'plan', { rev: 0, user: plan.user, data: privatePlans(label) })
    await post(who, 'plan', { rev: owner.rev, user: owner.user, data: privatePlans(label) }, 'denied')
    await post(who, 'pair', {}, 'denied')
    await post(who, 'revoke', {}, 'denied')
  }
  await post(a, 'plan', { rev: -1, user: bPlan.user }, 'denied')
  await post(a, 'plan', { rev: 1, user: bPlan.user, data: privatePlans('写错身份') }, 'denied')
  assert.deepEqual((await read(a)).data, privatePlans('成员甲'))
  assert.deepEqual((await read(b)).data, privatePlans('成员乙'))
  assert.deepEqual(await read(phone), owner)
  const separate = await team(a, 'create', { name: '独立团队', nickname: '组长' })
  for (const who of [mac, phone, b]) {
    assert(!(await team(who, 'list')).teams.some((t) => t.id === separate.team.id))
    await team(who, 'list', { teamId: separate.team.id }, 'denied')
  }
  console.log('PASS three private snapshots, independent teams and no global owner override')

  const task = {
    title: '确认安排',
    notes: '',
    span: 'day',
    date: '2026-12-21',
    end: '',
    slot: 'afternoon',
    priority: 1,
    assignee: viewer.me,
  }
  const taskFrom = (x) => x.team.tasks.find((item) => item.title === task.title)
  const item = taskFrom(await act(a, 'add', { task }))
  assert.equal(item.createdBy, editor.me)
  assert.equal(item.assignee, viewer.me)
  const change = { id: item.id, version: item.version, done: true }
  assert.deepEqual(taskFrom(await act(b, 'list')), item)
  const seen = (await act(b, 'list')).team.rev
  const same = await act(b, 'list', { rev: seen })
  assert(same.unchanged && !same.team)
  await act(a, 'list', { me: viewer.me }, 403)
  await act(b, 'check', change, 'denied')
  await act(b, 'add', { task }, 'denied')
  await act(a, 'invite', { role: 'editor', uses: 1, days: 1 }, 'denied')
  await act(a, 'role', { id: editor.me, role: 'admin' }, 'denied')
  assert.deepEqual(taskFrom(await act(phone, 'list')), item)
  // A Mac edit wins after the editor read version N but before its write reaches the store.
  let winner
  beforeWrite = async () => {
    winner = taskFrom(
      await act(mac, 'edit', {
        id: item.id,
        version: item.version,
        task: { ...task, notes: '同步修改' },
      }),
    )
  }
  await act(a, 'check', change, 409)
  assert(winner && winner.version > item.version)
  assert.equal(winner.notes, '同步修改')
  const missed = await act(b, 'list', { rev: seen })
  assert(missed.team.rev > seen)
  assert.deepEqual(taskFrom(missed), winner)
  assert(!winner.done)
  assert.deepEqual(taskFrom(await act(a, 'list')), winner)
  const done = taskFrom(await act(a, 'check', { ...change, version: winner.version }))
  assert(done.done)
  assert.equal(done.doneBy, editor.me)
  assert.deepEqual(taskFrom(await act(phone, 'list')), done)
  await act(mac, 'role', { id: viewer.me, role: 'editor' })
  const reopened = taskFrom(await act(b, 'check', { ...change, version: done.version, done: false }))
  assert(!reopened.done)
  console.log('PASS conditional polling, shared updates and interleaved stale write rejected')

  // A concurrent demotion must invalidate an in-flight edit before its conditional retry.
  beforeWrite = () => act(mac, 'role', { id: viewer.me, role: 'viewer' })
  await act(b, 'check', { ...change, version: reopened.version }, 403)
  assert.deepEqual(taskFrom(await act(mac, 'list')), reopened)
  await act(b, 'check', { ...change, version: reopened.version }, 403)
  // Two new devices race to redeem the last use of one invitation.
  const finalCode = await invite('viewer')
  let accepted
  beforeWrite = async () => {
    accepted = await joinTeam(finalCode, '先提交')
  }
  const rejected = await joinTeam(finalCode, '后提交', 'denied')
  assert(accepted?.session && !rejected.session)
  const members = (await act(mac, 'list')).team.members
  assert.equal(members.length, 4)
  assert(members.some((m) => m.id === accepted.me) && !members.some((m) => m.name === '后提交'))
  console.log('PASS concurrent demotion rechecked and last-use invitation redeemed once')

  const { code } = await team(a, 'link')
  assert(code)
  const linked = (await post({}, 'session', { code })).session
  assert(linked?.cookie && linked.cookie !== a.cookie)
  await post({}, 'session', { code }, 'denied')
  assert.deepEqual(await read(linked), await read(a))
  assert.equal((await act(linked, 'list')).me, editor.me)
  await post(mac, 'revoke', {})
  await read(phone, 'denied')
  await act(phone, 'list', {}, 'denied')
  assert.equal((await act(linked, 'list')).me, editor.me)
  const fresh = (await post({}, 'session', { code: (await post(mac, 'pair', {})).code })).session
  assert(fresh?.cookie)
  assert.deepEqual(await read(fresh), owner)
  assert.equal((await act(fresh, 'list')).me, first.me)
  await team(a, 'unlink')
  await read(linked, 'denied')
  await act(linked, 'list', {}, 'denied')
  assert.equal((await act(a, 'list')).me, editor.me)
  await act(mac, 'remove', { id: editor.me })
  await act(a, 'list', {}, 'denied')
  await act(a, 'add', { task }, 'denied')
  assert.equal((await team(a, 'list', { teamId: separate.team.id })).me, editor.me)
  assert.deepEqual((await read(a)).data, privatePlans('成员甲'))
  assert.deepEqual((await read(b)).data, privatePlans('成员乙'))
  assert.deepEqual(await read(fresh), owner)
  const copy = (await post({}, 'session', { code: (await team(b, 'link')).code })).session
  assert.equal((await team(copy, 'list')).devices, 2)
  await team(copy, 'signout')
  await read(copy, 'denied')
  assert.equal((await team(b, 'list')).devices, 1)
  await team(mac, 'signout', {}, 'denied')
  console.log('PASS device linking, scoped revocations and team removal preserve private data')
} finally {
  await server.stop()
  rmSync(directory, { recursive: true, force: true })
}
