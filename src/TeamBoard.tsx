import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Flag,
  ListChecks,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { addDays, addMonths, bounds, inPeriod, newTask, parseQuick, periodLabel, today } from './model'
import { md, short, slots, spans, urgency } from './format'
import type { Slot, Span } from './types'
import type { Team, TeamTask } from './team'
import './team-board.css'

type Props = {
  team: Team
  me: string
  busy: boolean
  run: (payload: Record<string, unknown>) => Promise<boolean>
}
type Draft = Pick<
  TeamTask,
  'title' | 'notes' | 'span' | 'date' | 'end' | 'slot' | 'priority' | 'assignee'
>
type Period = Span | 'all'
const periods: Record<Period, string> = { all: '全部', ...spans }
const keys = <T extends string>(dict: Record<T, string>) => Object.keys(dict) as T[]
const slotOrder = keys(slots)
const firstDay = (t: Draft) => bounds(t.span, t.date, t.end)[0] || '9999-12-31'
const dateText = (t: Draft) =>
  t.span === 'day'
    ? short(t.date) + ' · ' + slots[t.slot]
    : t.span === 'inbox'
      ? spans.inbox
      : periodLabel(t.span, t.date, t.end)
const displayName = (team: Team, id: string) =>
  id ? team.members.find((m) => m.id === id)?.name || '已离开成员' : '待分配'

// Only these eight fields are editable. Version, authors and completion are server-managed.
function fields({ title, notes, span, date, end, slot, priority, assignee }: Draft): Draft {
  return {
    title: title.trim(),
    notes,
    span,
    date: span === 'inbox' ? '' : date,
    end: span === 'range' ? end : '',
    slot: span === 'day' ? slot : 'any',
    priority,
    assignee,
  }
}

export function TeamBoard(props: Props) {
  // A draft or person filter from one team must never carry over to another.
  return <Board key={props.team.id} {...props} />
}

function Board({ team, me, busy, run }: Props) {
  const [period, choose] = useState<Period>('all')
  const [anchor, setAnchor] = useState('')
  const [until, setUntil] = useState('')
  const [slot, setSlot] = useState<Slot | ''>('')
  const [person, assign] = useState('*')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState<string | null>(null)
  const [quick, type] = useState('')
  const [editor, edit] = useState<{ task?: TeamTask; draft: Draft } | null>(null)
  const [notice, notify] = useState('')
  const role = team.members.find((m) => m.id === me)?.role
  const canWrite = !!role && role !== 'viewer'
  const date = anchor || today()
  const end = until >= date ? until : addDays(date, 6)
  const assignee = person === '*' || !team.members.some((m) => m.id === person) ? '' : person
  const q = search?.trim().toLowerCase()
  const filtered = team.tasks
    .filter(
      (t) =>
        (person === '*' || t.assignee === person) &&
        (!q || (t.title + ' ' + t.notes).toLowerCase().includes(q)) &&
        (period === 'all' || inPeriod(newTask(t), period, date, end)) &&
        (period !== 'day' || !slot || t.slot === slot),
    )
    .sort(
      (a, b) =>
        firstDay(a).localeCompare(firstDay(b)) ||
        slotOrder.indexOf(a.slot) - slotOrder.indexOf(b.slot) ||
        b.priority - a.priority ||
        b.updated - a.updated,
    )
  const completed = filtered.filter((t) => !!t.done).sort((a, b) => b.done - a.done)
  const pending = filtered.filter((t) => !t.done)
  const groups: [string, TeamTask[]][] = []
  if (status !== 'done') {
    if (period === 'day' && !slot) {
      for (const k of slotOrder) groups.push([slots[k], pending.filter((t) => t.slot === k)])
    } else groups.push(['待完成', pending])
  }
  if (status !== 'open') groups.push(['已完成', completed])
  const hasResults = groups.some(([, items]) => items.length)
  const span = period === 'all' ? 'day' : period
  const parsed = parseQuick(quick)
  // Keep details unsupported by the shared schema (e.g. tags and exact times) in the title.
  const draft = fields({
    title: (!parsed.time && !parsed.duration && !parsed.tags && parsed.title) || quick,
    notes: '',
    span: parsed.span || (parsed.slot ? 'day' : span),
    date: parsed.date || date,
    end,
    slot: parsed.slot || slot || 'any',
    priority: parsed.priority || 0,
    assignee,
  })

  function changePeriod(next: Period) {
    choose(next)
    setSlot('')
    notify('')
  }
  function shift(step: number) {
    if (period === 'day' || period === 'week')
      setAnchor(addDays(date, step * (period === 'day' ? 1 : 7)))
    else setAnchor(addMonths(date, step * (period === 'year' ? 12 : period === 'quarter' ? 3 : 1)))
  }
  function reset() {
    changePeriod('all')
    assign('*')
    setStatus('all')
    setSearch(null)
    setAnchor('')
    setUntil('')
  }
  async function create(task: Draft) {
    if (!task.title || busy) return false
    if (!(await run({ op: 'add', task }))) return false
    type('')
    if (status === 'done') setStatus('all')
    if (person !== '*' && person !== task.assignee) assign('*')
    if (q) setSearch(null)
    if (period !== 'all' && !inPeriod(newTask(task), period, date, end)) changePeriod('all')
    if (slot && slot !== task.slot) setSlot('')
    notify('已添加到' + dateText(task))
    return true
  }
  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => notify(''), 3000)
    return () => clearTimeout(id)
  }, [notice])
  return (
    <section className="tb-board" aria-label="团队事项">
      <div className="tb-heading">
        <h2>团队事项</h2>
        <div className="tb-progress">
          <span>
            已完成 {completed.length} / {filtered.length}
          </span>
          <progress value={completed.length} max={filtered.length || 1} aria-label="团队事项完成进度" />
        </div>
        {canWrite ? (
          <button className="primary tb-new" disabled={busy} onClick={() => edit({ draft })}>
            <Plus />
            新建事项
          </button>
        ) : (
          <span className="tb-readonly">仅查看</span>
        )}
      </div>
      <div className="tb-toolbar">
        <div className="tb-periods" role="group" aria-label="时间范围">
          {keys(periods).map((s) => (
            <button key={s} aria-pressed={s === period} onClick={() => changePeriod(s)}>
              {periods[s]}
            </button>
          ))}
        </div>
        <div className="tb-filters">
          <select aria-label="按负责人筛选" value={person} onChange={(e) => assign(e.target.value)}>
            <option value="*">所有成员</option>
            <option value={me}>我负责的</option>
            <option value="">待分配</option>
            {team.members
              .filter((m) => m.id !== me)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            {person !== '*' && person && !assignee && <option value={person}>已离开成员</option>}
          </select>
          <select aria-label="完成状态" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="open">待完成</option>
            <option value="done">已完成</option>
          </select>
          <button
            className="tb-square"
            aria-label={search === null ? '搜索团队事项' : '关闭搜索'}
            onClick={() => setSearch(search === null ? '' : null)}
          >
            {search === null ? <Search /> : <X />}
          </button>
        </div>
      </div>
      {search !== null && (
        <input
          className="tb-search"
          type="search"
          aria-label="搜索标题或备注"
          placeholder="搜索标题或备注"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
      )}
      {period !== 'all' && period !== 'inbox' && (
        <div className="tb-periodNav">
          {period === 'range' ? (
            <>
              <input
                aria-label="筛选开始日期"
                type="date"
                value={date}
                onChange={(e) => setAnchor(e.target.value)}
              />
              <span>至</span>
              <input
                aria-label="筛选结束日期"
                type="date"
                min={date}
                value={end}
                onChange={(e) => setUntil(e.target.value)}
              />
            </>
          ) : (
            <>
              <button className="tb-square" aria-label="上一期" onClick={() => shift(-1)}>
                <ChevronLeft />
              </button>
              <label className="tb-calendar">
                {period === 'day' && date.slice(0, 4) === today().slice(0, 4)
                  ? md(date)
                  : periodLabel(period, date)}
                <CalendarDays />
                <input
                  aria-label="选择日期"
                  type="date"
                  value={date}
                  onChange={(e) => setAnchor(e.target.value)}
                />
              </label>
              <button className="tb-square" aria-label="下一期" onClick={() => shift(1)}>
                <ChevronRight />
              </button>
              <button className="tb-current" onClick={() => setAnchor('')}>
                {{ day: '今天', week: '本周', month: '本月', quarter: '本季', year: '今年' }[period]}
              </button>
              {period === 'day' && (
                <select
                  aria-label="按时段筛选"
                  value={slot}
                  onChange={(e) => setSlot(e.target.value as Slot | '')}
                >
                  <option value="">全天</option>
                  {slotOrder.map((s) => (
                    <option key={s} value={s}>
                      {slots[s]}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      )}
      {canWrite && (
        <form
          className="tb-quick"
          onSubmit={(e) => {
            e.preventDefault()
            void create(draft)
          }}
        >
          <Plus />
          <input
            aria-label="快速添加团队事项"
            maxLength={120}
            value={quick}
            disabled={busy}
            placeholder="快速添加团队事项"
            onChange={(e) => type(e.target.value)}
            enterKeyHint="done"
          />
          <button
            type="submit"
            className="tb-square"
            disabled={busy || !draft.title}
            aria-label="添加事项"
          >
            <CornerDownLeft />
          </button>
        </form>
      )}
      {canWrite && draft.title && (
        <p className="tb-helper">
          {dateText(draft)} · {displayName(team, draft.assignee)}
          {draft.priority ? ' · ' + urgency[draft.priority] : ''}
        </p>
      )}
      {notice && (
        <p className="tb-helper" role="status">
          {notice}
        </p>
      )}
      {!hasResults && (
        <div className="tb-empty">
          <ListChecks />
          <h3>{team.tasks.length ? '当前筛选下没有事项' : '还没有团队事项'}</h3>
          {team.tasks.length ? (
            <button onClick={reset}>查看全部事项</button>
          ) : (
            <p>
              {canWrite
                ? '新建一项计划，和团队一起安排时间、分配任务。'
                : '团队添加事项后，会显示在这里。'}
            </p>
          )}
        </div>
      )}
      {groups.map(
        ([heading, items]) =>
          items.length > 0 && (
            <div key={heading} className="tb-group">
              <h3>
                {heading} <span>{items.length}</span>
              </h3>
              <ul>
                {items.map((t) => (
                  <li className={'tb-row' + (t.done ? ' tb-done' : '')} key={t.id}>
                    <button
                      className="tb-toggle"
                      aria-label={(t.done ? '重新打开 ' : '完成 ') + t.title}
                      disabled={!canWrite || busy}
                      onClick={() => run({ op: 'check', id: t.id, version: t.version, done: !t.done })}
                    >
                      <span>{!!t.done && <Check />}</span>
                    </button>
                    <button
                      className="tb-info"
                      aria-label={t.title}
                      onClick={() => edit({ task: t, draft: fields(t) })}
                    >
                      <span className="tb-body">
                        <span className="tb-title">
                          {t.priority > 0 && (
                            <Flag
                              className={'tb-flag tb-p' + t.priority}
                              aria-label={urgency[t.priority]}
                            />
                          )}
                          {t.title}
                        </span>
                        <span className="tb-meta">
                          {dateText(t)}
                          {t.done ? ' · ' + displayName(team, t.doneBy) + ' 已完成' : ''}
                        </span>
                      </span>
                      <span
                        className={'tb-person' + (t.assignee === me ? ' tb-me' : '')}
                        title={displayName(team, t.assignee)}
                      >
                        <UserRound />
                        <span>{t.assignee === me ? '我' : displayName(team, t.assignee)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      {editor && (
        <TaskDialog
          {...{ team, me, busy, run, canWrite, create, role }}
          source={editor.task}
          initial={editor.draft}
          close={() => edit(null)}
        />
      )}
    </section>
  )
}

type EditorProps = Props & {
  source?: TeamTask
  initial: Draft
  close: () => void
  create: (task: Draft) => Promise<boolean>
  canWrite: boolean
  role?: Team['members'][number]['role']
}
function TaskDialog({
  team,
  me,
  busy,
  run,
  source,
  initial,
  close,
  create,
  canWrite,
  role,
}: EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [task, set] = useState(initial)
  const [original, remember] = useState(source)
  const [confirm, ask] = useState(false)
  const [failed, fail] = useState(false)
  const warning = useRef<HTMLDivElement>(null)
  const live = original ? team.tasks.find((t) => t.id === original.id) : undefined
  const stale = original && original.version !== live?.version
  const label = !canWrite ? '事项详情' : original ? '编辑事项' : '新建事项'
  const canDelete = original && (original.createdBy === me || role === 'owner' || role === 'admin')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    if (confirm || stale || failed) warning.current?.scrollIntoView({ block: 'nearest' })
  }, [confirm, stale, failed])
  function change(patch: Partial<Draft>) {
    set((s) => ({ ...s, ...patch }))
    ask(false)
    fail(false)
  }
  async function submit(remove = false) {
    if (busy || !canWrite || stale) return
    const data = fields(task)
    if (original) {
      const payload = { id: original.id, version: original.version }
      if (await run(remove ? { ...payload, op: 'delete' } : { ...payload, op: 'edit', task: data }))
        close()
      else fail(true)
    } else if (await create(data)) close()
    else fail(true)
  }
  const missing = !!task.assignee && !team.members.some((m) => m.id === task.assignee)
  const invalidRange = task.span === 'range' && task.end < task.date
  return (
    <dialog
      ref={dialog}
      className="tb-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!confirm && task.title.trim() && !missing && !invalidRange) void submit()
        }}
      >
        <div className="tb-dialogHead">
          <h2>{label}</h2>
          <button className="tb-square" disabled={busy} type="button" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="tb-scroll">
          {!canWrite && original ? (
            <div className="tb-view">
              <h3>{task.title}</h3>
              <p>
                {dateText(task)} · {urgency[task.priority]}
              </p>
              <p>负责人　{displayName(team, task.assignee)}</p>
              {task.notes && <p className="tb-notes">{task.notes}</p>}
            </div>
          ) : (
            <fieldset disabled={busy || !canWrite || confirm}>
              <label className="tb-full">
                事项名称
                <input
                  required
                  maxLength={120}
                  aria-label="事项名称"
                  readOnly={!!stale}
                  value={task.title}
                  onChange={(e) => change({ title: e.target.value })}
                  placeholder="输入事项名称"
                  autoFocus={!original}
                />
              </label>
              <label>
                负责人
                <select
                  aria-label="负责人"
                  disabled={!!stale}
                  value={task.assignee}
                  onChange={(e) => change({ assignee: e.target.value })}
                >
                  <option value="">待分配</option>
                  {missing && (
                    <option value={task.assignee} disabled>
                      已离开成员
                    </option>
                  )}
                  {team.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.id === me ? '（我）' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                优先级
                <select
                  aria-label="优先级"
                  disabled={!!stale}
                  value={task.priority}
                  onChange={(e) => change({ priority: Number(e.target.value) as Draft['priority'] })}
                >
                  {urgency.map((s, i) => (
                    <option value={i} key={i}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                计划周期
                <select
                  aria-label="计划周期"
                  disabled={!!stale}
                  value={task.span}
                  onChange={(e) => {
                    const span = e.target.value as Span
                    const date = task.date || today()
                    change({ span, date, end: span === 'range' ? task.end || date : '' })
                  }}
                >
                  {keys(spans).map((k) => (
                    <option key={k} value={k}>
                      {spans[k]}
                    </option>
                  ))}
                </select>
              </label>
              {task.span !== 'inbox' && (
                <label>
                  {task.span === 'range' ? '开始日期' : '日期'}
                  <input
                    type="date"
                    disabled={!!stale}
                    required
                    value={task.date}
                    onChange={(e) => change({ date: e.target.value })}
                  />
                </label>
              )}
              {task.span === 'range' && (
                <label>
                  结束日期
                  <input
                    type="date"
                    disabled={!!stale}
                    min={task.date}
                    required
                    value={task.end}
                    onChange={(e) => change({ end: e.target.value })}
                  />
                </label>
              )}
              {task.span === 'day' && (
                <label className="tb-full">
                  时段
                  <select
                    aria-label="时段"
                    disabled={!!stale}
                    value={task.slot}
                    onChange={(e) => change({ slot: e.target.value as Slot })}
                  >
                    {slotOrder.map((k) => (
                      <option key={k} value={k}>
                        {slots[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {task.span !== 'day' && task.span !== 'inbox' && task.date && (
                <p className="tb-full">{invalidRange ? '结束日期不能早于开始日期' : dateText(task)}</p>
              )}
              <label className="tb-full">
                备注
                <textarea
                  maxLength={2000}
                  rows={3}
                  aria-label="备注"
                  readOnly={!!stale}
                  value={task.notes}
                  onChange={(e) => change({ notes: e.target.value })}
                  placeholder={canWrite ? '补充说明或交付要求' : '暂无备注'}
                />
              </label>
            </fieldset>
          )}
          {original && (
            <div className="tb-history">
              <p>
                {displayName(team, original.createdBy)} 创建 · {displayName(team, original.updatedBy)}{' '}
                更新于 {new Date(original.updated).toLocaleString('zh-CN')}
              </p>
              {!!original.done && (
                <p>
                  {displayName(team, original.doneBy)} 完成于{' '}
                  {new Date(original.done).toLocaleString('zh-CN')}
                </p>
              )}
            </div>
          )}
          <div ref={warning}>
            {stale ? (
              <p className="tb-warning" role="alert">
                {live ? '其他成员已更新此项。请保留需要的文字，再载入新版。' : '此事项已被删除。'}
              </p>
            ) : missing && canWrite ? (
              <p className="tb-warning" role="alert">
                原负责人已离开，请重新分配。
              </p>
            ) : failed ? (
              <p className="tb-warning" role="alert">
                操作未完成，请检查网络及权限后重试。
              </p>
            ) : (
              confirm && (
                <p className="tb-warning" role="alert">
                  将从整个团队中删除这条事项，无法撤销。
                </p>
              )
            )}
          </div>
        </div>
        <div className="tb-actions">
          {stale && live && (
            <button
              type="button"
              onClick={() => {
                remember(live)
                set(fields(live))
                ask(false)
                fail(false)
              }}
            >
              载入新版
            </button>
          )}
          {canWrite && canDelete && !stale && !confirm && (
            <button
              disabled={busy}
              className="tb-remove"
              aria-label="删除事项"
              type="button"
              onClick={() => {
                fail(false)
                ask(true)
              }}
            >
              <Trash2 />
              删除
            </button>
          )}
          <span />
          <button
            type="button"
            disabled={busy}
            onClick={() => (confirm && canWrite && !stale ? ask(false) : close())}
          >
            {!canWrite || stale ? '返回列表' : '取消'}
          </button>
          {canWrite &&
            !stale &&
            (confirm ? (
              <button disabled={busy} type="button" className="tb-confirm" onClick={() => submit(true)}>
                确认删除
              </button>
            ) : (
              <button
                className="primary"
                type="submit"
                disabled={busy || !task.title.trim() || missing || invalidRange}
              >
                {original ? '保存修改' : '创建事项'}
              </button>
            ))}
        </div>
      </form>
    </dialog>
  )
}
