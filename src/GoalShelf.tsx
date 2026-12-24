import { useState, useMemo, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Link2,
  Link2Off,
  Plus,
  Search,
  Star,
  Target,
  X,
} from 'lucide-react'
import type { Task, List, Span } from './types'
import { Dialog } from './Editor'
import { progress, bounds } from './model'
import { canAttach, overlaps, acceptsPlans, type LinkChanges } from './hierarchy'
import { spans, sortTasks, when } from './format'

const nextLabel: Partial<Record<Span, string>> = {
  week: '日计划',
  month: '周计划',
  quarter: '月计划',
  year: '季度目标',
  range: '日计划',
}
const smaller: Partial<Record<Span, Span>> = {
  week: 'day',
  month: 'week',
  quarter: 'month',
  year: 'quarter',
}
const captions: Partial<Record<Span, string>> = {
  week: '本周计划',
  month: '本月目标',
  quarter: '季度目标',
  year: '年度目标',
}
const periodType = (span: Span) =>
  span === 'inbox'
    ? '收集箱'
    : span === 'range'
      ? '自定义'
      : span === 'quarter'
        ? '季度目标'
        : spans[span] + '计划'

function childDate(t: Task) {
  if (t.span !== 'week' && t.span !== 'range') return when(t)
  const [from, to] = bounds(t.span, t.date, t.end)
  const stamp = (date: string) => Number(date.slice(5, 7)) + '/' + Number(date.slice(8))
  return from.slice(0, 4) === to.slice(0, 4) ? stamp(from) + ' – ' + stamp(to) : when(t)
}

type ShelfProps = {
  span: Span
  goals: Task[]
  all: Task[]
  visible: ReadonlySet<string>
  lists: ReadonlyMap<string, List>
  edit: (t: Task) => void
  checkbox: (t: Task) => ReactNode
  add: () => void
  mark: (t: Task) => void
  seeList: (id: string) => void
  manage: (t: Task) => void
  unlink: (child: Task, goal: Task) => void
}

type BranchProps = {
  props: ShelfProps
  goal: Task
  byParent: Map<string, Task[]>
  onShelf: Set<string>
  parent?: Task
}
function GoalEntry({ goal, props, byParent, onShelf, parent }: BranchProps) {
  const children = byParent.get(goal.id) ?? []
  const [collapsed, fold] = useState(false)
  const [allRows, expand] = useState(false)
  const { all, lists, edit, checkbox, manage, mark, unlink, seeList, visible } = props
  const cat = lists.get(goal.list)
  const count = children.length ? progress(all, goal.id) : null
  const shown = children.filter((t) => visible.has(t.id))
  const hidden = children.length - shown.length
  // A nested goal has no other row on this shelf. Keep it in the preview.
  const preview = shown.filter((t, i) => i < 3 || onShelf.has(t.id))
  const extra = shown.length - preview.length
  return (
    <div className={'goalEntry' + (goal.done ? ' isDone' : '')}>
      <div
        className={parent ? 'goalChild peerGoal' + (goal.done ? ' completed' : '') : 'goalSummary'}
        draggable
        data-plan-id={goal.id}
        data-goal-id={acceptsPlans(goal) ? goal.id : undefined}
      >
        {checkbox(goal)}
        <button className="goalTitle" title={goal.title} onClick={() => edit(goal)}>
          {goal.span === 'range' && <small>{when(goal)}</small>}
          <span>{goal.title}</span>
        </button>
        <div className="goalTools">
          {!parent && cat && (
            <button className="cat" title={cat.name} onClick={() => seeList(cat.id)}>
              <i style={{ background: cat.color }} />
              <span>{cat.name}</span>
            </button>
          )}
          {count && (
            <button
              className="goalProgress"
              aria-expanded={!collapsed}
              title={(collapsed ? '展开子计划' : '收起子计划') + ' · 进度按最下级任务统计'}
              aria-label={goal.title + '，最下级任务已完成 ' + count.done + ' / ' + count.total + ' 项'}
              onClick={() => fold(!collapsed)}
            >
              <span className="goalTrack">
                <i style={{ width: (100 * count.done) / count.total + '%' }} />
              </span>
              {count.done}/{count.total}
              {collapsed ? <ChevronRight /> : <ChevronDown />}
            </button>
          )}
          {acceptsPlans(goal) && (
            <button
              className="goalConnect"
              title="关联已有计划或新建子计划"
              aria-label={'关联子计划 · ' + goal.title}
              onClick={() => {
                fold(false)
                manage(goal)
              }}
            >
              <Link2 />
              关联
            </button>
          )}
          {parent ? (
            <button
              className="icon"
              aria-label={'解除关联 · ' + goal.title}
              title="解除关联，保留原计划"
              onClick={() => unlink(goal, parent)}
            >
              <Link2Off />
            </button>
          ) : (
            <button
              className={'icon goalStar' + (goal.starred ? ' gold' : '')}
              onClick={() => mark(goal)}
              title={goal.starred ? '取消重要' : '标为重要'}
            >
              <Star fill={goal.starred ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
      </div>
      {count && !collapsed && (
        <div className="goalChildren">
          {(allRows ? shown : preview).map((t) =>
            onShelf.has(t.id) ? (
              <GoalEntry
                key={t.id}
                parent={goal}
                goal={t}
                props={props}
                byParent={byParent}
                onShelf={onShelf}
              />
            ) : (
              <div
                key={t.id}
                className={'goalChild' + (t.done ? ' completed' : '')}
                data-plan-id={t.id}
                data-goal-id={acceptsPlans(t) ? t.id : undefined}
                draggable
              >
                {checkbox(t)}
                <button className="goalTitle" onClick={() => edit(t)} title={t.title}>
                  <span>{t.title}</span>
                </button>
                <small title={when(t)}>{childDate(t)}</small>
                <button
                  className="icon"
                  aria-label={'解除关联 · ' + t.title}
                  title="解除关联，保留原计划"
                  onClick={() => unlink(t, goal)}
                >
                  <Link2Off />
                </button>
              </div>
            ),
          )}
          {extra > 0 && (
            <button className="goalExpand" onClick={() => expand(!allRows)}>
              {allRows ? '收起部分子计划' : '查看其余 ' + extra + ' 项'}
            </button>
          )}
          {!!hidden && (
            <button className="goalExpand" onClick={() => manage(goal)}>
              另有 {hidden} 项不在当前视图
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function GoalShelf(props: ShelfProps) {
  const { span, all, goals: candidates, add } = props
  const onShelf = new Set(candidates.map((t) => t.id))
  const goals = candidates.filter((t) => !onShelf.has(t.parent))
  const byParent = useMemo(() => {
    const groups = new Map<string, Task[]>()
    for (const t of all)
      if (t.parent && !t.deleted) {
        const group = groups.get(t.parent) || []
        group.push(t)
        groups.set(t.parent, group)
      }
    for (const group of groups.values()) group.sort(sortTasks)
    return groups
  }, [all])
  const title = captions[span] || '本期计划'
  const done = goals.filter((t) => t.done).length
  return (
    <section className="goalShelf own" aria-label={title}>
      <div className="goalTop">
        <Target />
        <h3>{title}</h3>
        {goals.length > 0 && (
          <small>
            {done} / {goals.length}
          </small>
        )}
        <span className="fill" />
        {goals.length > 0 && (
          <span className="goalHint">
            <span className="goalTouchHint">长按标题，</span>可拖入同级或更小的计划，也可点「关联」
          </span>
        )}
        <button className="goalAdd" title={'添加' + title} onClick={add}>
          <Plus />
          添加{span === 'month' ? '月目标' : span === 'year' ? '年度目标' : periodType(span)}
        </button>
      </div>
      {goals.map((t) => (
        <GoalEntry key={t.id} goal={t} byParent={byParent} onShelf={onShelf} props={props} />
      ))}
      {!goals.length && (
        <button className="goalEmpty" onClick={add}>
          写下{title}，再关联已有的{nextLabel[span]}
          <ChevronRight />
        </button>
      )}
    </section>
  )
}

export function LinkDialog({
  goal,
  tasks,
  index,
  lists,
  close,
  apply,
  create,
}: {
  goal: Task
  tasks: Task[]
  index: ReadonlyMap<string, Task>
  lists: ReadonlyMap<string, List>
  close: () => void
  apply: (changes: LinkChanges) => void
  create: () => void
}) {
  const [search, query] = useState('')
  const [allTime, scope] = useState(false)
  const [changed, set] = useState(new Map<string, boolean>())
  const selected = (t: Task) => changed.get(t.id) ?? t.parent === goal.id
  const candidates = useMemo(
    () =>
      tasks
        .filter((t) => t.parent === goal.id || canAttach(index, t.id, goal.id))
        .sort(
          (a, b) =>
            Number(b.parent === goal.id) - Number(a.parent === goal.id) ||
            Number(b.span === smaller[goal.span]) - Number(a.span === smaller[goal.span]) ||
            sortTasks(a, b),
        ),
    [tasks, index, goal],
  )
  const text = search.trim().toLowerCase()
  const choices = candidates.filter(
    (t) =>
      (allTime || t.parent === goal.id || changed.has(t.id) || overlaps(goal, t)) &&
      [t.title, when(t), lists.get(t.list)?.name, ...t.tags].join(' ').toLowerCase().includes(text),
  )
  const picked = candidates.filter(selected)
  const linked = picked.length
  const willFinish = linked > 0 && !goal.done && picked.every((t) => !!t.done)
  const moved = candidates.filter((t) => changed.get(t.id) && t.parent && t.parent !== goal.id).length
  function toggle(t: Task) {
    const next = new Map(changed)
    if (next.has(t.id)) next.delete(t.id)
    else next.set(t.id, t.parent !== goal.id)
    set(next)
  }
  return (
    <Dialog label="关联子计划" close={close}>
      <div className="goalPicker">
        <div className="pickerGoal">
          <Target />
          <strong>{goal.title}</strong>
        </div>
        <div className="pickerSearch">
          <Search />
          <input
            aria-label="搜索可关联计划"
            value={search}
            onChange={(e) => query(e.target.value)}
            placeholder="搜索标题、清单或标签"
          />
          {search && (
            <button className="icon" aria-label="清空搜索" onClick={() => query('')}>
              <X />
            </button>
          )}
          <select
            aria-label="关联范围"
            value={allTime ? 'all' : 'period'}
            onChange={(e) => scope(e.target.value === 'all')}
          >
            <option value="period">本期</option>
            <option value="all">所有时间</option>
          </select>
        </div>
        <div className="pickerOptions">
          {choices.map((t) => {
            const cat = lists.get(t.list)
            const old = t.parent !== goal.id && index.get(t.parent)
            return (
              <button
                className="pickerOption"
                data-candidate-id={t.id}
                type="button"
                key={t.id}
                aria-pressed={selected(t)}
                onClick={() => toggle(t)}
              >
                <span className="pickerCheck">{selected(t) && <Check />}</span>
                <span>
                  <strong className={t.done ? 'strike' : ''}>{t.title}</strong>
                  <small>
                    {!parent && cat && (
                      <>
                        <i style={{ background: cat.color }} />
                        {cat.name} ·{' '}
                      </>
                    )}
                    {periodType(t.span)} · {when(t)}
                  </small>
                  {old && (
                    <small className="previousGoal">
                      {selected(t) ? '将从「' : '当前上级「'}
                      {old.title}
                      {selected(t) ? '」移入' : '」'}
                    </small>
                  )}
                </span>
              </button>
            )
          })}
          {!choices.length && (
            <p>
              {text
                ? '没有匹配的计划'
                : allTime
                  ? '暂无可关联的计划'
                  : '本期没有可选计划，可切换到「所有时间」。'}
            </p>
          )}
        </div>
        <div className="pickerNote" role="status">
          {moved ? '有 ' + moved + ' 项将改换上级。' : ''}
          {willFinish
            ? '所选子计划均已完成，保存后上级也会完成。'
            : '取消勾选只解除关联，原计划和时间保留。'}
        </div>
      </div>
      <div className="footer linkFooter">
        {!changed.size && (
          <button className="link" onClick={create}>
            <Plus />
            新建子计划
          </button>
        )}
        <span className="fill" />
        <button onClick={close}>取消</button>
        <button className="primary" disabled={!changed.size} onClick={() => apply(changed)}>
          保存关联{linked ? ' (' + linked + ')' : ''}
        </button>
      </div>
    </Dialog>
  )
}
