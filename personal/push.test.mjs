import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { generateVAPIDKeys, generateRequestDetails } from 'web-push'
import { dispatchReminders, pushSettings } from './lib/push.mjs'
import { makeHandler } from './lib/server.mjs'
import { validData, newTask, reminderMillis } from './lib/model.mjs'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const now = Date.parse('2026-12-21T16:00:00Z'),
  min = 60000
const owner = { sid: hash('cookie1'), plan: 'plans' }
const actor = '1'.repeat(32),
  guest = { sid: hash('cookie2'), plan: 'private-' + actor }
function memory() {
  let v = 0
  const m = new Map()
  return {
    async getWithMetadata(k) {
      return structuredClone(m.get(k)) ?? null
    },
    async setJSON(k, data, opt = {}) {
      if ((opt.onlyIfNew && m.has(k)) || (opt.onlyIfMatch && opt.onlyIfMatch !== m.get(k)?.etag))
        return { modified: false }
      m.set(k, { data: structuredClone(data), etag: 'v' + ++v })
      return { modified: true }
    },
  }
}
const task = (id, remind = '2026-12-22T00:00', extra = {}) =>
  newTask({ id, remind, title: 'private task ' + id, ...extra })
const register = (endpoint = 'https://web.push.apple.com/unique-registered-device') => ({
  op: 'subscribe',
  zone: 'Asia/Shanghai',
  subscription: {
    endpoint,
    keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') },
  },
})
async function fixture() {
  const db = memory()
  await db.setJSON('devices', { sessions: [{ digest: owner.sid, until: now + 7200000 }] })
  await db.setJSON('collaboration-v1', {
    sessions: [{ digest: guest.sid, actor, until: now + 7200000 }],
  })
  await pushSettings(db, owner, register(), now - min * 2)
  await pushSettings(
    db,
    guest,
    register('https://fcm.googleapis.com/fcm/send/android-subscription'),
    now - min * 2,
  )
  return db
}
test('Only paired sessions can register. Public key stable, conditionally stored and no exposure of private key', async () => {
  const db = memory(),
    k = randomBytes(32).toString('hex'),
    h = makeHandler(db, hash(k), validData)
  const send = (op, b = {}, auth = {}) =>
    h(
      new Request('https://example.test/api/' + op, {
        method: 'POST',
        headers: {
          origin: 'https://example.test',
          'x-shixu-client': 'planner',
          'content-type': 'application/json',
          ...auth,
        },
        body: JSON.stringify(b),
      }),
    )
  assert.equal((await send('push', { op: 'config' })).status, 401)
  const code = (await (await send('pair', {}, { authorization: 'Bearer ' + k })).json()).code
  const cookie = (await send('session', { code })).headers.get('set-cookie').split(';')[0]
  const call = (cmd, headers = {}) => send('push', cmd, { cookie, ...headers })
  const cfg = await (await call({ op: 'config' })).json()
  assert.equal(cfg.publicKey.length, 87)
  assert.deepEqual(Object.keys(cfg).sort(), ['enabled', 'publicKey', 'zone'])
  assert.equal(cfg.enabled, false)
  assert.equal(cfg.zone, 'Asia/Shanghai')
  assert.equal((await call(register(), { origin: 'null' })).status, 403)
  assert.equal((await call(register('https://example.test/note'))).status, 400)
  assert.equal((await call({ ...register(), zone: 'America/Los_Angeles' })).status, 400)
  const sample = register()
  assert.equal((await call(sample)).status, 200)
  const matched = await (await call({ op: 'config', endpoint: sample.subscription.endpoint })).json()
  assert.equal(matched.matches, true)
  assert(!JSON.stringify(matched).includes(sample.subscription.endpoint))
  assert.equal(
    (await (await call({ op: 'config', endpoint: 'https://web.push.apple.com/other-device' })).json())
      .matches,
    false,
  )
  assert.deepEqual(await (await call({ op: 'config' })).json(), { ...cfg, enabled: true })
  assert.equal((await call({ op: 'unsubscribe' })).status, 200)
  assert.deepEqual(await (await call({ op: 'config' })).json(), cfg)
  await send('revoke', {}, { authorization: 'Bearer ' + k })
  assert.equal((await call(register())).status, 401)
})
test('Beijing midnight: active tasks in one minute batched, private text omitted, no access across identities', async () => {
  const db = await fixture(),
    sent = []
  const send = async (sub, raw, options) => {
    const msg = JSON.parse(raw)
    assert(!raw.includes('private task'))
    assert.match(msg.tag, /^wudi-[a-f0-9]{32}$/)
    const prepared = generateRequestDetails(sub, raw, options)
    assert(prepared.headers.Authorization && prepared.body.length > 0)
    sent.push(new URL(sub.endpoint).hostname)
  }
  assert.equal(reminderMillis('2026-12-22T00:00'), now)
  await db.setJSON('plans', {
    data: {
      tasks: [
        task('1'),
        task('2'),
        task('3', '2026-12-21T14:00'),
        task('4', undefined, { done: now }),
        task('5', undefined, { deleted: now }),
      ],
    },
  })
  await db.setJSON(guest.plan, { data: { tasks: [task('6', '2026-12-22T00:01')] } })
  assert.equal((await dispatchReminders(db, now - 1, send)).sent, 0)
  const batches = await Promise.all([
    dispatchReminders(db, now, send),
    dispatchReminders(db, now + 20, send),
  ])
  assert.equal(
    batches.reduce((n, x) => n + x.sent, 0),
    1,
  )
  assert.deepEqual(sent, ['web.push.apple.com'])
  assert.equal((await dispatchReminders(db, now + min, send)).sent, 1)
  assert.equal(sent.at(-1), 'fcm.googleapis.com')
  assert.equal((await dispatchReminders(db, now + min * 2, send)).sent, 0)
  await db.setJSON('plans', { data: { tasks: [task('1', '2026-12-22T00:03')] } })
  assert.equal((await dispatchReminders(db, now + 3 * min, send)).sent, 1)
})
test('Abort when completed, deleted, rescheduled, disconnected, disabled or too late', async () => {
  const db = await fixture(),
    send = async () => {
      throw Error('unexpected')
    }
  await db.setJSON('plans', {
    data: {
      tasks: [
        task('a', undefined, { done: now }),
        task('b', undefined, { deleted: now }),
        task('c', '2026-12-22T01:20'),
      ],
    },
  })
  await db.setJSON(guest.plan, { data: { tasks: [task('d')] } })
  await db.setJSON('collaboration-v1', { sessions: [] })
  assert.deepEqual(await dispatchReminders(db, now, send), {
    devices: 2,
    sent: 0,
    expired: 1,
    failed: 0,
  })
  await db.setJSON('plans', { data: { tasks: [task('stale')] } })
  assert.deepEqual(await dispatchReminders(db, now + 16 * min, send), {
    devices: 1,
    sent: 0,
    expired: 0,
    failed: 0,
  })
  await pushSettings(db, owner, { op: 'unsubscribe' }, now)
  assert.equal((await dispatchReminders(db, now, send)).devices, 0)
})
test('Temporary outage retries once next tick, provider expiration clears subscription, test throttle works', async () => {
  const db = await fixture()
  await db.setJSON('plans', { data: { tasks: [task('x')] } })
  assert.equal(
    (
      await dispatchReminders(db, now, async () => {
        throw Error('temporary')
      })
    ).failed,
    1,
  )
  assert.equal((await dispatchReminders(db, now + min, async () => {})).sent, 1)
  await pushSettings(db, owner, { op: 'test' }, now, async (sub, p) =>
    assert.equal(JSON.parse(p).tag, 'wudi-test'),
  )
  await assert.rejects(
    pushSettings(db, owner, { op: 'test' }, now + 3000, async () => {}),
    /TOO_FAST/,
  )
  await db.setJSON(guest.plan, { data: { tasks: [task('y', '2026-12-22T00:02')] } })
  assert.equal(
    (
      await dispatchReminders(db, now + min * 2, async () => {
        throw Object.assign(Error('gone'), { statusCode: 410 })
      })
    ).expired,
    1,
  )
  assert.equal((await pushSettings(db, guest, { op: 'config' })).enabled, false)
})

test('A rescheduled task skips the old push and only fires at the newly chosen time', async () => {
  const db = await fixture()
  const sent = []
  const send = async (sub) => sent.push(sub.endpoint)
  const put = async (date, remind) =>
    db.setJSON('plans', { data: { tasks: [task('rescheduled', remind, { date })] } })
  await put('2026-12-22', '2026-12-22T00:00')
  await put('2026-12-23', '')
  assert.equal((await dispatchReminders(db, now, send)).sent, 0)
  assert.equal(sent.length, 0)
  await put('2026-12-23', '2026-12-23T09:00')
  const next = reminderMillis('2026-12-23T09:00')
  await db.setJSON('devices', { sessions: [{ digest: owner.sid, until: next + 60 * min }] })
  assert.equal((await dispatchReminders(db, next - min, send)).sent, 0)
  assert.equal((await dispatchReminders(db, next, send)).sent, 1)
  assert.equal((await dispatchReminders(db, next + min, send)).sent, 0)
  assert.equal(sent.length, 1)
})
