import { useEffect, useState, type ReactNode, type DragEvent, type CSSProperties } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Sunrise,
  Sun,
  Moon,
  Plus,
  CalendarDays,
  Layers3,
  ArrowUpRight,
  CalendarClock,
  Milestone,
} from 'lucide-react'
import { addDays, addMonths, bounds, inPeriod, periodLabel, today } from './model'
import { range, dayOf, md, short, slots, spans, late, ends, timeText, when } from './format'
import type { Span, Slot, Task, List } from './types'
import { Scene } from './Scene'
import { PeriodPages } from './PeriodPages'
import { acceptsPlans, peerRows } from './hierarchy'

export type PlannerProps = {
  part: Slot | ''
  selectPart: (p: Slot | '') => void
  span: Span
  date: string
  end: string
  items: Task[]
  tasks: Task[]
  listsById: ReadonlyMap<string, List>
  goals: (goals: Task[]) => ReactNode
  row: (t: Task, compact?: boolean, depth?: number) => ReactNode
  go: (span: Span, date: string, end?: string) => void
  edit: (t: Task) => void
  add: (preset: Partial<Task>) => void
  move: (id: string, day: string, slot?: Slot) => void
  showList: boolean
  see: (view: string) => void
}
const slotIcon = { morning: Sunrise, afternoon: Sun, evening: Moon, any: Layers3 }
const parts = Object.keys(slots) as Slot[]
const dayNames = '一二三四五六日'.split('')
function gridDays(d: string) {
  const [first, last] = bounds('month', d)
  const a = bounds('week', first)[0],
    z = bounds('week', last)[1]
  const days = range(42).map((i) => addDays(a, i))
  return days.slice(0, Math.max(35, days.indexOf(z) + 1))
}
export function dropZone(p: PlannerProps, date: string, slot?: Slot) {
  return {
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes('text/shixu')) {
        e.preventDefault()
        e.currentTarget.classList.add('over')
      }
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove('over')
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.currentTarget.classList.remove('over')
      const id = e.dataTransfer.getData('text/shixu')
      if (id) p.move(id, date, slot)
    },
  }
}
export function Planner(p: PlannerProps) {
  const { date, span, items, add, row, go } = p
  const [from] = bounds(span, date, p.end)
  const group = (span: Span, d: string) => items.filter((t) => inPeriod(t, span, d))
  const period = items.filter((t) => t.span === span || t.span === 'range')
  if (p.showList || span === 'range') {
    const groups = new Map<string, Task[]>()
    for (const t of items) {
      const key = t.span === 'day' ? short(t.date) + '  周' + dayOf(t.date) : when(t)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(t)
    }
    return (
      <div className="listView">
        {[...groups.entries()].map(([l, ts]) => (
          <div key={l}>
            <h3>{l}</h3>
            {peerRows(ts).map(({ task, depth }) => row(task, false, depth))}
          </div>
        ))}
        {!items.length && (
          <button className="blank" onClick={() => add({})}>
            <Plus />
            在这段时间添加计划
          </button>
        )}
      </div>
    )
  }
  if (span === 'day')
    return (
      <div className="day">
        {parts
          .filter((s) => !p.part || p.part === s)
          .map((s) => {
            const Icon = slotIcon[s],
              arr = items.filter(
                (t) => (t.span === 'day' && t.slot === s) || (t.span === 'range' && s === 'any'),
              )
            const duration = arr.reduce((v, t) => v + t.duration, 0)
            const create = () => add({ slot: s, span: 'day', date })
            return (
              <section
                key={s}
                className={'block ' + s + ' ' + (arr.length ? 'filled' : '')}
                {...dropZone(p, date, s)}
              >
                {s !== 'any' && <Scene slot={s} />}
                <div className="partHead">
                  <Icon />
                  <button
                    className="slotName"
                    title={p.part ? '查看全天' : '只看' + slots[s]}
                    onClick={() => p.selectPart(p.part ? '' : s)}
                  >
                    {slots[s]}
                  </button>
                  {arr.length > 0 && (
                    <small>
                      {arr.filter((x) => x.done).length} / {arr.length}
                      {duration > 0 ? ' · ' + timeText(duration) : ''}
                    </small>
                  )}
                  {arr.length > 0 && (
                    <button className="icon" aria-label={'添加' + slots[s] + '计划'} onClick={create}>
                      <Plus />
                    </button>
                  )}
                </div>
                {arr.length ? (
                  peerRows(arr).map(({ task, depth }) => row(task, false, depth))
                ) : (
                  <button className="partAdd" onClick={create}>
                    <Plus />
                    {s === 'any' ? '添加不限时段的计划' : '添加' + slots[s] + '计划'}
                  </button>
                )}
              </section>
            )
          })}
        {p.part && (
          <button className="allParts link" onClick={() => p.selectPart('')}>
            <CalendarDays />
            查看全天安排
          </button>
        )}
      </div>
    )
  if (span === 'week')
    return (
      <>
        {p.goals(period)}
        <div className="weekGrid">
          {range(7).map((i) => {
            const d = addDays(from, i)
            return (
              <section className={d === today() ? 'current' : ''} key={d}>
                <button className="dayLabel" onClick={() => go('day', d)}>
                  周{dayNames[i]} <b>{Number(d.slice(-2))}</b>
                </button>
                {parts.map((s) => {
                  const Icon = slotIcon[s]
                  return (
                    <div key={s} className={'weekSlot ' + s} {...dropZone(p, d, s)}>
                      <button onClick={() => add({ span: 'day', date: d, slot: s })}>
                        <Icon />
                        {s === 'any' ? '全天' : slots[s]}
                        <Plus />
                      </button>
                      {peerRows(
                        items.filter((t) => t.span === 'day' && t.date === d && t.slot === s),
                      ).map(({ task, depth }) => row(task, true, depth))}
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
      </>
    )
  if (span === 'month')
    return (
      <PeriodPages
        p={p}
        goals={p.goals(period)}
        calendar={
          <div className="monthGrid">
            {dayNames.map((l) => (
              <b key={l}>周{l}</b>
            ))}
            {gridDays(date).map((d) => {
              const arr = items.filter((t) => t.span === 'day' && t.date === d)
              return (
                <section
                  key={d}
                  className={
                    (d === today() ? 'current ' : '') +
                    (d.slice(0, 7) !== date.slice(0, 7) ? 'mutedDay' : '')
                  }
                  {...dropZone(p, d)}
                >
                  <div className="line">
                    <button onClick={() => go('day', d)}>{Number(d.slice(-2))}</button>
                    <button
                      className="icon"
                      title={md(d) + '添加计划'}
                      onClick={() => add({ span: 'day', date: d })}
                    >
                      <Plus />
                    </button>
                  </div>
                  {peerRows(arr)
                    .slice(0, 3)
                    .map(({ task, depth }) => row(task, true, depth))}
                  {arr.length > 3 && (
                    <button className="more" onClick={() => go('day', d)}>
                      还有 {arr.length - 3} 项
                    </button>
                  )}
                </section>
              )
            })}
          </div>
        }
      />
    )
  if (span === 'quarter') return <PeriodPages p={p} goals={p.goals(period)} />
  const unit = 'quarter'
  return (
    <>
      {p.goals(period)}
      <div className="largeGrid byYear">
        {range(4).map((i) => {
          const start = addMonths(from, 3 * i)
          const ts = group(unit, start).filter((t) => t.span !== 'range'),
            done = ts.filter((t) => t.done).length
          const month = Number(start.slice(5, 7))
          const visibleCount = Math.max(5, ts.filter((t) => t.span === unit).length)
          return (
            <section key={start}>
              <div className="line">
                <button className="periodLink" onClick={() => go(unit, start)}>
                  {'第' + (i + 1) + '季度'}
                  <ChevronRight />
                </button>
                <small>
                  {done} / {ts.length}
                </small>
                <button
                  className="icon"
                  title="添加这段时间的计划"
                  onClick={() => add({ span: unit, date: start })}
                >
                  <Plus />
                </button>
              </div>
              <div className="meter">
                <div style={{ width: (ts.length ? (100 * done) / ts.length : 0) + '%' }} />
              </div>
              <div className="monthLinks">
                {range(3).map((n) => (
                  <button key={n} onClick={() => go('month', addMonths(start, n))}>
                    {month + n}月 <small>{group('month', addMonths(start, n)).length} 项</small>
                  </button>
                ))}
              </div>
              {peerRows(ts.sort((a, b) => Number(b.span === unit) - Number(a.span === unit)))
                .slice(0, visibleCount)
                .map(({ task, depth }) => row(task, false, depth))}
              {ts.length > visibleCount && (
                <button className="more" onClick={() => go(unit, start)}>
                  查看全部 {ts.length} 项 <ArrowUpRight />
                </button>
              )}
              {!ts.length && (
                <button className="blank" onClick={() => add({ span: unit, date: start })}>
                  <Plus />
                  添加季度计划
                </button>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
export function Rail(p: PlannerProps) {
  // Preview rows already act as a single button opening the plan.
  function listPreview(t: Task) {
    const list = p.listsById.get(t.list)
    return (
      list && (
        <span className="cat" title={list.name} style={{ '--list-color': list.color } as CSSProperties}>
          <i style={{ background: list.color }} />
          <span>{list.name}</span>
        </span>
      )
    )
  }
  const { tasks, date, go, add, edit } = p
  const [month, set] = useState(date)
  useEffect(() => set(date), [date])
  const upcoming = tasks
    .filter((t) => t.deadline && !t.done && t.deadline <= addDays(today(), 6))
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
  const forgotten = tasks.filter((t) => !t.done && ends(t) && ends(t) < today() && !late(t))
  return (
    <aside className="rail">
      <div className="mini">
        <div className="miniHead">
          <b>{periodLabel('month', month)}</b>
          <span className="fill" />
          <button className="icon" title="上个月" onClick={() => set(addMonths(month, -1))}>
            <ChevronLeft />
          </button>
          <button className="icon" title="下个月" onClick={() => set(addMonths(month, 1))}>
            <ChevronRight />
          </button>
        </div>
        <div className="miniGrid">
          {dayNames.map((l) => (
            <small key={l}>{l}</small>
          ))}
          {gridDays(month).map((d) => (
            <button
              key={d}
              title={d}
              className={
                (d === date ? 'selected ' : d === today() ? 'now ' : '') +
                (d.slice(0, 7) === month.slice(0, 7) ? '' : 'out ') +
                (tasks.some((t) => !t.done && ((t.date === d && t.span === 'day') || t.deadline === d))
                  ? 'marked'
                  : '')
              }
              onClick={() => go('day', d)}
              {...dropZone(p, d)}
            >
              {Number(d.slice(-2))}
            </button>
          ))}
        </div>
      </div>
      <div className="related">
        <h3>
          <Layers3 />
          各级计划
        </h3>
        {(['year', 'quarter', 'month', 'week'] as Span[]).map((s, i) => {
          const all = peerRows(tasks.filter((t) => t.span === s && inPeriod(t, s, date)))
              .filter((r) => !r.depth)
              .map((r) => r.task),
            todo = all.filter((t) => !t.done)
          const start = bounds(s, date)[0]
          const name = [
            date.slice(0, 4) + ' 年',
            '第 ' + Math.ceil(Number(date.slice(5, 7)) / 3) + ' 季度',
            Number(date.slice(5, 7)) + ' 月',
            md(start) + ' 起',
          ][i]
          return (
            <div className="relatedItem" key={s}>
              <div className="line">
                <button className="levelBtn" onClick={() => go(s, date)} title={periodLabel(s, date)}>
                  <span className={'lvl lv' + i}>{spans[s]}</span>
                  <span>{name}</span>
                  <small>{all.length ? all.length - todo.length + ' / ' + all.length : '未安排'}</small>
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={'新建' + spans[s] + '计划'}
                  onClick={() => add({ span: s, date })}
                >
                  <Plus />
                </button>
              </div>
              {todo.slice(0, 2).map((t) => (
                <button
                  key={t.id}
                  className="relatedTask goalTitle"
                  data-goal-id={acceptsPlans(t) ? t.id : undefined}
                  data-plan-id={t.id}
                  draggable
                  onClick={() => edit(t)}
                >
                  <span>{t.title}</span>
                  {listPreview(t)}
                </button>
              ))}
            </div>
          )
        })}
      </div>
      <div className="deadlines">
        <h3>
          <CalendarClock />
          临近截止
        </h3>
        {upcoming.slice(0, 4).map((t) => (
          <button key={t.id} onClick={() => edit(t)}>
            <span>{t.title}</span>
            {listPreview(t)}
            <small className={late(t) ? 'danger' : ''}>{short(t.deadline)}</small>
          </button>
        ))}
        {!upcoming.length && <p>近 7 天没有待截止的计划</p>}
        {upcoming.length > 4 && (
          <button className="link" onClick={() => p.see('due')}>
            查看全部 {upcoming.length} 项
          </button>
        )}
        {forgotten.length > 0 && (
          <button className="link" onClick={() => p.see('past')}>
            <Milestone />
            {forgotten.length} 项往期计划待处理 <ChevronRight />
          </button>
        )}
      </div>
    </aside>
  )
}
