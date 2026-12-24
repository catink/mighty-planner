import { peerRows } from './hierarchy'
import { useState, type ReactNode } from 'react'
import { CalendarDays, CalendarRange, ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { md, range } from './format'
import { addDays, addMonths, bounds, inPeriod, periodLabel, today } from './model'
import type { PlannerProps } from './Planner'
import type { Task } from './types'
import './period-pages.css'

type Props = {
  p: PlannerProps
  goals: ReactNode
  calendar?: ReactNode
}

function countDone(items: Task[]) {
  return items.filter((t) => t.done).length
}

// Keep this month selected when a Monday falls in the preceding month.
function MonthWeeks({ p, first, last }: { p: PlannerProps; first: string; last: string }) {
  const [expanded, expand] = useState(false)
  const now = today()
  const [monday] = bounds('week', first)
  const targets = p.items.filter((t) => t.span === 'week')
  const weeks = range(6)
    .map((i) => addDays(monday, i * 7))
    .filter((start) => start >= monday && start <= last)
    .map((start) => {
      const sunday = addDays(start, 6)
      const end = sunday < start ? last : sunday
      const current = start <= now && now <= end
      const anchor = current && now >= first && now <= last ? now : start < first ? first : start
      const tasks = targets.filter((t) => start <= t.date && t.date <= end)
      return {
        start,
        end,
        current,
        anchor,
        tasks,
        quiet: !tasks.length && !current && !(start <= p.date && p.date <= end),
      }
    })
  const hasEmpty = weeks.some((week) => week.quiet)
  return (
    <div className={'monthWeeks' + (expanded ? ' weeksExpanded' : '')}>
      <div className="periodSectionHead">
        <CalendarRange />
        <h3>周计划</h3>
        {targets.length > 0 && (
          <small>
            已完成 {countDone(targets)} / {targets.length}
          </small>
        )}
        {hasEmpty && (
          <button
            type="button"
            className="weekDisclosure"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? '收起空周' : '展开全部'} <ChevronDown />
          </button>
        )}
      </div>
      <div className="monthWeekTrack">
        {weeks.map(({ start, end, current, anchor, tasks, quiet }) => {
          const fullDates = periodLabel('week', anchor)
          const dates =
            md(start) +
            ' – ' +
            (start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8)) + '日' : md(end))
          return (
            <div
              key={start}
              className={'monthWeek' + (current ? ' thisWeek' : '') + (quiet ? ' emptyWeek' : '')}
            >
              <div className="monthWeekHead">
                <button
                  type="button"
                  title={'查看' + fullDates + '的周计划'}
                  onClick={() => p.go('week', anchor)}
                >
                  {dates}
                  <ChevronRight />
                  {current && <small>本周</small>}
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={'添加周计划 · ' + fullDates}
                  title={'添加周计划 · ' + fullDates}
                  onClick={() => p.add({ span: 'week', date: anchor })}
                >
                  <Plus />
                </button>
              </div>
              {peerRows(tasks).map(({ task, depth }) => p.row(task, false, depth))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MonthPage({ p, goals, calendar }: Props) {
  const [first, last] = bounds('month', p.date)
  const planned = new Set(p.items.filter((t) => t.span === 'day').map((t) => t.date))
  return (
    <div className="monthPage">
      {goals}
      <div className="monthColumns">
        <MonthWeeks key={first} p={p} first={first} last={last} />
        <div className="monthDates">
          <div className="periodSectionHead">
            <CalendarDays />
            <h3>月历</h3>
            {planned.size > 0 && <small>{planned.size} 天有安排</small>}
          </div>
          {calendar}
        </div>
      </div>
    </div>
  )
}

// A cross-month week is shown once in this quarter. Each monthly calendar still
// includes every week that overlaps it, in line with the rest of the planner.
function QuarterPage({ p, goals }: Props) {
  const [first, last] = bounds('quarter', p.date)
  const now = today()
  const buckets = range(3).map((i) => ({
    start: addMonths(first, i),
    targets: [] as Task[],
    weeks: [] as Task[],
    days: [] as Task[],
  }))
  const monthly = p.items.filter((t) => t.span === 'month')
  const parents = new Map(monthly.map((t) => [t.id, t.date]))
  for (const t of p.items) {
    if (t.span !== 'month' && t.span !== 'week' && t.span !== 'day') continue
    const parentMonth = t.span === 'week' && parents.get(t.parent)
    const date = parentMonth && inPeriod(t, 'month', parentMonth) ? parentMonth : t.date
    const anchor = date < first ? first : date > last ? last : date
    const index = Number(anchor.slice(5, 7)) - Number(first.slice(5, 7))
    const bucket = buckets[index]
    if (t.span === 'month') bucket.targets.push(t)
    else if (t.span === 'week') bucket.weeks.push(t)
    else bucket.days.push(t)
  }
  return (
    <div className="quarterPage">
      {goals}
      <div className="periodSectionHead">
        <CalendarRange />
        <h3>月度目标</h3>
        {monthly.length > 0 && (
          <small>
            已完成 {countDone(monthly)} / {monthly.length}
          </small>
        )}
      </div>
      <div className="largeGrid quarterMonths">
        {buckets.map(({ start, targets, weeks, days }) => {
          const month = Number(start.slice(5, 7)) + '月'
          const current = start.slice(0, 7) === now.slice(0, 7)
          const anchor = current ? now : start
          const addLabel = '添加' + month + '目标'
          const done = countDone(targets)
          const hasPlans = weeks.length + days.length > 0
          return (
            <section key={start} className={'quarterMonth' + (current ? ' thisMonth' : '')}>
              <div className="quarterMonthHead">
                <svg className="quarterHills" viewBox="0 0 145 54" aria-hidden="true">
                  <circle cx="96" cy="19" r="12" opacity=".13" />
                  <path d="M0 54 Q32 50 63 32 T145 30 V54Z" opacity=".1" />
                  <path d="M32 54 Q60 41 86 43 T145 18 V54Z" opacity=".14" />
                  <path d="M78 54 Q118 36 145 46 V54Z" opacity=".18" />
                </svg>
                <button type="button" className="periodLink" onClick={() => p.go('month', anchor)}>
                  {month}
                  <ChevronRight />
                </button>
                {current && <small>本月</small>}
                <button
                  type="button"
                  className="quarterAdd"
                  title={addLabel}
                  aria-label={addLabel}
                  onClick={() => p.add({ span: 'month', date: anchor })}
                >
                  <Plus />
                  {!targets.length && '添加目标'}
                </button>
              </div>
              {targets.length > 0 && (
                <div className="quarterProgress">
                  <div className="meter">
                    <div style={{ width: (100 * done) / targets.length + '%' }} />
                  </div>
                  <small>
                    完成 {done} / {targets.length}
                  </small>
                </div>
              )}
              {peerRows(targets).map(({ task, depth }) => p.row(task, false, depth))}
              {hasPlans && (
                <details className="quarterAgenda">
                  <summary>
                    {weeks.length > 0 && <span>周计划 {weeks.length}</span>}
                    {days.length > 0 && <span>日计划 {days.length}</span>}
                    <ChevronDown />
                  </summary>
                  {peerRows(weeks).map(({ task, depth }) => p.row(task, false, depth))}
                  {peerRows(days).map(({ task, depth }) => p.row(task, false, depth))}
                </details>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function PeriodPages(props: Props) {
  return props.p.span === 'month' ? <MonthPage {...props} /> : <QuarterPage {...props} />
}
