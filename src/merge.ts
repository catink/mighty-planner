import { when } from './format'
import { addDays, reconcile, samePlanPeriod, validData } from './model'
import type { Data, Focus, Habit, List, Task } from './types'

type Result = { data: Data; conflicts: string[] }
type Report = (message: string) => void

// The only nested fields in the row types below are arrays of strings.
function same<T extends object>(a: T | undefined, b: T | undefined): boolean {
  if (a === b) return true
  if (!a || !b || Object.keys(a).length !== Object.keys(b).length) return false
  return (Object.keys(a) as (keyof T)[]).every((key) => {
    const x = a[key],
      y = b[key]
    return (
      x === y ||
      (Array.isArray(x) &&
        Array.isArray(y) &&
        x.length === y.length &&
        x.every((item, i) => item === y[i]))
    )
  })
}

function readable(value: unknown) {
  if (!value && value !== 0 && value !== false) return '未设置'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number' && value > 100000000000) return new Date(value).toLocaleString('zh-CN')
  const s = String(value)
  return s.length > 140 ? s.slice(0, 140) + '…' : s
}
function pick<T>(base: T, local: T, remote: T, field: string, report: Report): T {
  if (base === local) return remote
  if (base !== remote && local !== remote)
    report(field + '\n本机 · ' + readable(local) + '\n云端 · ' + readable(remote))
  return local
}

// Membership changes relative to the common snapshot preserve both additions
// and removals. A plain union would resurrect removed tags and check-ins.
function members(base: string[], local: string[], remote: string[]) {
  const was = new Set(base),
    here = new Set(local),
    there = new Set(remote)
  return [...new Set([...local, ...remote])].filter(
    (item) => !was.has(item) || (here.has(item) && there.has(item)),
  )
}

const index = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))

function rows<T extends { id: string }>(
  base: T[],
  local: T[],
  remote: T[],
  label: (x: T) => string,
  combine: (b: T, l: T, r: T) => T,
  report: Report,
): T[] {
  const before = index(base),
    here = index(local),
    there = index(remote)
  const merged: T[] = []
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const b = before.get(id),
      l = here.get(id),
      r = there.get(id)
    let value: T | undefined
    if (same(l, r) || same(b, r)) value = l
    else if (same(b, l)) value = r
    else if (b && l && r) value = combine(b, l, r)
    else {
      report(label((l ?? r)!) + (b ? '的删除与修改' : '的新增内容'))
      value = l
    }
    if (value) merged.push(value)
  }
  return merged
}

// A task completed on two offline devices creates two random IDs for its
// successor. Match only from a known predecessor, never by title or date.
// Keep the already published ID, including in later occurrences and logs.
function alignOccurrences(base: Data, local: Data, remote: Data) {
  const before = index(base.tasks),
    here = index(local.tasks),
    there = index(remote.tasks)
  const aliases = new Map<string, string>()
  const generated = new Map<string, Task>()
  for (const root of base.tasks) {
    if (root.nextId) continue
    let prior = root,
      localId = root.id
    while (true) {
      const a = here.get(localId)?.nextId,
        b = there.get(prior.id)?.nextId
      if (!a || !b || before.has(a) || before.has(b) || generated.has(b) || aliases.has(a)) break
      if (a !== b && (there.has(a) || here.has(b))) break
      const l = here.get(a)!,
        r = there.get(b)!
      if (a !== b) aliases.set(a, b)
      // Both copies inherited these fields before either device edited them.
      // Edits to a generated occurrence reset its anchor when rescheduled.
      const date =
        l.date === r.date || (l.anchor && !r.anchor)
          ? l.date
          : r.anchor && !l.anchor
            ? r.date
            : prior.date
      const delta = (Date.parse(date) - Date.parse(prior.date)) / 86_400_000
      const shift = (d: string) => (d ? addDays(d.slice(0, 10), delta) + d.slice(10) : '')
      prior = {
        ...prior,
        id: b,
        date,
        anchor: prior.anchor || prior.date,
        deadline: shift(prior.deadline),
        remind: shift(prior.remind),
        done: 0,
        deleted: 0,
        nextId: '',
        created: r.created,
        order: r.created,
      }
      generated.set(b, prior)
      localId = a
    }
  }
  if (!generated.size) return { baseline: base.tasks, current: local }
  const ref = (id: string) => aliases.get(id) ?? id
  const tasks = local.tasks.map((t) => {
    const id = ref(t.id)
    const created = generated.get(id)?.created ?? t.created
    return {
      ...t,
      id,
      created,
      order: t.order === t.created ? created : t.order,
      parent: ref(t.parent),
      nextId: ref(t.nextId),
    }
  })
  const focus = local.focus.map((f) => ({ ...f, task: ref(f.task) }))
  return { baseline: [...base.tasks, ...generated.values()], current: { ...local, tasks, focus } }
}

function taskFields(b: Task, l: Task, r: Task, report: Report) {
  const task = { ...l }
  const issue = (field: string) => report('计划「' + l.title + '」的' + field)
  function field<K extends keyof Task>(key: K, name: string) {
    task[key] = pick(b[key], l[key], r[key], name, issue)
  }

  field('title', '标题')
  field('notes', '备注')
  field('list', '所属清单')
  field('parent', '上级计划')
  field('priority', '优先级')
  field('starred', '重要标记')
  field('duration', '预计时长')
  field('deadline', '截止日期')
  field('nextId', '下次重复计划')
  field('created', '创建时间')
  task.tags = members(b.tags, l.tags, r.tags)

  // Date and time are independent for daily tasks. A change of granularity
  // must not, for example, attach a specific hour to an inbox or yearly item.
  const schedule = ['span', 'date', 'end', 'repeat', 'anchor', 'slot', 'time'] as const
  const changed = (t: Task) => schedule.some((k) => t[k] !== b[k])
  // Never pair a new date on one device with a reminder chosen for another
  // date on the other device. Resolve the schedule and alarm together.
  const alarmConflict =
    l.remind !== r.remind &&
    !samePlanPeriod(l, r) &&
    ((!samePlanPeriod(b, l) && r.remind !== b.remind) ||
      (!samePlanPeriod(b, r) && l.remind !== b.remind))
  if (alarmConflict) {
    const describe = (t: Task) =>
      when(t) + (t.remind ? ' · 提醒 ' + t.remind.replace('T', ' ') : ' · 无提醒')
    issue('改期与提醒\n本机 · ' + describe(l) + '\n云端 · ' + describe(r))
  } else if (l.span !== r.span && changed(l) && changed(r))
    issue('计划周期与时间' + '\n本机 · ' + when(l) + '\n云端 · ' + when(r))
  else {
    field('remind', '提醒')
    field('span', '周期')
    field('date', '日期')
    field('end', '结束日期')
    field('repeat', '重复规则')
    field('anchor', '重复起点')
    if (l.slot === b.slot && l.time === b.time) {
      task.slot = r.slot
      task.time = r.time
    } else if ((r.slot !== b.slot || r.time !== b.time) && (l.slot !== r.slot || l.time !== r.time)) {
      issue('时段或开始时间' + '\n本机 · ' + when(l) + '\n云端 · ' + when(r))
    }
  }
  // order is assigned automatically on drag. Concurrent moves of the same
  // item can agree on its placement while differing by a few milliseconds.
  if (l.order === b.order) task.order = r.order
  else if (r.order !== b.order) task.order = Math.max(l.order, r.order)
  // Unlike a simple check-and-uncheck, a newly generated link also tells
  // us that the device showing "open" explicitly undid completion.
  if (!b.nextId && l.nextId && r.nextId && !!l.done !== !!r.done) issue('完成与重新打开')
  else if (l.done && r.done && !b.done) task.done = Math.min(l.done, r.done)
  else field('done', '完成状态')

  if (!!l.deleted !== !!r.deleted) {
    // Here both rows changed. Preserve non-conflicting edits even if the
    // proposed local status keeps the task in the recycle bin.
    issue('回收站状态与修改')
  } else if (l.deleted && r.deleted && !b.deleted) task.deleted = r.deleted
  else field('deleted', '回收站状态')
  return task
}

// Version 1 has no focus-session ID. Track multiplicity for imported duplicate
// sessions, and never collapse unrelated sessions that share an end time.
function sessions(base: Focus[], local: Focus[], remote: Focus[], report: Report): Focus[] {
  const counts = new Map<string, { row: Focus; n: number[] }>()
  for (const [i, group] of [base, local, remote].entries()) {
    for (const f of group) {
      const id = JSON.stringify([f.at, f.task, f.title, f.minutes])
      const item = counts.get(id) ?? { row: f, n: [0, 0, 0] }
      item.n[i]++
      counts.set(id, item)
    }
  }
  const merged: Focus[] = []
  for (const {
    row,
    n: [b, l, r],
  } of counts.values()) {
    let n = l
    if (l >= b && r >= b) n = Math.max(l, r)
    else if (l <= b && r <= b) n = Math.min(l, r)
    else report('专注记录「' + row.title + '」的数量')
    for (let i = 0; i < n; i++) merged.push(row)
  }
  return merged.sort((a, b) => a.at - b.at)
}

function reviews(base: Data, local: Data, remote: Data, report: Report) {
  const [before, here, there] = [base, local, remote].map((d) => new Map(Object.entries(d.reviews)))
  const result = new Map<string, string>()
  for (const key of new Set([...there.keys(), ...here.keys()])) {
    const text = pick(before.get(key), here.get(key), there.get(key), '复盘「' + key + '」', report)
    if (text !== undefined) result.set(key, text)
  }
  return Object.fromEntries(result)
}

/** Merge validated snapshots from one account. Never publish a proposal with
 * conflicts until the user chooses how to resolve it. */
export function mergePlans(base: Data, local: Data, remote: Data): Result {
  const conflicts: string[] = []
  const report = (message: string) => conflicts.push(message)
  const { baseline, current } = alignOccurrences(base, local, remote)
  const tasks = rows(
    baseline,
    current.tasks,
    remote.tasks,
    (t) => '计划「' + t.title + '」',
    (b, l, r) => taskFields(b, l, r, report),
    report,
  )
  const lists = rows<List>(
    base.lists,
    current.lists,
    remote.lists,
    (x) => '清单「' + x.name + '」',
    (b, l, r) => ({
      id: l.id,
      name: pick(b.name, l.name, r.name, '清单「' + l.name + '」的名字', report),
      color: pick(b.color, l.color, r.color, '清单「' + l.name + '」的颜色', report),
    }),
    report,
  )
  const habits = rows<Habit>(
    base.habits,
    current.habits,
    remote.habits,
    (x) => '习惯「' + x.title + '」',
    (b, l, r) => ({
      id: l.id,
      title: pick(b.title, l.title, r.title, '习惯「' + l.title + '」的名字', report),
      color: pick(b.color, l.color, r.color, '习惯「' + l.title + '」的颜色', report),
      days: members(b.days, l.days, r.days).sort(),
    }),
    report,
  )

  const categories = index(lists),
    here = index(current.lists),
    linked = index(tasks),
    localTasks = index(current.tasks)

  // The delete operation recycles whole branches. A concurrent child that
  // only exists on the local side must retain its active ancestor chain in
  // the local proposal. Keep a remote-only child visible as an independent
  // item if its parent was deleted locally.
  for (const child of tasks) {
    if (child.deleted) continue
    let parent = linked.get(child.parent)
    while (parent?.deleted && localTasks.get(parent.id)?.deleted === 0) {
      report('计划「' + parent.title + '」的删除与新增下级')
      linked.set(parent.id, { ...parent, deleted: 0 })
      parent = linked.get(parent.parent)
    }
  }
  for (let i = 0; i < tasks.length; i++) {
    const t = linked.get(tasks[i].id)!
    tasks[i] = t
    if (t.list && !categories.has(t.list)) {
      report('计划「' + t.title + '」的清单已被删除')
      const list = here.get(t.list)
      if (list) {
        categories.set(list.id, list)
        lists.push(list)
      } else tasks[i] = { ...t, list: '' }
    }
    if (!t.deleted && linked.get(t.parent)?.deleted) {
      report('计划「' + t.title + '」的上级已进入回收站')
      tasks[i] = { ...tasks[i], parent: '' }
    }
  }
  const data: Data = {
    version: 1,
    tasks,
    lists,
    habits,
    focus: sessions(base.focus, current.focus, remote.focus, report),
    reviews: reviews(base, current, remote, report),
  }
  if (!validData(data)) {
    report('合并后计划关系或日期无效，建议保留本机副本')
    return { data: structuredClone(local), conflicts }
  }
  data.tasks = reconcile(tasks)
  return { data: structuredClone(data), conflicts }
}
