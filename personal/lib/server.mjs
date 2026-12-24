import { annual } from './annual.mjs'
import { pushSettings } from './push.mjs'
import { operate } from './team-ops.mjs'
import { randomBytes, createHash, timingSafeEqual, randomInt } from 'node:crypto'
const hash = (s) => createHash('sha256').update(s).digest('hex')
const check = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.length === 64 &&
  b.length === 64 &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
function json(body, status = 200, cookie) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  if (cookie) headers['Set-Cookie'] = cookie
  return new Response(JSON.stringify(body), { status, headers })
}
const denied = () => json({ error: 'AUTH_REQUIRED' }, 401)
const read = (store, key) => store.getWithMetadata(key, { type: 'json', consistency: 'strong' })
function conditional(row) {
  if (!row) return { onlyIfNew: true }
  if (!row.etag) throw new Error('Cannot update without an entity tag')
  return { onlyIfMatch: row.etag }
}
const cookieName = '__Host-shixu'
const period = 90 * 86400
const directory = 'collaboration-v1'
const cookieFor = (token) =>
  cookieName + '=' + token + '; Path=/; Max-Age=' + period + '; Secure; HttpOnly; SameSite=Strict'
const account = (actor) => 'member-' + actor
function identify(state, ticket, now) {
  if (!ticket) return
  const digest = hash(ticket)
  return state.sessions.find((s) => s.until > now && check(s.digest, digest))?.actor
}
function issue(state, actor, now) {
  const token = 'm' + randomBytes(32).toString('hex')
  const keep = state.sessions.filter((s) => s.actor === actor && s.until > now).slice(-7)
  state.sessions = state.sessions
    .filter((s) => s.actor !== actor && s.until > now)
    .concat(keep, { actor, digest: hash(token), until: now + period * 1000 })
  return cookieFor(token)
}
const statuses = new Map(
  Object.entries({
    INVALID: 400,
    INVITE_INVALID: 400,
    NOT_FOUND: 404,
    FORBIDDEN: 403,
    CONFLICT: 409,
    ALREADY_MEMBER: 409,
    DUPLICATE: 409,
    LIMIT: 413,
  }),
)
// The credential lookup, membership, version checks and team operation are
// based on the same conditional snapshot. Re-evaluate on each competing write.
async function collaborate(store, primary, ticket, input, deviceCode) {
  if (!deviceCode && (!input || typeof input !== 'object' || Array.isArray(input)))
    return json({ error: 'INVALID' }, 400)
  if (!primary && !ticket && !deviceCode && input.op !== 'join') return denied()
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await read(store, directory)
    const state = snapshot?.data ?? { teams: [], sessions: [], links: [] }
    const now = Date.now()
    let actor = primary ? 'owner' : identify(state, ticket, now)
    state.links = state.links.filter((link) => link.until > now)
    let output,
      cookie,
      changed = true
    if (deviceCode) {
      const link = state.links.find((s) => check(s.digest, hash(deviceCode)))
      if (!link) return denied()
      state.links = state.links.filter((s) => s !== link)
      actor = link.actor
      cookie = issue(state, actor, now)
      output = { ok: true, user: account(actor) }
    } else {
      const first = !actor
      if (first && input.op !== 'join') return denied()
      if (first) actor = randomBytes(16).toString('hex')
      if (input.me && input.me !== actor) return json({ error: 'ACCOUNT_CHANGED' }, 403)
      try {
        const linking = ['link', 'unlink', 'signout'].includes(input.op)
        if (linking && actor === 'owner') return json({ error: 'FORBIDDEN' }, 403)
        const response = operate(state, actor, linking ? { op: 'list' } : input, now)
        output = { me: actor, ...response.result }
        if (linking) {
          state.links = state.links.filter((s) => s.actor !== actor)
          if (input.op === 'link') {
            const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
            output.code = Array.from({ length: 16 }, () => abc[randomInt(abc.length)]).join('')
            state.links.push({ actor, digest: hash(output.code), until: now + 300000 })
          } else if (input.op === 'signout') {
            state.sessions = state.sessions.filter((s) => !check(s.digest, hash(ticket)))
            cookie = cookieName + '=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict'
          } else {
            state.sessions = state.sessions.filter(
              (s) => s.actor !== actor || check(s.digest, hash(ticket)),
            )
          }
        }
        if (first) cookie = issue(state, actor, now)
        if (actor !== 'owner')
          output.devices = state.sessions.filter((s) => s.actor === actor && s.until > now).length
        changed = linking || response.changed
        if (!changed && output.team && input.rev === output.team.rev) {
          delete output.team
          output.unchanged = true
        }
      } catch (e) {
        const status = statuses.get(e.message)
        if (!status) throw e
        return json({ error: e.message }, status)
      }
    }
    if (!changed) return json(output)
    if (Buffer.byteLength(JSON.stringify(state)) > 4000000) return json({ error: 'LIMIT' }, 413)
    if ((await store.setJSON(directory, state, conditional(snapshot))).modified)
      return json(output, 200, cookie)
  }
  return json({ error: 'RETRY' }, 409)
}
export function makeHandler(store, ownerHash, validData) {
  return async (request) => {
    if (!/^[a-f0-9]{64}$/.test(ownerHash)) return json({ error: 'UNAVAILABLE' }, 503)
    if (
      request.method !== 'POST' ||
      request.headers.get('x-shixu-client') !== 'planner' ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      return json({ error: 'FORBIDDEN' }, 403)
    const u = new URL(request.url)
    const origin = request.headers.get('origin')
    if (origin && origin !== u.origin) return json({ error: 'FORBIDDEN' }, 403)
    const auth = (request.headers.get('authorization') || '').match(/^Bearer ([a-f0-9]{64})$/)
    const owner = auth && check(hash(auth[1]), ownerHash)
    const endpoint = u.pathname
    if (!['/api/pair', '/api/revoke', '/api/session', '/api/plan', '/api/push'].includes(endpoint))
      return json({ error: 'NOT_FOUND' }, 404)
    const limit = endpoint === '/api/plan' ? 1804096 : endpoint === '/api/push' ? 6000 : 1024
    if (Number(request.headers.get('content-length')) > limit) return json({ error: 'TOO_LARGE' }, 413)
    const now = Date.now()
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return json({ error: 'BAD_REQUEST' }, 400)
    let user = 'shixu-' + hash(ownerHash).slice(0, 24)
    if (endpoint === '/api/pair' || endpoint === '/api/revoke') {
      if (!owner) return denied()
      const previous = await read(store, 'devices')
      const pair = endpoint === '/api/pair'
      const sessions = pair ? (previous?.data.sessions || []).filter((s) => s.until > now) : []
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      const code = Array.from({ length: 12 }, () => abc[randomInt(abc.length)]).join('')
      const state = { sessions, challenge: pair ? hash(code) : '', expires: pair ? now + 300000 : 0 }
      const result = await store.setJSON('devices', state, conditional(previous))
      return result.modified ? json(pair ? { code } : { ok: true }) : json({ error: 'RETRY' }, 409)
    }
    const ticket = (request.headers.get('cookie') || '').match(
      /(?:^|;\s*)__Host-shixu=(m?[a-f0-9]{64})(?:;|$)/,
    )?.[1]
    const isTeam = endpoint === '/api/plan' && Object.hasOwn(body, 'team')
    let primary = !!owner
    let planKey = 'plans'
    if (!owner && endpoint === '/api/session' && body.code) {
      const code = String(body.code).toUpperCase().replace(/[\s-]/g, '')
      if (/^[A-Z2-9]{16}$/.test(code)) return collaborate(store, false, ticket, null, code)
      if (!/^[A-Z2-9]{12}$/.test(code)) return denied()
      const row = await read(store, 'devices')
      if (!row || row.data.expires <= now || !check(hash(code), row.data.challenge)) return denied()
      const token = randomBytes(32).toString('hex')
      const sessions = row.data.sessions.filter((s) => s.until > now).slice(-7)
      sessions.push({ digest: hash(token), until: now + period * 1000 })
      const changed = await store.setJSON(
        'devices',
        { sessions, challenge: '', expires: 0 },
        conditional(row),
      )
      if (!changed.modified) return denied()
      return json({ ok: true, user }, 200, cookieFor(token))
    }
    if (!primary && ticket?.length === 64) {
      const row = await read(store, 'devices')
      primary = !!row?.data.sessions.some((s) => s.until > now && check(s.digest, hash(ticket)))
    }
    if (isTeam) return collaborate(store, primary, ticket, body.team)
    if (!primary) {
      if (!ticket?.startsWith('m')) return denied()
      const dir = await read(store, directory)
      const actor = dir && identify(dir.data, ticket, now)
      if (!actor) return denied()
      user = account(actor)
      planKey = 'private-' + actor
    }
    if (endpoint === '/api/push') {
      if (!ticket || owner) return denied()
      try {
        return json(await pushSettings(store, { sid: hash(ticket), plan: planKey }, body, now))
      } catch (e) {
        const code = new Map([
          ['INVALID', 400],
          ['LIMIT', 429],
          ['RETRY', 409],
          ['TOO_FAST', 429],
          ['EXPIRED', 410],
        ]).get(e.message)
        if (code) return json({ error: e.message }, code)
        return json({ error: 'UNAVAILABLE' }, 503)
      }
    }
    if (endpoint === '/api/session') return json({ ok: true, user })
    if (body.user && user !== body.user) return json({ error: 'ACCOUNT_CHANGED' }, 403)
    if (endpoint === '/api/plan' && Object.hasOwn(body, 'annual')) {
      try {
        const result = await annual(store, planKey, body.annual, now)
        const status = {
          FORBIDDEN: 403,
          AI_DISABLED: 503,
          AI_FAILED: 502,
          AI_LIMIT: 429,
          AI_BUSY: 409,
          NOT_READY: 400,
          NO_DATA: 404,
        }
        return json(result, result.error ? status[result.error] : 200)
      } catch {
        return json({ error: 'AI_FAILED' }, 503)
      }
    }
    if (!Number.isSafeInteger(body.rev) || body.rev < -1) return json({ error: 'BAD_REQUEST' }, 400)
    // Keep unchanged polls small and conditional writes race-safe.
    const meta = await store.getMetadata(planKey, { consistency: 'strong' })
    const rev = meta ? Number(meta.metadata?.revision) : 0
    const at = meta ? Number(meta.metadata?.savedAt) : 0
    if (!Number.isSafeInteger(rev) || !Number.isFinite(at)) return json({ error: 'UNAVAILABLE' }, 503)
    if (!('data' in body)) {
      if (!meta || body.rev === rev) return json({ user, rev, at })
      const current = await read(store, planKey)
      if (!current || !validData(current.data.data)) return json({ error: 'INVALID_DATA' }, 503)
      return json({ user, ...current.data })
    }
    if (body.user !== user || !validData(body.data)) return json({ error: 'INVALID_DATA' }, 400)
    if (body.rev !== rev) return json({ user, rev, at, conflict: true }, 409)
    const snapshot = { data: body.data, rev: rev + 1, at: now }
    const encoded = JSON.stringify(snapshot)
    if (Buffer.byteLength(encoded) > 1800000) return json({ error: 'TOO_LARGE' }, 413)
    const result = await store.set(planKey, encoded, {
      ...conditional(meta),
      metadata: { revision: snapshot.rev, savedAt: now },
    })
    if (!result.modified) return json({ user, rev, at, conflict: true }, 409)
    return json({ user, rev: snapshot.rev, at: now })
  }
}
