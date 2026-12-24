import { empty, bridge, native } from './io'
import { hosted, record, personalSite, browserUser } from './device'
import { validData } from './model'
import { mergePlans } from './merge'
import type { Data } from './types'

type Head = { user: string; rev: number; at: number; data: Data }
type Result = { rev: number; user: string; at: number; data?: Data; conflict?: boolean; error?: string }
type Conflict = { cloud: Head; local: Data; details: string[]; favorLocal: Data; favorCloud: Data }
const captions = {
  local: '云同步',
  connecting: '连接中',
  busy: '同步中',
  pending: '待同步',
  ready: '已同步',
  offline: '离线',
  login: '请登录',
  problem: '同步异常',
  conflict: '有冲突',
}
type Phase = keyof typeof captions
export type Status = {
  phase: Phase
  label: string
  detail: string
  at: number
  linked: boolean
  conflict?: Conflict
}
const same = (a: Data, b: Data) => a === b || JSON.stringify(a) === JSON.stringify(b)

async function metadata(value?: string): Promise<string> {
  if (bridge) return value === undefined ? native('cloudStateGet') : native('cloudStateSet', value)
  if (hosted) return record('head', value)
  return ''
}
async function request(query: object): Promise<Result> {
  const raw = JSON.stringify(query)
  let result: Result
  if (bridge) {
    result = JSON.parse(await native('cloudFetch', raw))
  } else {
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), 15000)
    try {
      const response = await fetch('/api/plan', {
        method: 'POST',
        mode: 'same-origin',
        referrerPolicy: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json', 'X-Shixu-Client': 'planner' },
        body: raw,
        signal: stop.signal,
      })
      if (response.type === 'opaqueredirect' || response.status === 401 || response.redirected)
        throw Error('AUTH_REQUIRED')
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error(response.status >= 500 ? 'UNAVAILABLE' : 'AUTH_REQUIRED')
      result = await response.json()
    } finally {
      clearTimeout(timer)
    }
  }
  if (result.error) throw Error(result.error)
  if (
    !result.user ||
    typeof result.user !== 'string' ||
    !Number.isSafeInteger(result.rev) ||
    result.rev < 0 ||
    !Number.isFinite(result.at) ||
    (result.data && !validData(result.data))
  )
    throw Error('INVALID_DATA')
  return result
}

// Serialize pull / merge / conditional push. Only acknowledged versions
// advance the baseline. A new local edit during a request stays pending.
export class PlanSync {
  private head?: Head
  private conflict?: Conflict
  private running = false
  private paused = false
  private blocked = false
  private clock = 0
  private epoch = 0
  private failures = 0
  private cooldown = 0
  private initialized = false
  private pendingWrite = false
  private connecting = false
  private status: Phase = 'local'
  private current: Data
  constructor(
    initial: Data,
    private update: (s: Status) => void,
    private apply: (data: Data) => Promise<void>,
    private editing: () => boolean,
  ) {
    this.current = initial
  }
  private publish(phase: Phase, detail = '') {
    if (phase === this.status && phase === 'ready' && this.head?.at === this.lastAt) return
    this.lastAt = this.head?.at || 0
    this.status = phase
    this.update({
      phase,
      label: captions[phase],
      detail,
      at: this.lastAt,
      linked: !!this.head || hosted,
      conflict: this.conflict,
    })
  }
  private lastAt = 0
  private lastActivity = Date.now()
  private active = () => {
    this.lastActivity = Date.now()
  }
  private again = (delay = 250) => {
    clearTimeout(this.clock)
    if (this.paused || this.blocked || !this.initialized || this.conflict || (!hosted && !this.head))
      return
    this.clock = window.setTimeout(() => this.tick(), delay)
  }
  private resume = () => {
    if (document.visibilityState === 'hidden') return
    this.cooldown = 0
    this.active()
    this.again(5)
  }
  private offline = () => {
    if (!this.conflict && !this.blocked && (this.head || hosted))
      this.publish('offline', '本机保留修改，联网后自动补传。')
  }
  async start() {
    try {
      const text = await metadata()
      if (text) {
        const h = JSON.parse(text)
        if (
          !validData(h.data) ||
          !Number.isSafeInteger(h.rev) ||
          h.rev < 0 ||
          !h.user ||
          !Number.isFinite(h.at)
        )
          throw Error('INVALID_DATA')
        this.head = h
      }
      this.initialized = true
      if (this.head || hosted) {
        this.publish('busy')
        this.again(5)
      }
      window.addEventListener('pointerdown', this.active)
      window.addEventListener('online', this.resume)
      window.addEventListener('focus', this.resume)
      window.addEventListener('pageshow', this.resume)
      window.addEventListener('offline', this.offline)
      document.addEventListener('visibilitychange', this.resume)
    } catch {
      this.blocked = true
      this.publish('problem', '同步记录无法读取，未改动云端。请先导出本机备份。')
    }
  }
  stop() {
    ++this.epoch
    this.paused = true
    clearTimeout(this.clock)
    window.removeEventListener('pointerdown', this.active)
    window.removeEventListener('online', this.resume)
    window.removeEventListener('focus', this.resume)
    window.removeEventListener('pageshow', this.resume)
    window.removeEventListener('offline', this.offline)
    document.removeEventListener('visibilitychange', this.resume)
  }
  changed(d: Data) {
    this.active()
    this.current = d
    this.pendingWrite = true
    if (this.conflict) this.conflict = undefined
    if ((this.head || hosted) && !this.blocked) this.publish('pending')
  }
  saved(d: Data) {
    if (d !== this.current) return
    this.pendingWrite = false
    this.again(90)
  }
  private async remember(h: Head) {
    try {
      await metadata(JSON.stringify(h))
    } catch {
      throw Error('INVALID_DATA')
    }
    this.head = h
  }
  private failure(error: unknown) {
    const msg = String(error)
    if (/AUTH_REQUIRED|ACCOUNT_CHANGED/.test(msg)) {
      this.blocked = true
      this.publish(
        'login',
        msg.includes('ACCOUNT_CHANGED')
          ? '登录账号与这台设备的记录不一致，已停止同步。'
          : '登录已失效。本机的修改会保留，请重新连接。',
      )
    } else if (/TOO_LARGE|INVALID_DATA|QuotaExceeded|BAD_REQUEST|FORBIDDEN/.test(msg)) {
      this.blocked = true
      this.publish(
        'problem',
        msg.includes('TOO_LARGE')
          ? '计划数据超过本版 1.8 MB 同步上限，请导出备份。'
          : '同步校验未通过，已暂停更新。请先导出备份。',
      )
    } else {
      this.failures++
      this.cooldown = Date.now() + Math.min(60000, 2500 * Math.pow(2, Math.min(this.failures, 5)))
      this.publish('offline', '暂时无法连接云端。修改保存在本机，连接恢复后重试。')
    }
  }
  async connect() {
    if (this.connecting || this.running || !this.initialized) return
    this.connecting = true
    this.blocked = false
    this.publish('connecting')
    try {
      if (bridge) await native('cloudLogin')
      this.connecting = false
      await this.tick(true)
    } catch (e) {
      if (!this.head && bridge) this.publish('local', '尚未连接。可以重试或通过浏览器打开同步版。')
      else this.failure(e)
    } finally {
      this.connecting = false
    }
  }
  async disconnect() {
    if (this.connecting || this.running || this.pendingWrite) return false
    this.blocked = true
    clearTimeout(this.clock)
    try {
      await native('cloudDisconnect')
      await metadata('')
      this.head = undefined
      this.conflict = undefined
      this.publish('local', '已在本机断开，云端数据保留。')
      return true
    } catch {
      this.publish('problem', '断开失败，请重试。')
      return false
    }
  }
  async resolve(which: 'local' | 'cloud') {
    const c = this.conflict
    if (!c || c.local !== this.current || this.running) return
    this.conflict = undefined
    const next = which === 'cloud' ? c.favorCloud : c.favorLocal
    this.running = true
    try {
      await this.apply(next)
      await this.remember(c.cloud)
    } catch (e) {
      this.failure(e)
    } finally {
      this.running = false
    }
    this.again(120)
  }
  refresh() {
    this.blocked = false
    this.cooldown = 0
    this.active()
    this.again(5)
  }
  private async tick(force = false) {
    if (this.paused || this.running || this.connecting || this.conflict || this.blocked) return
    const hidden = document.visibilityState === 'hidden'
    if (
      !force &&
      ((hidden && this.head && same(this.current, this.head.data)) ||
        this.pendingWrite ||
        this.editing() ||
        Date.now() < this.cooldown)
    ) {
      this.again(hidden ? 9000 : 850)
      return
    }
    const epoch = this.epoch
    this.running = true
    try {
      const before = this.head
      if (bridge && !force) await native('cloudCheck')
      const result = await request({
        rev: before?.rev ?? -1,
        user: before?.user || browserUser || undefined,
      })
      if (this.epoch !== epoch) return
      if (before && before.user !== result.user) throw Error('ACCOUNT_CHANGED')
      if (before && result.rev < before.rev) throw Error('INVALID_DATA')
      if (result.rev > 0 && before?.rev !== result.rev && !result.data) throw Error('INVALID_DATA')
      const base = before?.data ?? empty()
      const remote = result.data ?? base
      const head: Head = { data: remote, user: result.user, rev: result.rev, at: result.at }
      if (this.editing() || this.pendingWrite) {
        if (!before && force) await this.remember({ user: result.user, rev: 0, at: 0, data: empty() })
        return
      }
      const local = this.current
      const merged = same(local, base)
        ? { data: remote, conflicts: [] }
        : same(remote, base)
          ? { data: local, conflicts: [] }
          : mergePlans(base, local, remote)
      if (merged.conflicts.length) {
        this.conflict = {
          cloud: head,
          local,
          details: merged.conflicts,
          favorLocal: merged.data,
          favorCloud: mergePlans(base, remote, local).data,
        }
        this.publish('conflict', '同一项有两种修改。选择如何处理后继续同步。')
        return
      }
      // Apply any new information before advancing the baseline. The data
      // file / IDB request is enqueued first, even on a fast app termination.
      if (!same(merged.data, local)) await this.apply(merged.data)
      if (!before || before.rev !== head.rev) await this.remember(head)
      if (this.epoch !== epoch || this.pendingWrite || this.editing()) return
      const outbound = this.current
      if (!same(outbound, remote)) {
        if (!validData(outbound)) throw Error('INVALID_DATA')
        this.publish('busy')
        const ack = await request({ user: head.user, rev: head.rev, data: outbound })
        if (this.epoch !== epoch) return
        if (ack.user !== head.user) throw Error('ACCOUNT_CHANGED')
        if (ack.conflict) {
          this.publish('pending')
          return
        }
        if (ack.rev !== head.rev + 1) throw Error('INVALID_DATA')
        await this.remember({ data: outbound, user: ack.user, rev: ack.rev, at: ack.at })
      }
      this.failures = 0
      this.cooldown = 0
      this.publish(this.head && same(this.current, this.head.data) ? 'ready' : 'pending')
    } catch (e) {
      this.failure(e)
    } finally {
      this.running = false
      const pending = !this.head || !same(this.head.data, this.current) || this.status === 'pending'
      this.again(
        this.failures
          ? 5000
          : pending
            ? 150
            : personalSite
              ? Date.now() - this.lastActivity > 120000
                ? 30000
                : 4000
              : 2750,
      )
    }
  }
}

export async function fetchAnnual(year: number) {
  const body = JSON.stringify({ annual: { year, consent: true } })
  return bridge
    ? JSON.parse(await native('cloudFetch', body))
    : await (
        await fetch('/api/plan', {
          method: 'POST',
          credentials: 'same-origin',
          mode: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', 'X-Shixu-Client': 'planner' },
          body,
          signal: AbortSignal.timeout(23000),
        })
      ).json()
}
