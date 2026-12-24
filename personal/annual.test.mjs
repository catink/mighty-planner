import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { makeHandler } from './lib/server.mjs'
import { annual } from './lib/annual.mjs'
import { tsImport } from 'tsx/esm/api'
const { validData, newTask } = await tsImport('../src/model.ts', import.meta.url)

const now = Date.parse('2026-12-30T16:00:00Z')
const args = { year: 2026, consent: true }
const lines = {
  reflection: '你在今年完成了第一项任务。',
  encouragement: '每一步都算数。',
  advice: '明年试试给自己留十分钟复盘。',
}
const owner = 'b'.repeat(64)
const hash = (s) => createHash('sha256').update(s).digest('hex')
function plan(title) {
  return {
    data: {
      version: 1,
      tasks: [newTask({ title, notes: 'SECRET', done: now - 86400000 })],
      reviews: { year: 'SECRET' },
      focus: [],
      lists: [],
      habits: [],
    },
  }
}
function fixture(t) {
  let version = 0
  const rows = new Map()
  const db = {
    async getWithMetadata(key, options) {
      assert.equal(options.consistency, 'strong')
      return structuredClone(rows.get(key)) ?? null
    },
    async setJSON(k, data, opt = {}) {
      if ((opt.onlyIfNew && rows.has(k)) || (opt.onlyIfMatch && rows.get(k)?.etag !== opt.onlyIfMatch))
        return { modified: false }
      rows.set(k, { data: structuredClone(data), etag: String(++version) })
      return { modified: true }
    },
  }
  const config = {
    YEAR_AI_URL: 'https://model.test/v1/chat/completions',
    YEAR_AI_MODEL: 'model',
    YEAR_AI_KEY: 'test-key',
    YEAR_AI_MONTH_LIMIT: '4',
  }
  const originals = Object.fromEntries(Object.keys(config).map((k) => [k, process.env[k]]))
  Object.assign(process.env, config)
  t.after(() => {
    for (const [k, v] of Object.entries(originals))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  })
  const calls = []
  const state = { db, calls, reply: lines }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options })
    if (!state.reply) throw Error('mock timeout')
    return Response.json({ choices: [{ message: { content: JSON.stringify(state.reply) } }] })
  })
  return state
}
test('consent, Beijing year boundaries, account ownership, facts minimization and immutable result', async (t) => {
  const { db, calls } = fixture(t)
  t.mock.method(Date, 'now', () => now)
  const handler = makeHandler(db, hash(owner), validData)
  async function request(mode, annual = args) {
    const r = await handler(
      new Request('https://planner.test/api/plan', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-shixu-client': 'planner',
          authorization: mode === 'owner' ? 'Bearer ' + owner : '',
          cookie: mode === 'guest' ? '__Host-shixu=m' + '9'.repeat(64) : '',
        },
        body: JSON.stringify({ annual }),
      }),
    )
    return r.json()
  }
  assert.equal((await request('none')).error, 'AUTH_REQUIRED')
  assert.equal((await request('owner', { year: 2026 })).error, 'FORBIDDEN')
  assert.equal((await annual(db, 'plans', args, now - 1)).error, 'NOT_READY')
  assert.equal((await request('owner', { ...args, year: 2027 })).error, 'NOT_READY')
  assert.equal((await request('owner')).error, 'NO_DATA')
  await db.setJSON('plans', plan('写下第一行代码'))
  for (const k of ['YEAR_AI_URL', 'YEAR_AI_MODEL', 'YEAR_AI_KEY', 'YEAR_AI_MONTH_LIMIT']) {
    const old = process.env[k]
    delete process.env[k]
    assert.equal((await request('owner')).error, 'AI_DISABLED')
    process.env[k] = old
  }
  assert.equal(calls.length, 0)
  const first = await request('owner')
  assert.deepEqual(first.film.facts.highlights, ['写下第一行代码'])
  assert.equal(first.film.advice, lines.advice)
  assert.equal(calls[0].redirect, 'error')
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.ok(!calls[0].body.includes('SECRET'))
  assert.deepEqual(JSON.parse(JSON.parse(calls[0].body).messages[1].content), first.film.facts)
  await db.setJSON('plans', plan('新的标题'))
  assert.deepEqual(await request('owner'), first)
  assert.equal(calls.length, 1)
  const actor = 'a'.repeat(32)
  await db.setJSON('collaboration-v1', {
    sessions: [{ actor, digest: hash('m' + '9'.repeat(64)), until: now + 300000 }],
  })
  await db.setJSON('private-' + actor, plan('同学的任务'))
  assert.deepEqual((await request('guest')).film.facts.highlights, ['同学的任务'])
  assert.equal(calls.length, 2)
})
test('concurrent requests respect per-year locks and site-wide paid request budget', async (t) => {
  const { db, calls } = fixture(t)
  process.env.YEAR_AI_MONTH_LIMIT = '2'
  const keys = ['plans', 'private-a', 'private-b', 'private-c']
  for (const key of keys) await db.setJSON(key, plan('写代码'))
  const same = await Promise.all(Array.from({ length: 6 }, () => annual(db, 'plans', args, now)))
  assert.equal(same.filter((x) => x.film).length, 1)
  assert.equal(same.filter((x) => x.error === 'AI_BUSY').length, 5)
  const more = await Promise.all(keys.slice(1).map((k) => annual(db, k, args, now)))
  assert.equal(more.filter((x) => x.film).length, 1)
  assert.equal(more.filter((x) => x.error === 'AI_LIMIT').length, 2)
  assert.equal(calls.length, 2)
  assert.ok((await annual(db, 'plans', args, now)).film)
  assert.equal(calls.length, 2)
})
test('failed attempts count, never retry automatically and reset only in new Beijing month', async (t) => {
  const state = fixture(t)
  await state.db.setJSON('plans', plan('写代码'))
  for (const reply of [
    null,
    { ...lines, advice: '字'.repeat(53) },
    { ...lines, advice: '请打开 https://example.org' },
  ]) {
    state.reply = reply
    assert.deepEqual(await annual(state.db, 'plans', args, now), { error: 'AI_FAILED' })
  }
  assert.equal(state.calls.length, 3)
  state.reply = lines
  assert.deepEqual(await annual(state.db, 'plans', args, now), { error: 'AI_LIMIT' })
  assert.ok((await annual(state.db, 'plans', args, Date.parse('2026-12-31T16:00:00Z'))).film)
  assert.equal(state.calls.length, 4)
})
