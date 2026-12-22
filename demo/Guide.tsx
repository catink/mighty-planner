import { useEffect, useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Check, Compass, RotateCcw } from 'lucide-react'
import { bounds, progress } from '../src/model'
import type { TrialBarProps } from '../src/trialMode'
import type { Task } from '../src/types'

export const lessonId = 'sample-check-page'
// Keep dismissal across the trial's personal / team switch, never across a reload.
let dismissed = false
const mobile = '(max-width: 820px), (pointer: coarse) and (max-width: 1024px) and (max-height: 540px)'
const steps = ['week', 'link', 'check', 'tree', 'done'] as const
type Step = (typeof steps)[number]

function chainFor(tasks: Task[], weekId: string) {
  const result: Task[] = []
  let current = tasks.find((t) => t.id === weekId)
  while (current && !result.includes(current)) {
    result.push(current)
    const parent: string = current.parent
    current = tasks.find((t) => t.id === parent)
  }
  return result
}
const names: Record<string, string> = {
  week: '周',
  month: '月',
  quarter: '季',
  year: '年',
  range: '自定义',
}
const find = (selector: string) => document.querySelector<HTMLElement>(selector)
const cardSelector = '[data-plan-id="' + lessonId + '"]'

// Both endpoints are real controls. Keep the arrow out of hit testing and
// stop drawing it when the planner takes over drag feedback or scrolls away.
function useTargets(step: Step | null, weekId: string, chain: string, overlay: string, phone: boolean) {
  const trace = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!step) return
    const goal = '.goalSummary[data-goal-id="' + weekId + '"]'
    const marked: HTMLElement[] = []
    function mark(selector: string, kind: string) {
      const el = find(selector)
      if (el) {
        el.dataset.lesson = kind
        marked.push(el)
      }
      return el
    }
    let frame = 0
    const arrow = trace.current
    const cleanup = () => {
      marked.forEach((el) => delete el.dataset.lesson)
      cancelAnimationFrame(frame)
      if (arrow) arrow.style.display = 'none'
    }
    if (overlay) {
      if (step === 'link' && overlay === 'links-' + weekId) {
        const choice = mark('[data-candidate-id="' + lessonId + '"]', 'choice')
        frame = requestAnimationFrame(() => choice?.scrollIntoView({ block: 'nearest' }))
      }
      return cleanup
    }
    if (step === 'week') {
      mark('.scope [title="周计划"]', 'tap')
      mark('.day ' + cardSelector, 'preview')
    }
    if (step === 'tree') {
      mark('.side [data-view="tree"]', 'tap')
      mark(phone ? '.mobileDock [aria-expanded]' : '.noSide .sidebarToggle', 'tap')
      mark(goal + ' .goalProgress', 'progress')
    }
    if (step === 'done') {
      const goals = chain
        .split(',')
        .map((id) => mark('.tree [data-plan-id="' + id + '"] .subCount', 'progress'))
      mark('.tree ' + cardSelector, 'finish')
      const root = goals.at(-1)?.closest<HTMLElement>('.task')
      const pane = find(phone ? '.content' : 'main')
      if (root && pane)
        frame = requestAnimationFrame(() => {
          pane.scrollTop += root.getBoundingClientRect().top - pane.getBoundingClientRect().top - 12
        })
    }
    if (step !== 'link' && step !== 'check') return cleanup

    const source = mark('.weekGrid ' + cardSelector, step === 'link' ? 'source' : 'preview')
    const target = mark(goal, step === 'link' ? 'target' : 'preview')
    const pane = find(phone ? '.content' : 'main')
    if (step === 'link') mark(goal + ' .goalConnect', 'connect')
    else {
      mark('.goalChild' + cardSelector + ' .check', 'tap')
      mark('.weekGrid ' + cardSelector + ' .check', 'tap')
    }
    if (!target || !pane) return cleanup
    function paint() {
      if (!arrow || !source || !target || !pane) return
      const s = source.getBoundingClientRect(),
        g = target.getBoundingClientRect(),
        p = pane.getBoundingClientRect()
      if (s.top <= g.bottom || s.top > p.bottom - 6 || g.top < p.top - 2 || g.top > p.bottom) {
        arrow.style.display = 'none'
        return
      }
      // Follow a column edge around the date label instead of crossing its text.
      const right = s.left < g.left + g.width / 2
      const edge = right ? s.right + 9 : s.left - 9
      const x = edge + (right ? -22 : 22),
        y = s.top - 4
      const end = Math.max(g.left + 245, Math.min(g.right - 70, edge + (right ? 35 : -35)))
      const top = g.bottom + 6
      const path =
        'M ' +
        x +
        ' ' +
        y +
        ' Q ' +
        edge +
        ' ' +
        y +
        ' ' +
        edge +
        ' ' +
        (y - 26) +
        ' V ' +
        (top + 103) +
        ' C ' +
        edge +
        ' ' +
        (top + 44) +
        ' ' +
        end +
        ' ' +
        (top + 74) +
        ' ' +
        end +
        ' ' +
        top
      arrow.querySelectorAll('path').forEach((line) => line.setAttribute('d', path))
      arrow
        .querySelector('polygon')
        ?.setAttribute('points', [end - 6, top + 8, end, top - 3, end + 6, top + 8].join(' '))
      arrow.style.display = 'block'
    }
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    }
    const observer = new ResizeObserver(update)
    observer.observe(pane)
    observer.observe(target)
    if (source) observer.observe(source)
    window.addEventListener('scroll', update, true)
    // The planner restores its own scroll position on view change first.
    const start = requestAnimationFrame(() => {
      const p = pane.getBoundingClientRect(),
        g = target.getBoundingClientRect()
      if (source && step === 'link') {
        const grid = source.closest<HTMLElement>('.weekGrid')
        if (grid && grid.scrollWidth > grid.clientWidth) {
          grid.scrollLeft +=
            source.getBoundingClientRect().left -
            grid.getBoundingClientRect().left -
            (grid.clientWidth - source.clientWidth) / 2
        }
      }
      const bottom = source?.getBoundingClientRect().bottom || g.bottom
      if (
        g.top < p.top + 6 ||
        g.bottom + 90 > p.bottom ||
        (step === 'link' && bottom > p.bottom - 12 && (!phone || bottom - g.top + 50 < p.height))
      ) {
        pane.scrollTop += Math.min(
          g.top - p.top - 18,
          Math.max(bottom - p.bottom + 20, g.bottom + 110 - p.bottom),
        )
      }
      paint()
    })
    return () => {
      cancelAnimationFrame(start)
      observer.disconnect()
      window.removeEventListener('scroll', update, true)
      cleanup()
    }
  }, [step, weekId, chain, overlay, phone])
  return trace
}

function PickerHint({ title }: { title: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setHost(find('.goalPicker'))
  }, [])
  return (
    host &&
    createPortal(
      <div className="guidePickerHint" role="status">
        <span>选中「{title}」，保留已勾选的任务。</span>
        <span>选好了，点下方「保存关联」。</span>
      </div>,
      host,
    )
  )
}

export function TrialBar({
  remaining,
  reset,
  info,
  view,
  date,
  tasks,
  weekId,
  overlay,
  resume,
}: TrialBarProps) {
  const [open, setOpen] = useState(!dismissed)
  const [phone, setPhone] = useState(() => matchMedia(mobile).matches)
  useEffect(() => {
    const media = matchMedia(mobile)
    const resize = () => setPhone(media.matches)
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const day = tasks.find((t) => t.id === lessonId)
  const chain = chainFor(tasks, weekId)
  const goal = chain[0]
  const [from, to] = bounds('week', goal?.date || date)
  const linked = day?.parent === weekId
  const ready =
    day?.span === 'day' &&
    goal?.span === 'week' &&
    day.date >= from &&
    day.date <= to &&
    day.repeat === 'none'
  const isWeek = view === 'week' && date >= from && date <= to
  const isDay = view === 'day' && date === day?.date
  const finished = linked && !!day?.done
  // Navigate freely. Only the real parent relation and completion state
  // count, so cancelling, unlinking and undoing naturally go back a step.
  function currentStep(): Step | null {
    if (!open || !ready) return null
    if (finished && view === 'tree') return 'done'
    if (!isDay && !isWeek) return null
    if (finished) return 'tree'
    if (!isWeek) return 'week'
    return linked ? 'check' : 'link'
  }
  const step = currentStep()
  const trace = useTargets(step, weekId, chain.map((t) => t.id).join(','), overlay, phone)
  const skip = () => {
    dismissed = true
    setOpen(false)
  }
  const restart = () => {
    if (!ready || !day) return
    dismissed = false
    setOpen(true)
    resume(day.date, linked)
  }
  const index = step ? steps.indexOf(step) : 0
  const completed = step === 'done'
  const title = day?.title || ''
  const headings = {
    week: '今天的任务，怎样推进年度目标？',
    link: phone ? '把日任务关联到周目标' : '把日任务拖到周目标上',
    check: '关联成功，试着完成它',
    tree: '这一周前进了一步，全年呢？',
    done: '完成一件事，' + chain.length + ' 层目标一起更新',
  }
  const tip = {
    week: (
      <>
        点下方的 <b>周</b>，把「{title}」放进本周目标。
      </>
    ),
    link: phone ? (
      <>
        点周目标旁的 <b>关联</b>，选「{title}」并保存。也可以长按日任务标题拖到周目标上。
      </>
    ) : (
      <>
        按住下方「{title}」，拖到「{goal?.title}」上松开。也可点 <b>关联</b>。
      </>
    ),
    check: <>勾选「{title}」左边的方框，日历里也会一起完成。</>,
    tree: phone ? (
      <>
        点底部 <b>我的</b>，再选 <b>目标树</b>，看刚才这一步推动了哪些目标。
      </>
    ) : (
      <>
        打开左侧的 <b>目标树</b>，看看刚才的任务怎样推进了「{chain.at(-1)?.title}」。
      </>
    ),
    done: (
      <span className="guideScores">
        {completed &&
          chain.map((t) => {
            const { done, total } = progress(tasks, t.id)
            return (
              <span key={t.id}>
                {names[t.span]}{' '}
                <b>
                  {done}/{total}
                </b>
              </span>
            )
          })}
      </span>
    ),
  }
  return (
    <>
      <div className="trialBar">
        <strong>体验版</strong>
        <span>刷新重置</span>
        <span className="trialQuota">
          {remaining ? '还可新增 ' + remaining + ' 项' : '已达新增上限'}
        </span>
        {!step && ready && (
          <button onClick={restart}>
            <Compass />
            新手引导
          </button>
        )}
        <button onClick={reset} title="恢复示例并重新开始引导">
          <RotateCcw />
          重置
        </button>
        <button onClick={info}>
          使用完整版
          <ArrowUpRight />
        </button>
      </div>
      {step && (
        <section className="trialGuide" data-step={step} aria-label="新手引导">
          {step === 'link' && overlay === 'links-' + weekId && <PickerHint title={title} />}
          <div
            className="guideNumber"
            aria-hidden="true"
            style={{ '--sweep': Math.min(4, index + 1) * 90 + 'deg' } as React.CSSProperties}
          >
            {completed ? <Check /> : index + 1}
          </div>
          <div className="guideCopy" aria-live="polite" aria-atomic="true">
            <div>
              <small>{completed ? '体验完成' : '新手引导 ' + (index + 1) + '/4'}</small>
              <strong>{headings[step]}</strong>
            </div>
            <div>{tip[step]}</div>
          </div>
          <button onClick={skip}>{completed ? '自由体验' : '跳过'}</button>
          {step === 'link' && !phone && (
            <svg ref={trace} className="guideTrace" aria-hidden="true">
              <path />
              <path />
              <polygon />
            </svg>
          )}
        </section>
      )}
    </>
  )
}
