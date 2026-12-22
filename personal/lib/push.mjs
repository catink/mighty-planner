import { createHash, randomUUID } from 'node:crypto'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { siteHost } from './site.mjs'
import { reminderMillis } from './model.mjs'

const registry = 'push-subscriptions-v1',
  identity = 'push-vapid-v1'
const zone = 'Asia/Shanghai',
  grace = 15 * 60000
const digest = (v) => createHash('sha256').update(v).digest('hex')
const read = (store, key) => store.getWithMetadata(key, { type: 'json', consistency: 'strong' })
const get = async (store, key) => (await read(store, key))?.data
function guard(row) {
  if (!row) return { onlyIfNew: true }
  if (!row.etag) throw Error('RETRY')
  return { onlyIfMatch: row.etag }
}
async function credentials(store) {
  let keys = await get(store, identity)
  if (!keys) {
    const generated = generateVAPIDKeys()
    const result = await store.setJSON(identity, generated, { onlyIfNew: true })
    keys = result.modified ? generated : await get(store, identity)
  }
  if (!keys?.privateKey || !keys.publicKey) throw Error('UNAVAILABLE')
  return {
    subject: 'https://' + siteHost + '/',
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
  }
}
// The browser never supplies a general-purpose callback URL. Accept documented
// push providers only. The web-push client sends HTTPS POSTs without redirects.
function subscription(input) {
  const raw = input?.endpoint
  if (typeof raw !== 'string' || raw.length > 2500) return
  let u
  try {
    u = new URL(raw)
  } catch {
    return
  }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || u.pathname.length < 3)
    return
  if (!(
    /^(?:[a-z0-9-]+\.)*push\.apple\.com$/.test(u.hostname) ||
    (u.hostname === 'fcm.googleapis.com' && /^\/(?:fcm|wp)\//.test(u.pathname)) ||
    /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/.test(u.hostname) ||
    /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/.test(u.hostname)
  ))
    return
  const { p256dh, auth } = input.keys || {}
  if (![p256dh, auth].every((k) => typeof k === 'string' && /^[A-Za-z0-9_-]{20,90}={0,2}$/.test(k)))
    return
  const point = Buffer.from(p256dh, 'base64url')
  if (point.length !== 65 || point[0] !== 4 || Buffer.from(auth, 'base64url').length !== 16) return
  return { endpoint: u.href, keys: { p256dh, auth } }
}
async function change(store, fn) {
  for (let n = 0; n < 5; n++) {
    const row = await read(store, registry)
    const list = row?.data ?? []
    const result = fn(list)
    if (!result) return false
    if ((await store.setJSON(registry, list, guard(row))).modified) return result
  }
  throw Error('RETRY')
}
function remove(list, predicate) {
  for (let i = list.length - 1; i >= 0; i--) if (predicate(list[i])) list.splice(i, 1)
}
function current(d, session) {
  return d.sid === session.sid && d.plan === session.plan
}
async function forget(store, item) {
  await change(store, (list) => {
    const before = list.length
    remove(list, (d) => d.id === item.id)
    return list.length !== before
  })
}
async function deliver(keys, item, tag, send) {
  const payload = JSON.stringify({
    title: '无敌计划大王',
    body: tag === 'wudi-test' ? '测试通知已送达。' : '有计划到提醒时间了，打开应用查看。',
    tag,
  })
  return send(item.sub, payload, {
    vapidDetails: keys,
    TTL: tag === 'wudi-test' ? 90 : 900,
    urgency: 'high',
    timeout: 6000,
    topic: tag.slice(-32),
  })
}
const expired = (e) => [404, 410].includes(e?.statusCode)
export async function pushSettings(store, session, body, now = Date.now(), send = sendNotification) {
  const match = (d) => current(d, session)
  if (body.op === 'config') {
    const keys = await credentials(store)
    const list = (await get(store, registry)) ?? []
    const entry = list.find(match)
    return {
      enabled: !!entry,
      zone,
      publicKey: keys.publicKey,
      ...(typeof body.endpoint === 'string'
        ? { matches: !!entry && entry.sub.endpoint === body.endpoint }
        : {}),
    }
  }
  if (body.op === 'unsubscribe') {
    await change(store, (list) => {
      const before = list.length
      remove(list, match)
      return list.length !== before
    })
    return { ok: true }
  }
  if (body.op === 'subscribe') {
    const sub = subscription(body.subscription)
    if (!sub || body.zone !== zone) throw Error('INVALID')
    await credentials(store)
    await change(store, (list) => {
      const prior = list.find(match)
      remove(list, (d) => match(d) || d.sub.endpoint === sub.endpoint)
      if (list.length >= 128) throw Error('LIMIT')
      list.push({
        ...session,
        sub,
        id: randomUUID(),
        since: prior?.since ?? now,
        lastTest: prior?.lastTest ?? 0,
        seen: prior?.seen ?? {},
      })
      return true
    })
    return { ok: true }
  }
  if (body.op === 'test') {
    const keys = await credentials(store)
    const item = await change(store, (list) => {
      const device = list.find(match)
      if (!device) throw Error('EXPIRED')
      if (device.lastTest && device.lastTest > now - 20000) throw Error('TOO_FAST')
      device.lastTest = now
      return device
    })
    try {
      await deliver(keys, item, 'wudi-test', send)
    } catch (e) {
      if (expired(e)) {
        await forget(store, item)
        throw Error('EXPIRED')
      }
      throw Error('UNAVAILABLE')
    }
    return { ok: true }
  }
  throw Error('INVALID')
}
// Read the current private snapshot, never an exported copy of the task list.
// No message contains a title, person, team name, access secret or destination URL.
function readyItems(item, plan, now) {
  const result = []
  for (const task of plan?.data?.tasks || []) {
    if (!task.remind || task.done || task.deleted) continue
    const at = reminderMillis(task.remind)
    if (!Number.isFinite(at) || at > now || at < item.since || now - at > grace) continue
    const id = digest(JSON.stringify([task.id, task.remind])).slice(0, 32)
    if (!item.seen[id]) result.push({ id, at })
  }
  return result
}
async function isValid(store, item, now, cache) {
  const primary = item.plan === 'plans'
  const key = primary ? 'devices' : 'collaboration-v1'
  if (!cache.has(key)) cache.set(key, get(store, key))
  const state = await cache.get(key)
  return !!state?.sessions?.some(
    (s) => s.until > now && s.digest === item.sid && (primary || 'private-' + s.actor === item.plan),
  )
}
export async function dispatchReminders(store, now = Date.now(), send = sendNotification) {
  const devices = (await get(store, registry)) ?? []
  const stats = { devices: devices.length, sent: 0, expired: 0, failed: 0 }
  if (!devices.length) return stats
  const lookups = new Map()
  const plans = new Map()
  let keyPromise
  async function dispatch(item) {
    if (!(await isValid(store, item, now, lookups))) {
      await forget(store, item)
      stats.expired++
      return
    }
    if (!plans.has(item.plan)) plans.set(item.plan, get(store, item.plan))
    const plan = await plans.get(item.plan)
    const due = readyItems(item, plan, now)
    if (!due.length) return
    const keys = await (keyPromise ??= credentials(store))
    // A single notification per device and batch. A competing or duplicate
    // scheduled invocation must claim the same reminders conditionally.
    const claimed = await change(store, (list) => {
      const live = list.find((d) => d.id === item.id)
      if (!live) return false
      const eligible = due.filter((x) => !live.seen[x.id])
      if (!eligible.length) return false
      for (const [id, at] of Object.entries(live.seen)) if (now - at > grace) delete live.seen[id]
      for (const { id, at } of eligible) live.seen[id] = at
      return eligible
    })
    if (!claimed) return
    try {
      if (!(await isValid(store, item, now, new Map()))) {
        await forget(store, item)
        stats.expired++
        return
      }
      const latest = await get(store, item.plan)
      const valid = new Set(readyItems(item, latest, now).map((x) => x.id))
      const batch = claimed.filter((x) => valid.has(x.id))
      if (!batch.length) return
      await deliver(
        keys,
        item,
        'wudi-' +
          digest(
            batch
              .map((x) => x.id)
              .sort()
              .join(),
          ).slice(0, 32),
        send,
      )
      stats.sent++
    } catch (e) {
      if (expired(e)) {
        await forget(store, item)
        stats.expired++
        return
      }
      stats.failed++
      // A temporary delivery problem gets another opportunity next minute.
      await change(store, (list) => {
        const live = list.find((d) => d.id === item.id)
        if (!live) return false
        for (const { id } of claimed) delete live.seen[id]
        return true
      })
    }
  }
  let cursor = 0
  async function worker() {
    while (cursor < devices.length) {
      const item = devices[cursor++]
      try {
        await dispatch(item)
      } catch {
        stats.failed++
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, devices.length) }, worker))
  return stats
}
