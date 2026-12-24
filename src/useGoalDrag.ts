import { useEffect, useEffectEvent, useState } from 'react'
import type { DateTray } from './DateDropBar'
import './goal-drag.css'

type Options = {
  dateTask: (id: string) => DateTray | null
  reschedule: (id: string, date: string) => void
  enabled: boolean
  canAttach: (childId: string, parentId: string) => boolean
  attach: (childId: string, parentId: string) => void
}

const holdMs = 380
const slop = 7

// Desktop uses the planner's existing HTML drag. Touch only claims a gesture
// after a hold on the title, leaving quick swipes and ordinary taps native.
export function useGoalDrag({ enabled, canAttach, attach, dateTask, reschedule }: Options) {
  const [tray, setTray] = useState<DateTray | null>(null)
  const available = useEffectEvent(dateTask)
  const move = useEffectEvent(reschedule)
  const close = () => setTray(null)
  function choose(date: string) {
    close()
    if (tray && enabled && date !== tray.date && dateTask(tray.id)?.date === tray.date)
      reschedule(tray.id, date)
  }
  const accepts = useEffectEvent(canAttach)
  const commit = useEffectEvent(attach)

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.app')
    if (!enabled || !root) return
    const app = root
    const controller = new AbortController()
    const capture = { capture: true, signal: controller.signal }
    const hint = document.createElement('div')
    hint.className = 'goalDragHint'
    hint.setAttribute('aria-hidden', 'true')
    let pending: { timer: number; x: number; y: number } | undefined
    let drag: { source: HTMLElement; id: string; touch: boolean } | undefined
    let hovered: HTMLElement | null = null
    let dates: DateTray | null = null
    let from: { x: number; y: number } | null = null
    let dateHover: HTMLElement | null = null
    let frame = 0
    let suppressClickUntil = 0

    function end() {
      window.clearTimeout(pending?.timer)
      pending = undefined
      setTray(null)
      dates = null
      from = null
      dateHover?.removeAttribute('data-dropping')
      dateHover = null
      if (!drag) return
      cancelAnimationFrame(frame)
      if (drag.touch) suppressClickUntil = performance.now() + 400
      drag.source.removeAttribute('data-drag-source')
      app.querySelectorAll('[data-drag-goal]').forEach((el) => el.removeAttribute('data-drag-goal'))
      app.querySelectorAll('.over').forEach((el) => el.classList.remove('over'))
      hint.remove()
      drag = undefined
      hovered = null
    }
    function begin(source: HTMLElement, touch: boolean) {
      const id = source.dataset.planId
      if (!id || !source.isConnected) return
      const valid = new Map<string, boolean>()
      for (const target of app.querySelectorAll<HTMLElement>('[data-goal-id]')) {
        const goal = target.dataset.goalId!
        if (!valid.has(goal)) valid.set(goal, goal !== id && accepts(id, goal))
        if (valid.get(goal)) target.dataset.dragGoal = 'ready'
      }
      if (touch && app.querySelector('.mobileDock')?.getBoundingClientRect().height) {
        dates = available(id)
        if (dates) setTray(dates)
      }
      if (touch && !dates && !app.querySelector('[data-drag-goal]')) return
      source.dataset.dragSource = ''
      drag = { source, id, touch }
    }

    function highlight(target: HTMLElement | null, x: number, y: number) {
      const date = target?.dataset.dropDate ? target : null
      if (dateHover !== date) {
        dateHover?.removeAttribute('data-dropping')
        date?.setAttribute('data-dropping', '')
        dateHover = date
      }
      const next = target?.dataset.dragGoal ? target : null
      if (hovered !== next) {
        if (hovered) hovered.dataset.dragGoal = 'ready'
        if (next) next.dataset.dragGoal = 'over'
        hovered = next
      }
      if (!next && !drag?.touch) return hint.remove()
      const copy = date
        ? '松开移到' +
          date.querySelector('b')?.textContent +
          ' ' +
          date.querySelector('span')?.textContent
        : next
          ? '松开即可关联'
          : dates
            ? app.querySelector('[data-drag-goal]')
              ? '拖到日期或上级目标'
              : '拖到底部日期，或松手点选'
            : '拖到高亮的上级计划'
      if (hint.textContent !== copy) hint.textContent = copy
      if (!hint.isConnected) document.body.append(hint)
      hint.style.left = Math.max(104, Math.min(innerWidth - 104, x)) + 'px'
      hint.style.top = (y < 76 ? y + 38 : y - 70) + 'px'
    }
    function goalAt(el: EventTarget | null) {
      if (dates && el instanceof Element && el.closest('.dateDropBar'))
        return el.closest<HTMLElement>('button[data-drop-date]:enabled')
      return el instanceof Element ? el.closest<HTMLElement>('.app [data-goal-id]') : null
    }
    function release(target: HTMLElement | null) {
      const child = drag?.id
      const date = target?.dataset.dropDate
      const original = drag?.source.isConnected ? dates : null
      const goal = target?.dataset.goalId
      const valid = drag?.source.isConnected && target?.dataset.dragGoal
      end()
      // Sync or another edit could have changed eligibility mid-gesture.
      if (
        child &&
        original &&
        date &&
        date !== original.date &&
        available(child)?.date === original.date
      )
        move(child, date)
      else if (valid && child && goal && accepts(child, goal)) commit(child, goal)
    }

    // Keep scrolling while the finger stays still at the viewport edge.
    function edgeScroll(x: number, y: number) {
      cancelAnimationFrame(frame)
      if (!drag) return
      const el = document.elementFromPoint(x, y)
      if (el?.closest('.dateDropBar')) return
      const pane =
        el?.closest<HTMLElement>('main, .rail') || drag.source.closest<HTMLElement>('main, .rail')
      const scroll =
        pane && getComputedStyle(pane).overflowY === 'auto' ? pane : app.querySelector('.content')
      if (!scroll || scroll.scrollHeight <= scroll.clientHeight) return
      const r = scroll.getBoundingClientRect()
      const edge = Math.min(56, r.height / 4)
      const step = Math.min(0, y - r.top - edge) || Math.max(0, y - r.bottom + edge)
      if (!step || x < r.left || x > r.right) return
      frame = requestAnimationFrame(() => {
        const before = scroll.scrollTop
        scroll.scrollTop += Math.sign(step) * Math.min(11, Math.ceil(Math.abs(step) / 5))
        if (before === scroll.scrollTop) return
        highlight(goalAt(document.elementFromPoint(x, y)), x, y)
        edgeScroll(x, y)
      })
    }

    app.addEventListener(
      'dragstart',
      (e) => {
        if (pending || drag?.touch) return e.preventDefault()
        const source =
          e.target instanceof Element ? e.target.closest<HTMLElement>('[data-plan-id]') : null
        if (!source?.dataset.planId || !e.dataTransfer) return
        end()
        e.dataTransfer.setData('text/shixu', source.dataset.planId)
        e.dataTransfer.effectAllowed = 'move'
        begin(source, false)
      },
      capture,
    )
    // Capture before React's bubbling slot/calendar handlers. Only a goal
    // intercepts drops. Empty calendar cells retain their scheduling behavior.
    document.addEventListener(
      'dragover',
      (e) => {
        if (!drag || drag.touch) return
        const target = goalAt(e.target)
        highlight(target, e.clientX, e.clientY)
        edgeScroll(e.clientX, e.clientY)
        if (!target) return
        target.closest('.over')?.classList.remove('over')
        e.preventDefault()
        e.stopPropagation()
        if (e.dataTransfer) e.dataTransfer.dropEffect = target.dataset.dragGoal ? 'move' : 'none'
      },
      capture,
    )
    document.addEventListener(
      'drop',
      (e) => {
        if (!drag || drag.touch) return
        const target = goalAt(e.target)
        if (!target) return end()
        e.preventDefault()
        e.stopPropagation()
        release(target)
      },
      capture,
    )
    document.addEventListener(
      'dragleave',
      (e) => {
        if (drag && !drag.touch && !e.relatedTarget) {
          cancelAnimationFrame(frame)
          highlight(null, 0, 0)
        }
      },
      capture,
    )
    document.addEventListener('dragend', end, capture)

    app.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1 && e.target instanceof Element && e.target.closest('.dateDropBar'))
          return
        end()
        suppressClickUntil = 0
        if (e.touches.length !== 1 || !(e.target instanceof Element)) return
        const title = e.target.closest('.taskTitle, .goalTitle')
        const source = title?.closest<HTMLElement>('[data-plan-id]')
        if (!source || source.getAttribute('draggable') === 'false') return
        const { clientX: x, clientY: y } = e.touches[0]
        pending = {
          x,
          y,
          timer: window.setTimeout(() => {
            pending = undefined
            begin(source, true)
            if (drag) {
              from = { x, y }
              highlight(null, x, y)
            }
          }, holdMs),
        }
      },
      { ...capture, passive: true },
    )
    // Install the non-passive listener before touchstart for WebKit.
    app.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length !== 1) return end()
        const { clientX: x, clientY: y } = e.touches[0]
        if (pending && Math.hypot(x - pending.x, y - pending.y) > slop) end()
        if (!drag?.touch) return
        if (from && Math.hypot(x - from.x, y - from.y) > slop) from = null
        if (!e.cancelable) return end()
        e.preventDefault()
        highlight(goalAt(document.elementFromPoint(x, y)), x, y)
        edgeScroll(x, y)
      },
      { ...capture, passive: false },
    )
    app.addEventListener(
      'touchend',
      (e) => {
        if (!drag?.touch && e.target instanceof Element && e.target.closest('.dateDropBar')) return
        if (!drag?.touch || !e.changedTouches.length) return end()
        e.preventDefault()
        const { clientX, clientY } = e.changedTouches[0]
        if (dates && from && Math.hypot(clientX - from.x, clientY - from.y) <= slop) {
          const picker = { ...dates, picking: true }
          end()
          setTray(picker)
          return
        }
        release(goalAt(document.elementFromPoint(clientX, clientY)))
      },
      { ...capture, passive: false },
    )
    app.addEventListener('touchcancel', end, capture)
    app.addEventListener(
      'contextmenu',
      (e) => {
        if (pending || drag?.touch) e.preventDefault()
      },
      capture,
    )
    app.addEventListener(
      'click',
      (e) => {
        if (
          e.detail &&
          performance.now() < suppressClickUntil &&
          e.target instanceof Element &&
          e.target.closest('[data-plan-id], [data-goal-id]')
        ) {
          e.stopPropagation()
          e.preventDefault()
        }
      },
      capture,
    )
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') end()
      },
      capture,
    )
    document.addEventListener('visibilitychange', end, capture)
    window.addEventListener('orientationchange', end, { signal: controller.signal })
    window.addEventListener('blur', end, { signal: controller.signal })
    return () => {
      controller.abort()
      end()
    }
  }, [enabled])
  return { tray, choose, close }
}
