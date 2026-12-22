import { reminderMillis } from './beijing'
import type { Task } from './types'

export const alertWindow = 24 * 60 * 60 * 1000
export type DueItem = { task: Task; at: number }

// Compare absolute instants even when the running device is in another time zone.
export function dueQueue(tasks: readonly Task[], seen: ReadonlyMap<string, number>, now: number) {
  const items: DueItem[] = []
  // Recheck periodically in case the system clock changes while the app is active.
  let wake = now + 60_000
  for (const task of tasks) {
    if (!task.remind || task.done || task.deleted) continue
    const at = reminderMillis(task.remind)
    if (!Number.isFinite(at) || at <= now - alertWindow || seen.get(task.id) === at) continue
    if (at > now) {
      wake = Math.min(wake, at)
    } else {
      items.push({ task, at })
      wake = Math.min(wake, at + alertWindow)
    }
  }
  return { items: items.sort((a, b) => a.at - b.at), wake }
}
