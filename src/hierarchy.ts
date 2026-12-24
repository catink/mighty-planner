import { bounds } from './model'
import type { Task } from './types'

const order = { inbox: 0, day: 1, week: 2, month: 3, quarter: 4, year: 5, range: 0 }
type Index = ReadonlyMap<string, Task>

export function acceptsPlans(t: Task) {
  return !t.deleted && t.repeat === 'none' && t.span !== 'inbox'
}

export function overlaps(a: Task, b: Task) {
  if (a.span === 'inbox' || b.span === 'inbox') return false
  const [start, end] = bounds(a.span, a.date, a.end)
  const [from, to] = bounds(b.span, b.date, b.end)
  return start <= to && end >= from
}

// Keep existing/custom relationships readable, including those spanning a boundary.
// The quick-link paths accept the same or a finer time level. Scheduling is independent of parentage.
export function canAttach(index: Index, childId: string, parentId: string) {
  const t = index.get(childId)
  const goal = index.get(parentId)
  if (!t || t.deleted || !goal || !acceptsPlans(goal) || t.parent === goal.id) return false
  if (t.span !== goal.span && (t.span === 'range' || goal.span === 'range')) {
    const [a, b] = bounds(t.span, t.date, t.end)
    const [start, end] = bounds(goal.span, goal.date, goal.end)
    if (t.span !== 'inbox' && (a < start || b > end)) return false
  } else if (order[t.span] > order[goal.span]) return false
  const seen = new Set([childId])
  let cursor: Task | undefined = goal
  while (cursor) {
    if (seen.has(cursor.id)) return false
    seen.add(cursor.id)
    cursor = index.get(cursor.parent)
  }
  return true
}

export type LinkChanges = ReadonlyMap<string, boolean>

// Only write changed edges. The application's mutate() then recomputes completion once
// for the entire forest and records one undo entry, even for a multi-select operation.
export function changeLinks(tasks: Task[], goalId: string, changes: LinkChanges) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const goal = byId.get(goalId)
  if (!goal || goal.deleted || !changes.size) return tasks
  for (const [id, link] of changes) {
    const child = byId.get(id)
    if (!child || child.deleted || (link ? !canAttach(byId, id, goalId) : child.parent !== goalId))
      return tasks
  }
  return tasks.map((t) => (changes.has(t.id) ? { ...t, parent: changes.get(t.id) ? goalId : '' } : t))
}

// Only nest peers present in this exact rendered group. A filter, another
// week, or a separate time slot must never make an otherwise visible task vanish.
export function peerRows(items: Task[]) {
  const index = new Map(items.map((t) => [t.id, t]))
  const children = new Map<string, Task[]>()
  const roots: Task[] = []
  for (const t of items) {
    const parent = index.get(t.parent)
    if (!parent || parent.span !== t.span) {
      roots.push(t)
      continue
    }
    const group = children.get(parent.id) ?? []
    group.push(t)
    children.set(parent.id, group)
  }
  const stack = roots.reverse().map((task) => ({ task, depth: 0 }))
  const rows: { task: Task; depth: number }[] = []
  while (stack.length) {
    const row = stack.pop()!
    rows.push(row)
    const kids = children.get(row.task.id) ?? []
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ task: kids[i], depth: row.depth + 1 })
  }
  return rows
}
