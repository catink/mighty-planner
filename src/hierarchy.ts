import { bounds } from './model'
import type { Task } from './types'

const order = { inbox: 0, day: 1, week: 2, month: 3, quarter: 4, year: 5, range: 0 }
type Index = ReadonlyMap<string, Task>

export function acceptsPlans(t: Task) {
  return !t.deleted && t.repeat === 'none' && (order[t.span] >= 2 || t.span === 'range')
}

export function overlaps(a: Task, b: Task) {
  if (a.span === 'inbox' || b.span === 'inbox') return false
  const [start, end] = bounds(a.span, a.date, a.end)
  const [from, to] = bounds(b.span, b.date, b.end)
  return start <= to && end >= from
}

// Keep existing/custom relationships readable, including those spanning a boundary.
// The quick-link paths accept a smaller period (levels may be skipped) or inbox item.
export function canAttach(index: Index, childId: string, parentId: string) {
  const t = index.get(childId)
  const goal = index.get(parentId)
  if (!t || t.deleted || !goal || !acceptsPlans(goal) || t.parent === goal.id) return false
  if (t.span === 'range' || goal.span === 'range') {
    const [a, b] = bounds(t.span, t.date, t.end)
    const [start, end] = bounds(goal.span, goal.date, goal.end)
    if (t.span !== 'inbox' && (a < start || b > end)) return false
  } else if (order[t.span] >= order[goal.span]) return false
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
