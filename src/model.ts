import { beijingDay } from './beijing'
export { reminderMillis } from './beijing'
import type { Data, Slot, Span, Task } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
const dayMs = 86_400_000

// Day boundaries and recurring reminders use Beijing civil time on every device.
export function iso(d: Date): string {
  return beijingDay(d.getTime())
}
export const today = () => beijingDay()

// UTC is used only as a day counter: DST transitions must not change day offsets.
function asDate(date: string) {
  return new Date(date + 'T00:00:00Z')
}
function asDay(d: Date) {
  return Number.isFinite(+d) ? d.toISOString().split('T')[0] : ''
}
function isDay(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    !value.startsWith('0000') &&
    asDay(asDate(value)) === value
  )
}
export function addDays(date: string, n: number): string {
  return asDay(new Date(+asDate(date) + n * dayMs))
}
function monthEnd(date: string) {
  const d = asDate(date)
  d.setUTCMonth(d.getUTCMonth() + 1, 0)
  return asDay(d)
}
export function addMonths(date: string, n: number): string {
  const d = asDate(date)
  const day = d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth() + n, 1)
  d.setUTCDate(Math.min(day, Number(monthEnd(asDay(d)).slice(-2))))
  return asDay(d)
}

export function bounds(span: Span, date: string, end = ''): [string, string] {
  if (!date || span === 'inbox') return ['', '']
  switch (span) {
    case 'day':
      return [date, date]
    case 'week': {
      const start = addDays(date, -(asDate(date).getUTCDay() + 6) % 7)
      return [start, addDays(start, 6)]
    }
    case 'month':
      return [date.slice(0, 8) + '01', monthEnd(date)]
    case 'quarter': {
      const first = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1
      const start = date.slice(0, 5) + pad(first) + '-01'
      return [start, monthEnd(addMonths(start, 2))]
    }
    case 'year':
      return [date.slice(0, 5) + '01-01', date.slice(0, 5) + '12-31']
    case 'range':
      return [date, end || date]
  }
}
// Compare the actual planning period, not the reminder's own day. A reminder
// may have been deliberately scheduled before the plan starts.
type PlanPeriod = Pick<Task, 'span' | 'date' | 'end'>
export function samePlanPeriod(a: PlanPeriod, b: PlanPeriod): boolean {
  if (a.span !== b.span) return false
  if (a.date === b.date && a.end === b.end) return true
  const [from, to] = bounds(a.span, a.date, a.end)
  const [nextFrom, nextTo] = bounds(b.span, b.date, b.end)
  return from === nextFrom && to === nextTo
}

export function periodLabel(span: Span, date: string, end = ''): string {
  const [a, b] = bounds(span, date, end)
  if (!a) return '收件箱'
  const [y, m, d] = a.split('-').map(Number)
  if (span === 'year') return y + '年'
  if (span === 'quarter') return y + '年 第' + Math.ceil(m / 3) + '季度'
  if (span === 'month') return y + '年' + m + '月'
  const left = y + '年' + m + '月' + d + '日'
  if (a === b) return left
  const [ey, em, ed] = b.split('-').map(Number)
  return left + ' – ' + (ey === y ? '' : ey + '年') + (ey === y && em === m ? '' : em + '月') + ed + '日'
}
export function slotFor(time: string): Slot {
  if (!time) return 'any'
  const hour = Number(time.split(':')[0])
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
}

export function newTask(initial: Partial<Task> = {}): Task {
  const now = Date.now()
  const date = initial.date ?? (initial.span === 'inbox' ? '' : today())
  return {
    id: initial.id ?? crypto.randomUUID(),
    title: '',
    notes: '',
    list: '',
    tags: [],
    priority: 0,
    starred: false,
    span: 'day',
    date,
    end: initial.span === 'range' ? date : '',
    slot: slotFor(initial.time || ''),
    time: '',
    duration: 0,
    deadline: '',
    remind: '',
    repeat: 'none',
    parent: '',
    order: now,
    created: now,
    done: 0,
    deleted: 0,
    nextId: '',
    anchor: '',
    ...initial,
  }
}

const ranks = { day: 0, week: 1, month: 2, quarter: 3, year: 4 }
export function inPeriod(task: Task, span: Span, date: string, end = ''): boolean {
  if (task.deleted) return false
  if (span === 'inbox' || task.span === 'inbox') return task.span === span
  if (span !== 'range' && task.span !== 'range' && ranks[task.span] > ranks[span]) return false
  const [start, stop] = bounds(span, date, end)
  const [a, b] = bounds(task.span, task.date, task.end)
  return !!a && !!start && a <= stop && b >= start
}

// Build a forest once for each operation. Iterative walks also work for deeply nested imports.
function families(tasks: Task[]) {
  const children = new Map<string, Task[]>()
  for (const task of tasks) {
    if (!task.parent || task.deleted) continue
    const group = children.get(task.parent) || []
    group.push(task)
    children.set(task.parent, group)
  }
  return children
}
export function descendants(tasks: Task[], id: string): Task[] {
  const children = families(tasks)
  const result: Task[] = []
  const queue = [id]
  const visited = new Set(queue)
  for (const current of queue) {
    for (const child of children.get(current) || []) {
      if (visited.has(child.id)) continue
      visited.add(child.id)
      queue.push(child.id)
      result.push(child)
    }
  }
  return result
}
export function progress(tasks: Task[], id: string): { done: number; total: number } {
  const root = tasks.find((t) => t.id === id && !t.deleted)
  if (!root) return { done: 0, total: 0 }
  const subtree = [root, ...descendants(tasks, id)]
  const parents = new Set(subtree.map((t) => t.parent))
  const leaves = subtree.filter((t) => !parents.has(t.id))
  return { done: leaves.filter((t) => t.done).length, total: leaves.length }
}

export function reconcile(tasks: Task[]): Task[] {
  const children = families(tasks)
  const updates = new Map<string, number>()
  const active = new Map(tasks.filter((t) => !t.deleted).map((t) => [t.id, t]))
  const queue = [...active.values()].filter((t) => !t.parent || !active.has(t.parent))
  for (const t of queue) {
    for (const child of children.get(t.id) || []) queue.push(child)
  }
  // Parents follow the last completed child, or reopen if any child is still pending.
  for (const t of queue.reverse()) {
    const group = children.get(t.id)
    if (!group) continue
    let last = 0
    for (const child of group) {
      const stamp = updates.get(child.id) ?? child.done
      if (!stamp) {
        last = 0
        break
      }
      last = Math.max(last, stamp)
    }
    if (t.done !== last) updates.set(t.id, last)
  }
  return tasks.map((t) => (updates.has(t.id) ? { ...t, done: updates.get(t.id)! } : t))
}

function nextOccurrence(t: Task, now: number): Task | undefined {
  if (t.span === 'inbox' || !t.date || t.repeat === 'none') return
  const anchor = t.anchor || t.date
  let date: string
  switch (t.repeat) {
    case 'daily':
      date = addDays(t.date, 1)
      break
    case 'weekdays': {
      const day = asDate(t.date).getUTCDay()
      date = addDays(t.date, day === 5 ? 3 : day === 6 ? 2 : 1)
      break
    }
    case 'weekly':
      date = addDays(t.date, 7)
      break
    case 'biweekly':
      date = addDays(t.date, 14)
      break
    default: {
      const months = { monthly: 1, quarterly: 3, yearly: 12 }[t.repeat]
      const first = addMonths(t.date.slice(0, 8) + '01', months)
      const last = monthEnd(first)
      const sameDay = first.slice(0, 8) + anchor.slice(8)
      date = anchor === monthEnd(anchor) || sameDay > last ? last : sameDay
    }
  }
  if (!isDay(date)) return
  const days = (+asDate(date) - +asDate(t.date)) / dayMs
  const shift = (s: string) => {
    if (!s) return ''
    const shifted = addDays(s.slice(0, 10), days)
    return isDay(shifted) ? shifted + s.slice(10) : ''
  }
  return newTask({
    ...t,
    id: crypto.randomUUID(),
    date,
    anchor,
    done: 0,
    created: now,
    order: now,
    nextId: '',
    end: shift(t.end),
    deadline: shift(t.deadline),
    remind: shift(t.remind),
  })
}

export function toggleDone(tasks: Task[], id: string, now = Date.now()): Task[] {
  const target = tasks.find((t) => t.id === id && !t.deleted)
  if (!target) return tasks
  const affected = new Set([id, ...descendants(tasks, id).map((t) => t.id)])
  const active = new Map(tasks.filter((t) => !t.deleted).map((t) => [t.id, t]))
  const parents = new Set([...active.values()].map((t) => t.parent))
  const next: Task[] = []
  const updated = tasks.map((t) => {
    if (!affected.has(t.id) || !!t.done !== !!target.done) return t
    if (target.done) return { ...t, done: 0 }
    const generated = !t.nextId && !parents.has(t.id) ? nextOccurrence(t, now) : undefined
    if (generated) {
      // A recurrence in a new week must not hold the previous week's goal open.
      // Walk up to the closest enclosing period; never create a new goal implicitly.
      let ancestor = active.get(t.parent)
      const seen = new Set<string>()
      while (ancestor && !seen.has(ancestor.id)) {
        seen.add(ancestor.id)
        const [start, end] = bounds(ancestor.span, ancestor.date, ancestor.end)
        if (start && start <= generated.date && generated.date <= end) break
        ancestor = active.get(ancestor.parent)
      }
      generated.parent = ancestor?.id || ''
      next.push(generated)
    }
    return { ...t, done: now, nextId: generated?.id || t.nextId }
  })
  return reconcile([...updated, ...next])
}

const relativeDays: Record<string, number> = {
  今天: 0,
  今日: 0,
  今早: 0,
  今晚: 0,
  明天: 1,
  明日: 1,
  明早: 1,
  明晚: 1,
  后天: 2,
  大后天: 3,
}
const dayParts: Record<string, Slot> = {
  凌晨: 'morning',
  早晨: 'morning',
  早上: 'morning',
  上午: 'morning',
  中午: 'afternoon',
  下午: 'afternoon',
  傍晚: 'evening',
  晚上: 'evening',
  夜间: 'evening',
}

function quickDate(word: string, base: string): Partial<Task> {
  if (isDay(word)) return { span: 'day', date: word }
  const days = relativeDays[word]
  if (days !== undefined) {
    const hint = word.endsWith('早') ? 'morning' : word.endsWith('晚') ? 'evening' : undefined
    return { span: 'day', date: addDays(base, days), ...(hint ? { slot: hint } : {}) }
  }
  if (/周|星期/.test(word)) {
    const start = bounds('week', base)[0]
    const offset = '一二三四五六日'.indexOf(word.slice(-1).replace('天', '日'))
    const nextWeek = word.startsWith('下')
    if (offset < 0) return { span: 'week', date: addDays(start, nextWeek ? 7 : 0) }
    let day = addDays(start, offset + (nextWeek ? 7 : 0))
    if (/^(周|星期)/.test(word) && day < base) day = addDays(day, 7)
    return { span: 'day', date: day }
  }
  const span = word.includes('月') ? 'month' : word.includes('季') ? 'quarter' : 'year'
  const step =
    word.startsWith('下') || word.startsWith('明') ? { month: 1, quarter: 3, year: 12 }[span] : 0
  return { span, date: addMonths(bounds(span, base)[0], step) }
}

function parseClock(raw: string, hint: Slot | undefined) {
  const [hh, mm] = raw.split(/[点:：]/)
  const hour = /^\d+$/.test(hh)
    ? Number(hh)
    : hh.startsWith('十')
      ? 10 + '十一二'.indexOf(hh.slice(-1))
      : '零一二三四五六七八九'.indexOf(hh.replace('两', '二'))
  const minute = mm === '半' ? 30 : Number(mm.replace('分', ''))
  if (hour < 0 || hour >= 24 || minute < 0 || minute >= 60) return ''
  let adjusted = hour
  if (hint === 'morning' && hour === 12) adjusted = 0
  if (hint === 'afternoon' && hour < 12) adjusted += 12
  if (hint === 'evening' && hour <= 12) adjusted = (hour + 12) % 24
  return pad(adjusted) + ':' + pad(minute)
}

/** Dates and times must start a phrase. Do not strip e.g. the “明天” in “确认明天的安排”. */
export function parseQuick(text: string, base = today()): Partial<Task> {
  const result: Partial<Task> = {}
  const tags = new Set<string>()
  let title = text
    .trim()
    .replace(/(^|\s)[#＃]([^\s#＃!！,，]+)/g, (_raw, _space, tag) => {
      tags.add(tag)
      return ' '
    })
    .replace(
      /(^|\s)([!！])([123高中低]|紧急|重要|[!！]{1,2})?(?=\s|$)/g,
      (_raw, _space, _bang, token) => {
        result.priority =
          token === '低' || token === '1'
            ? 1
            : token === '中' || token === '2' || token === '!' || token === '！'
              ? 2
              : 3
        return ' '
      },
    )
  if (tags.size) result.tags = [...tags]
  title = title.replace(
    /(^|\s)(\d{1,4}(?:\.\d{1,2})?)\s*(小时|分钟|min|h|m)(?=\s|$)/i,
    (raw, _space, amount, unit) => {
      const minutes = Math.round(Number(amount) * (/^(小时|h)$/i.test(unit) ? 60 : 1))
      if (!minutes) return raw
      result.duration = minutes
      return ' '
    },
  )
  // Adjacent date + daypart + clock form a single prefix, e.g. 下周五下午三点半.
  const date =
    /(^|\s)(\d{4}-\d{2}-\d{2}|今天|今日|今早|今晚|明天|明日|明早|明晚|大后天|后天|(?:本|这|下)?(?:周|星期)[一二三四五六日天]|(?:本|这|下)周|(?:本|这个?|下个?)月|(?:本|这个?|下个?)季度|今年|本年|明年)(?!的|度|报|刊|期)/
  title = title.replace(date, (raw, _space, word) => {
    if (/^\d/.test(word) && !isDay(word)) return raw
    Object.assign(result, quickDate(word, base || today()))
    return ' '
  })
  if (!result.span || result.span === 'day') {
    title = title.replace(
      /(^|\s)(凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|夜间)(?!的|茶)/,
      (_raw, _space, word) => {
        result.slot = dayParts[word]
        return ' '
      },
    )
    title = title.replace(
      /(^|\s)(\d{1,2}[:：]\d\d|(?:\d{1,2}|十[一二]?|[零一二两三四五六七八九])点(?:半|\d{1,2}分?)?)(?![\d.:：]|[个项条]|建议|要求|意见)/,
      (raw, _space, word) => {
        const time = parseClock(word, result.slot)
        if (!time) return raw
        result.time = time
        result.slot = slotFor(time)
        return ' '
      },
    )
  }
  return { ...result, title: title.trim().replace(/\s+/g, ' ') }
}

function validReferences(tasks: Task[], key: 'parent' | 'nextId'): boolean {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const visited = new Set<string>()
  for (const t of tasks) {
    if (visited.has(t.id)) continue
    const path = new Set<string>()
    let id = t.id
    while (id && !visited.has(id)) {
      const current = byId.get(id)
      if (!current || path.has(id)) return false
      path.add(id)
      id = current[key]
    }
    for (const seen of path) visited.add(seen)
  }
  return true
}

const timestamp = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 8_640_000_000_000_000
const nonempty = (s: string) => typeof s === 'string' && !!s.trim()
const validColor = (s: string) => typeof s === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)
const validTime = (s: string) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const validReminder = (s: string) =>
  typeof s === 'string' &&
  s.length === 16 &&
  isDay(s.slice(0, 10)) &&
  s[10] === 'T' &&
  validTime(s.slice(11))
function uniqueIds(items: { id: string }[]) {
  return (
    items.every((t) => t != null && nonempty(t.id)) &&
    new Set(items.map((t) => t.id)).size === items.length
  )
}

/** Validate the entire snapshot, including soft-deleted objects, before replacing the live store. */
export function validData(value: unknown): value is Data {
  if (!value || typeof value !== 'object') return false
  const data = value as Data
  if (
    data.version !== 1 ||
    ![data.tasks, data.lists, data.habits, data.focus].every(Array.isArray) ||
    !data.reviews ||
    typeof data.reviews !== 'object' ||
    Array.isArray(data.reviews) ||
    !Object.values(data.reviews).every((x) => typeof x === 'string')
  )
    return false
  if (![data.tasks, data.lists, data.habits].every(uniqueIds)) return false
  if (!data.lists.every((l) => nonempty(l.name) && validColor(l.color))) return false
  if (
    !data.habits.every(
      (h) =>
        nonempty(h.title) &&
        validColor(h.color) &&
        Array.isArray(h.days) &&
        h.days.every(isDay) &&
        new Set(h.days).size === h.days.length,
    )
  )
    return false
  const lists = new Set(data.lists.map((l) => l.id))
  const ids = new Set(data.tasks.map((t) => t.id))
  if (
    !data.focus.every(
      (f) =>
        f != null &&
        (f.task === '' || ids.has(f.task)) &&
        typeof f.title === 'string' &&
        Number.isFinite(f.minutes) &&
        f.minutes > 0 &&
        timestamp(f.at),
    )
  )
    return false
  for (const t of data.tasks) {
    if (
      !nonempty(t.title) ||
      typeof t.notes !== 'string' ||
      (t.list !== '' && !lists.has(t.list)) ||
      !Array.isArray(t.tags) ||
      !t.tags.every(nonempty) ||
      ![0, 1, 2, 3].includes(t.priority) ||
      typeof t.starred !== 'boolean' ||
      typeof t.parent !== 'string' ||
      typeof t.nextId !== 'string' ||
      !Number.isFinite(t.order) ||
      ![t.created, t.done, t.deleted].every(timestamp) ||
      !Number.isFinite(t.duration) ||
      t.duration < 0
    )
      return false
    if (
      !['inbox', 'day', 'week', 'month', 'quarter', 'year', 'range'].includes(t.span) ||
      !['any', 'morning', 'afternoon', 'evening'].includes(t.slot) ||
      !['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'].includes(
        t.repeat,
      ) ||
      (!(t.span === 'inbox' && t.date === '') && !isDay(t.date)) ||
      (t.span === 'range' && (!t.end || t.end < t.date)) ||
      ![t.end, t.deadline, t.anchor].every((s) => s === '' || isDay(s)) ||
      (t.time !== '' && !validTime(t.time)) ||
      (t.remind !== '' && !validReminder(t.remind))
    )
      return false
  }
  return validReferences(data.tasks, 'parent') && validReferences(data.tasks, 'nextId')
}
