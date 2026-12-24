import { trial } from './trialMode'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  X,
  Star,
  Trash2,
  Plus,
  ArrowUpRight,
  Flag,
  Copy,
  Check,
  Play,
  CalendarDays,
  GitFork,
  Clock3,
  Ellipsis,
  Bell,
  Repeat2,
  Tags,
  ChevronRight,
} from 'lucide-react'
import { bounds, descendants, newTask, periodLabel, samePlanPeriod, slotFor, today } from './model'
import type { Task, Span, Slot, Data, Repeat } from './types'
import { levels, spans, slots, urgency, repeats, when, short, colors, clashes } from './format'
import { beijingDay, reminderMillis } from './beijing'
import { ListPicker } from './ListPicker'
import './reminder-editor.css'
import { ChildPicker, type ChildPeriod } from './ChildPeriod'

export function Dialog({
  children,
  close,
  wide = false,
  heading,
  actions,
  label,
}: {
  children: ReactNode
  close: () => void
  wide?: boolean
  heading?: ReactNode
  actions?: ReactNode
  label: string
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        role="dialog"
        aria-label={label}
        aria-modal="true"
        className={'dialog ' + (wide ? 'wide' : '')}
      >
        <div className="dialogHead">
          <b>{heading ?? label}</b>
          {actions}
          <button type="button" className="icon" onClick={close} aria-label="关闭">
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function Named({
  label,
  initial,
  save,
  close,
  remove,
}: {
  label: string
  initial?: { name: string; color: string }
  save: (title: string, color: string) => void
  close: () => void
  remove?: () => void
}) {
  const [name, set] = useState(initial?.name || ''),
    [color, choose] = useState(initial?.color || colors[0])
  return (
    <Dialog label={label} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) save(name.trim(), color)
        }}
      >
        <input
          autoFocus
          className="field"
          value={name}
          required
          placeholder="输入名称"
          onChange={(e) => set(e.target.value)}
        />
        <div className="palette">
          {colors.map((c) => (
            <button
              type="button"
              key={c}
              style={{ background: c }}
              onClick={() => choose(c)}
              aria-label={c}
            >
              {c === color && <Check />}
            </button>
          ))}
        </div>
        <div className="footer">
          {remove && (
            <button className="danger" type="button" onClick={remove}>
              删除
            </button>
          )}
          <span className="fill" />
          <button type="button" onClick={close}>
            取消
          </button>
          <button disabled={!name.trim()} className="primary">
            保存
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function ReminderPresets({ task, choose }: { task: Task; choose: (stamp: string) => void }) {
  const dayPlan = task.span === 'day'
  // Selecting a date only previews shortcuts. Never assign a reminder until the user picks a time.
  const chosenDay = task.remind.slice(0, 10)
  const [day, setDay] = useState(chosenDay || (dayPlan ? task.date : ''))
  useEffect(() => {
    setDay(task.remind.slice(0, 10) || (dayPlan ? task.date : ''))
  }, [task.remind, dayPlan, task.date])
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const id = window.setInterval(() => tick(Date.now()), 15000)
    return () => window.clearInterval(id)
  }, [])
  const times = [
    ['上午', '09:00'],
    ['下午', '14:00'],
    ['晚上', '19:00'],
  ]
  if (dayPlan && day && day === task.date && task.time) times.push(['开始时', task.time])
  const outdated = !!task.remind && reminderMillis(task.remind) <= now
  const hint = !day
    ? '先选日期，再点时段。'
    : day < beijingDay(now) || times.every(([, t]) => !(reminderMillis(day + 'T' + t) > now))
      ? '所选日期的快捷时间已过，请另选日期或自定义时间。'
      : day !== chosenDay && chosenDay
        ? '点选时段后才会替换原提醒。'
        : task.remind
          ? '提醒时间为北京时间 ' + task.remind.replace('T', ' ') + '。'
          : '点选时段设置提醒，不改变计划日期。'
  return (
    <div className="reminder-picks">
      <div className="reminder-options">
        <label>
          <span>
            快捷提醒<small id="reminder-zone">北京时间</small>
          </span>
          <input
            type="date"
            aria-label="快捷提醒日期"
            aria-describedby="reminder-zone reminder-help"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <div role="group" aria-label="快捷提醒时段" className="reminder-times">
          {times.map(([name, time]) => {
            const stamp = day + 'T' + time
            const at = reminderMillis(stamp)
            const disabled = !(at > now)
            return (
              <button
                key={name}
                type="button"
                aria-pressed={task.remind === stamp}
                title={
                  !day
                    ? '请先选择提醒日期'
                    : disabled
                      ? '该时间已过或不可用'
                      : '北京时间 ' + day + ' ' + time
                }
                disabled={disabled}
                onClick={() => {
                  const current = Date.now()
                  tick(current)
                  if (at > current) choose(stamp)
                }}
              >
                <span>{name}</span> {time}
              </button>
            )
          })}
        </div>
      </div>
      <p aria-live="polite">
        {hint} {task.done ? '本项已完成，不会提醒。' : outdated ? '原提醒已过期。' : ''}
      </p>
      <p id="reminder-help">
        {trial
          ? '这里可以试设北京时间提醒。体验版不发送通知。'
          : '个人计划在前台时会弹窗，Mac 支持系统通知。手机后台推送可在「设置与备份」中开启。'}
      </p>
    </div>
  )
}

type Panel = 'schedule' | 'alarm' | 'more'

export function Editor({
  task,
  openReminder = false,
  data,
  close,
  persist,
  remove,
  focus,
}: {
  task: Task
  openReminder?: boolean
  data: Data
  close: () => void
  persist: (t: Task, children: Task[], open?: Task) => void
  remove: () => void
  focus: (t: Task) => void
}) {
  // Board drops can open the editor with a proposed date already applied.
  // Keep the reminder tied to the period in which it was chosen until save.
  const original = data.tasks.find((x) => x.id === task.id)
  const [alarmPeriod, setAlarmPeriod] = useState(original ?? task)
  const [draft, set] = useState(task),
    [tags, setTags] = useState(task.tags.join(' ')),
    [sub, setSub] = useState(''),
    [choice, choose] = useState<ChildPeriod>(),
    [err, error] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const cleared = !!draft.remind && !samePlanPeriod(alarmPeriod, draft)
  const t = cleared ? { ...draft, remind: '' } : draft
  const [panel, show] = useState<Panel | null>(openReminder ? 'alarm' : null)
  const toggle = (next: Panel) => show(panel === next ? null : next)
  function invalid(message: string, group: Panel | null) {
    show(group)
    error(message)
  }
  const setT = (p: Partial<Task>) => {
    error('')
    if ((p.span && p.span !== t.span) || (p.date !== undefined && p.date !== t.date)) choose(undefined)
    if (p.remind !== undefined) setAlarmPeriod(draft)
    set((x) => ({ ...x, ...p }))
  }
  const exists = !!original
  const children = data.tasks.filter((x) => !x.deleted && x.parent === t.id)
  const exclude = new Set([t.id, ...descendants(data.tasks, t.id).map((x) => x.id)])
  const parents = data.tasks.filter((x) => !x.deleted && !exclude.has(x.id) && x.repeat === 'none')
  const isDay = t.span === 'day'
  const conflict = clashes(t, data.tasks)[0]
  const changeSpan = (span: Span) => {
    const date = span === 'inbox' ? '' : t.date || today()
    setT({
      span,
      date,
      end: span === 'range' ? t.end || date : '',
      ...(span !== 'day' ? { slot: 'any', time: '', repeat: 'none' } : {}),
    })
  }
  const target =
    t.span === 'week'
      ? choice
      : {
          span: levels[{ year: 3, quarter: 2, month: 1, day: 0, range: 0, inbox: 0 }[t.span]],
          date: t.date || today(),
        }
  function submit(open?: Task, action?: 'copy' | 'focus') {
    if (!t.title.trim()) {
      form.current?.querySelector<HTMLTextAreaElement>('.titleInput')?.focus()
      return error('请输入计划名称')
    }
    // A field in a collapsed section may still be incomplete. Reveal it before focusing.
    const field = form.current?.querySelector<HTMLInputElement>('input:invalid')
    if (field) {
      const section = field.closest<HTMLElement>('[data-panel]')?.dataset.panel as Panel
      invalid('请检查' + (field.getAttribute('aria-label') || '输入内容'), section)
      requestAnimationFrame(() => field.focus())
      return
    }
    const badYear = (date: string) => !!date && (!/^\d{4}-/.test(date) || date.startsWith('0000'))
    if ([t.date, t.end, t.deadline, t.remind].some(badYear))
      return invalid('日期年份请限定在 0001 到 9999 之间', badYear(t.remind) ? 'alarm' : 'schedule')
    if ((t.span !== 'inbox' && !t.date) || (t.span === 'range' && (!t.end || t.end < t.date)))
      return invalid('请选择有效的计划日期区间', 'schedule')
    if (t.remind && (t.remind !== task.remind || !samePlanPeriod(original ?? task, t))) {
      const at = reminderMillis(t.remind)
      if (!Number.isFinite(at)) return invalid('请选择有效的提醒日期和时间（北京时间）', 'alarm')
      if (at <= Date.now()) return invalid('提醒时间需要晚于现在', 'alarm')
    }
    const ready: Task = {
      ...t,
      title: t.title.trim(),
      tags:
        tags === task.tags.join(' ')
          ? task.tags
          : [...new Set(tags.split(/[，,;；#\s]+/).filter(Boolean))],
      anchor: t.date !== task.date || t.repeat !== task.repeat ? '' : task.anchor,
    }
    if (sub.trim() && !target) return invalid('请选择周任务或日任务', 'more')
    if (sub.trim() && !target?.date) return invalid('请选择日任务的日期', 'more')
    const next = sub
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((title) => newTask({ title, list: t.list, parent: t.id, ...target }))
    if (action === 'copy')
      open = newTask({
        ...ready,
        id: crypto.randomUUID(),
        title: ready.title + '（副本）',
        done: 0,
        created: Date.now(),
        remind: '',
        nextId: '',
        order: Date.now(),
      })
    persist(ready, next, open)
    if (action === 'focus') focus(ready)
  }
  const dateLabel =
    t.date && t.span !== 'day' && t.span !== 'inbox' && t.span !== 'range'
      ? periodLabel(t.span, t.date)
      : ''
  const p = parents.find((x) => x.id === t.parent)
  const outside =
    p &&
    p.span !== 'inbox' &&
    t.date &&
    (bounds(t.span, t.date, t.end)[1] < bounds(p.span, p.date, p.end)[0] ||
      bounds(t.span, t.date, t.end)[0] > bounds(p.span, p.date, p.end)[1])
  const list = data.lists.find((item) => item.id === t.list)
  const schedule = t.span === 'inbox' || !t.date ? '安排时间' : when(t)
  const alarm = t.remind ? short(t.remind.slice(0, 10)) + ' ' + t.remind.slice(11) : '提醒'
  const context = !exists ? (
    <span className="createHeading">
      新建计划
      <ListPicker
        label="新计划清单"
        lists={data.lists}
        value={t.list}
        onChange={(list) => setT({ list })}
      />
    </span>
  ) : list ? (
    <>
      <i style={{ background: list.color }} />
      {list.name}
    </>
  ) : undefined
  return (
    <Dialog
      wide
      label={exists ? '计划详情' : '新建计划'}
      close={close}
      heading={context}
      actions={
        <button
          className={'icon ' + (t.starred ? 'gold' : '')}
          type="button"
          aria-label="标为重要"
          aria-pressed={t.starred}
          title={t.starred ? '取消重要标记' : '标为重要'}
          onClick={() => setT({ starred: !t.starred })}
        >
          <Star fill={t.starred ? 'currentColor' : 'none'} />
        </button>
      }
    >
      <form
        className="edit"
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onKeyDown={(e) => {
          // In WebKit the Enter that confirms a Chinese candidate can follow compositionend.
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          if (e.metaKey || e.ctrlKey || (e.target as Element).classList.contains('titleInput')) {
            e.preventDefault()
            if (!e.repeat) submit()
          }
        }}
      >
        <div className="editBody">
          <div className="planText planTitle" data-text={t.title}>
            <textarea
              autoFocus={!openReminder && (!exists || !window.matchMedia('(pointer: coarse)').matches)}
              required
              className="titleInput"
              aria-label="计划名称"
              rows={1}
              enterKeyHint="done"
              value={t.title}
              placeholder="想完成什么？"
              onChange={(e) => setT({ title: e.target.value.replace(/[\r\n]+/g, ' ') })}
            />
          </div>
          <div className="planText planNotes" data-text={t.notes}>
            <textarea
              aria-label="备注"
              placeholder="添加备注"
              rows={1}
              value={t.notes}
              onChange={(e) => setT({ notes: e.target.value })}
            />
          </div>
          <div className="editShortcuts">
            <button
              type="button"
              aria-label="时间安排"
              aria-describedby="schedule-summary"
              aria-expanded={panel === 'schedule'}
              aria-controls="edit-schedule"
              title="时间安排、截止日期和重复"
              onClick={() => toggle('schedule')}
            >
              <CalendarDays />
              <span id="schedule-summary">{schedule}</span>
              {t.repeat !== 'none' && <Repeat2 aria-label={repeats[t.repeat]} />}
            </button>
            <button
              type="button"
              aria-label="提醒设置"
              aria-describedby="alarm-summary"
              aria-expanded={panel === 'alarm'}
              aria-controls="edit-alarm"
              title="提醒设置（北京时间）"
              onClick={() => toggle('alarm')}
            >
              <Bell />
              <span id="alarm-summary">{alarm}</span>
            </button>
            <button
              type="button"
              aria-label="更多选项"
              aria-expanded={panel === 'more'}
              aria-controls="edit-more"
              title="清单、优先级、标签和子计划"
              onClick={() => toggle('more')}
            >
              <Ellipsis />
              更多
            </button>
          </div>
          {cleared && (
            <div className="reminder-change" role="status">
              <span>已改期，保存后将取消原提醒。</span>
              {panel !== 'alarm' && (
                <button type="button" onClick={() => show('alarm')}>
                  重设提醒
                </button>
              )}
            </div>
          )}
          <div hidden={panel !== 'schedule'} id="edit-schedule" data-panel="schedule">
            <div className="segments editLevels">
              {[...levels, 'inbox' as const].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === t.span}
                  className={s === t.span ? 'sel' : ''}
                  onClick={() => changeSpan(s)}
                >
                  {s === 'quarter'
                    ? '季度'
                    : s === 'range'
                      ? '自定义'
                      : s === 'inbox'
                        ? '收集箱'
                        : spans[s] + '计划'}
                </button>
              ))}
            </div>
            {t.span !== 'inbox' && (
              <div className="formLine">
                <label>
                  <CalendarDays />
                  {isDay ? '日期' : t.span === 'range' ? '起止日期' : '选择周期'}
                </label>
                <input
                  aria-label="计划日期"
                  type="date"
                  value={t.date}
                  required
                  onChange={(e) => setT({ date: e.target.value })}
                />
                {t.span === 'range' && (
                  <>
                    至
                    <input
                      aria-label="结束日期"
                      type="date"
                      required
                      min={t.date}
                      value={t.end}
                      onChange={(e) => setT({ end: e.target.value })}
                    />
                  </>
                )}
                {dateLabel && <span className="hint">{dateLabel}</span>}
                {isDay && (
                  <>
                    <select
                      aria-label="时段"
                      value={t.slot}
                      onChange={(e) => setT({ slot: e.target.value as Slot, time: '' })}
                    >
                      {Object.entries(slots).map(([v, l]) => (
                        <option value={v} key={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <input
                      type="time"
                      aria-label="开始时间"
                      value={t.time}
                      onChange={(e) =>
                        setT({
                          time: e.target.value,
                          slot: e.target.value ? slotFor(e.target.value) : t.slot,
                        })
                      }
                    />
                    {t.time && (
                      <button
                        className="icon"
                        type="button"
                        aria-label="清除时间"
                        onClick={() => setT({ time: '' })}
                      >
                        <X />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {conflict && (
              <div className="hint warning">
                与 {when(conflict)}「{conflict.title}」的安排重叠，仍可保存。
              </div>
            )}
            <div className="formLine deadlineLine">
              <label>
                <Clock3 />
                截止日期
              </label>
              <input
                type="date"
                aria-label="截止日期"
                value={t.deadline}
                onChange={(e) => setT({ deadline: e.target.value })}
              />
              {t.deadline && (
                <button
                  className="icon"
                  type="button"
                  aria-label="清除截止日期"
                  onClick={() => setT({ deadline: '' })}
                >
                  <X />
                </button>
              )}
            </div>
            {isDay && !children.length && !sub.trim() && (
              <div className="formLine">
                <label>
                  <Repeat2 />
                  重复
                </label>
                <select
                  aria-label="重复"
                  value={t.repeat}
                  onChange={(e) => setT({ repeat: e.target.value as Repeat })}
                >
                  {Object.entries(repeats).map(([r, l]) => (
                    <option value={r} key={r}>
                      {l}
                    </option>
                  ))}
                </select>
                {t.repeat !== 'none' && <span className="hint">完成后生成下一次</span>}
              </div>
            )}
          </div>
          <div hidden={panel !== 'alarm'} id="edit-alarm" data-panel="alarm">
            <div className="formLine">
              <label>
                <Bell />
                提醒
              </label>
              <input
                type="datetime-local"
                aria-label="提醒"
                title="自定义提醒（北京时间）"
                aria-describedby="reminder-zone reminder-help"
                step={60}
                value={t.remind}
                onChange={(e) => setT({ remind: e.target.value })}
              />
              {t.remind && (
                <button
                  className="icon"
                  type="button"
                  aria-label="清除提醒"
                  onClick={() => setT({ remind: '' })}
                >
                  <X />
                </button>
              )}
            </div>
            <ReminderPresets task={t} choose={(remind) => setT({ remind })} />
          </div>
          <div hidden={panel !== 'more'} id="edit-more" data-panel="more">
            <div className="formLine">
              <label>
                <GitFork />
                上级计划
              </label>
              <select
                aria-label="上级计划"
                value={t.parent}
                onChange={(e) => setT({ parent: e.target.value })}
              >
                <option value="">独立计划</option>
                {parents
                  .sort((a, b) => levels.indexOf(b.span) - levels.indexOf(a.span))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {when(x)} · {x.title}
                      {x.done ? '（已完成）' : ''}
                    </option>
                  ))}
              </select>
              {p && (
                <button type="button" title="保存并打开上级" className="icon" onClick={() => submit(p)}>
                  <ArrowUpRight />
                </button>
              )}
            </div>
            {outside && (
              <div className="hint warning">本项的安排在上级计划的时间范围外，仍会计入上级进度。</div>
            )}
            <div className="formLine">
              <label>
                <Flag />
                所属清单
              </label>
              <select aria-label="清单" value={t.list} onChange={(e) => setT({ list: e.target.value })}>
                <option value="">无清单</option>
                {data.lists.map((l) => (
                  <option value={l.id} key={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="优先级"
                value={t.priority}
                onChange={(e) => setT({ priority: Number(e.target.value) as Task['priority'] })}
              >
                {urgency.map((u, i) => (
                  <option value={i} key={u}>
                    {u}
                  </option>
                ))}
              </select>
              <input
                aria-label="预计分钟"
                type="number"
                min="0"
                max="525600"
                value={t.duration || ''}
                placeholder="预计时长"
                onChange={(e) => setT({ duration: +e.target.value })}
              />
              分钟
            </div>
            <div className="formLine">
              <label>
                <Tags />
                标签
              </label>
              <input
                aria-label="标签"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="多个标签用空格分隔"
              />
            </div>
            {t.repeat === 'none' && (
              <div className="subEdit">
                {children.map((x) => (
                  <button key={x.id} type="button" onClick={() => submit(x)}>
                    <span className={x.done ? 'strike' : ''}>{x.title}</span>
                    <small>{when(x)}</small>
                    <ChevronRight />
                  </button>
                ))}
                {t.span === 'week' && t.date && (
                  <ChildPicker
                    date={t.date}
                    value={choice}
                    choose={(v) => {
                      choose(v)
                      error('')
                    }}
                  />
                )}
                <div className="line">
                  <Plus />
                  <textarea
                    aria-label="添加子计划"
                    rows={1}
                    placeholder={
                      t.span === 'week'
                        ? '每行一项，共用上面的安排'
                        : '添加子计划，每行一项，默认加入' + spans[target!.span] + '计划'
                    }
                    value={sub}
                    onChange={(e) => setSub(e.target.value)}
                  />
                </div>
              </div>
            )}
            {exists && (
              <div className="planActions">
                <button type="button" onClick={() => submit(undefined, 'focus')}>
                  <Play />
                  专注
                </button>
                <button type="button" title="复制计划" onClick={() => submit(undefined, 'copy')}>
                  <Copy />
                  复制计划
                </button>
                <button type="button" className="danger" title="移到回收站" onClick={remove}>
                  <Trash2 />
                  移到回收站
                </button>
              </div>
            )}
          </div>
        </div>
        {err && (
          <div role="alert" className="danger">
            {err}
          </div>
        )}
        <div className="footer">
          <span className="fill" />
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary" type="submit" disabled={!t.title.trim()}>
            {exists ? '保存修改' : '创建计划'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
