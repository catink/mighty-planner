import { useLayoutEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { browserUser } from './device'
import { bridge } from './io'
import { alertWindow, dueQueue, type DueItem } from './due'
import type { Task } from './types'
import './due-alerts.css'

// Keep only task IDs and exact reminder instants. Mac and browsers that deny
// storage retain acknowledgements across workspace switches for this session.
const sessions = new Map<string, Map<string, number>>()
function historyFor(scope: string, now: number) {
  const seen = sessions.get(scope) ?? new Map<string, number>()
  sessions.set(scope, seen)
  if (scope) {
    try {
      const entries: unknown = JSON.parse(localStorage.getItem(scope) || '[]')
      if (Array.isArray(entries)) {
        for (const pair of entries) {
          if (Array.isArray(pair) && typeof pair[0] === 'string' && Number.isFinite(pair[1])) {
            seen.set(pair[0], pair[1])
          }
        }
      }
    } catch {
      // In-memory acknowledgements are still usable.
    }
  }
  for (const [id, at] of seen) if (at <= now - alertWindow) seen.delete(id)
  return seen
}

type Props = { tasks: Task[]; blocked: boolean; openTask: (task: Task) => void }

export function DueAlerts({ tasks, blocked, openTask }: Props) {
  const scope = bridge ? '' : 'wudi-due-v1:' + (browserUser || 'local')
  const [items, setItems] = useState<DueItem[]>([])
  useLayoutEffect(() => {
    if (blocked) {
      setItems([])
      return
    }
    let alarm: number
    function check() {
      clearTimeout(alarm)
      if (document.visibilityState === 'hidden') {
        setItems([])
        return
      }
      const now = Date.now()
      const queue = dueQueue(tasks, historyFor(scope, now), now)
      setItems(queue.items)
      alarm = window.setTimeout(check, Math.max(1, queue.wake - Date.now()))
    }
    function received(e: StorageEvent) {
      if (e.key === scope) check()
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    window.addEventListener('focus', check)
    window.addEventListener('storage', received)
    return () => {
      clearTimeout(alarm)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('storage', received)
    }
  }, [tasks, blocked, scope])

  if (blocked || !items.length) return null
  const first = items[0]
  function acknowledge(view: boolean) {
    const now = Date.now()
    const seen = historyFor(scope, now)
    const current = dueQueue(tasks, seen, now).items
    const next = current.find((item) => item.task.id === first.task.id && item.at === first.at)
    for (const item of view ? [first] : items) seen.set(item.task.id, item.at)
    if (scope) {
      try {
        localStorage.setItem(scope, JSON.stringify([...seen]))
      } catch {
        // Private browsing can disallow durable storage.
      }
    }
    setItems(dueQueue(tasks, seen, now).items)
    if (view && next) openTask(next.task)
  }

  return (
    <section className="dueAlert" aria-label="计划提醒">
      <div className="dueAlertIcon">
        <BellRing aria-hidden="true" />
      </div>
      <div role="status" aria-atomic="true">
        <b>计划提醒</b>
        <small>北京时间 {first.task.remind.slice(11, 16)}</small>
        <p>有 {items.length} 项计划到了提醒时间</p>
      </div>
      <div className="dueAlertActions">
        <button type="button" onClick={() => acknowledge(false)}>
          {items.length === 1 ? '知道了' : '全部关闭'}
        </button>
        <button type="button" onClick={() => acknowledge(true)}>
          查看计划
        </button>
      </div>
    </section>
  )
}
