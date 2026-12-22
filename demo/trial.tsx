import { useState, type DragEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  FileText,
  FlaskConical,
  GitFork,
  GripVertical,
  Link2,
  Link2Off,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react'
import { changeLinks } from '../src/hierarchy'
import { newTask, progress, reconcile, toggleDone } from '../src/model'
import type { Task } from '../src/types'

const repo = 'https://github.com/catink/mighty-planner'
const setup = repo + '/blob/main/AI-SETUP.md'
const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const date = (i: number) => '2026-05-' + (11 + i)
const levels = [
  ['year', '今年', '发布我的第一个 LLM 项目', '完成用户测试并发布项目'],
  ['quarter', '本季', '做出论文问答助手原型', '做出上传 PDF 和提问的界面'],
  ['month', '本月', '让回答标出原文页码', '让模型根据原文回答并引用页码'],
  ['week', '本周', '跑通单篇论文检索', ''],
] as const
const steps = [
  ['pdf', '按页提取一篇 PDF 的文本', 0, 30, FileText],
  ['search', '检索最相关的 3 段原文', 2, 30, Search],
  ['check', '用 5 个问题核对结果', 4, 45, FlaskConical],
  ['extra', '记录检索失败的例子', 4, 20, FileText],
] as const

// Only fixed examples. No accounts, free text, saved state, imports or notification APIs.
function sample(): Task[] {
  const goals = levels.flatMap(([span, , title, remaining], i) => [
    newTask({ id: span, title, span, date: date(0), parent: i ? levels[i - 1][0] : '' }),
    ...(remaining
      ? [newTask({ id: span + '-next', title: remaining, parent: span, span: 'inbox', date: '' })]
      : []),
  ])
  return [
    ...goals,
    ...steps.map(([id, title, i, duration]) =>
      newTask({ id, title, date: date(i), duration, parent: id === 'extra' ? '' : 'week' }),
    ),
  ]
}
const initial = sample()
const tip = '勾选任务看进度，点任务右侧的星期改期。'
function Trial() {
  const [history, setHistory] = useState<Task[][]>([initial])
  const tasks = history[history.length - 1]
  const [chosen, select] = useState('')
  const [dragging, drag] = useState('')
  const [hover, mark] = useState('')
  const [message, say] = useState(tip)
  const task = (id: string) => tasks.find((t) => t.id === id)!
  const assigned = !!task('extra').parent
  const week = progress(tasks, 'week')
  const finished = week.done === week.total
  function clear() {
    select('')
    drag('')
    mark('')
  }
  function commit(next: Task[], note: string) {
    setHistory((h) => [...h.slice(-15), next])
    clear()
    say(note)
  }
  function toggle(t: Task) {
    const next = toggleDone(tasks, t.id)
    const status = progress(next, 'week')
    commit(
      next,
      status.total === status.done
        ? '本周完成！本月还差一步，让模型根据原文回答并引用页码。'
        : t.done
          ? '已重新打开，上级进度也已更新。'
          : '本周已完成 ' + status.done + ' 项。试试点任务右侧的日期，给它改期。',
    )
  }
  function move(id: string, i: number) {
    if (!id || !task(id)?.parent || !steps.some(([k]) => k === id)) return
    if (task(id).date === date(i)) {
      clear()
      say('这项任务已经安排在' + days[i] + '。')
      return
    }
    commit(
      tasks.map((t) => (t.id === id ? { ...t, date: date(i) } : t)),
      '「' + task(id).title + '」已改到' + days[i] + '。',
    )
  }
  function link() {
    const next = changeLinks(tasks, 'week', new Map([['extra', !assigned]]))
    commit(
      reconcile(next),
      assigned ? '已移出周目标，原来的日程保留。' : '已关联到本周目标，进度已重新计算。',
    )
  }
  function zone(key: string, action: () => void, allowed = true) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!dragging || !allowed) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        mark(key)
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) mark('')
      },
      onDrop: (e: DragEvent) => {
        if (!dragging || !allowed) return
        e.preventDefault()
        action()
      },
    }
  }
  function row(id: string) {
    const t = task(id)
    const active = chosen === id
    const extra = id === 'extra'
    const Icon = steps.find(([key]) => key === id)![4]
    return (
      <div
        key={id}
        data-task={id}
        className={
          'task' +
          (active ? ' selected' : '') +
          (t.done ? ' done' : '') +
          (dragging === id ? ' dragging' : '')
        }
        draggable={true}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', id)
          e.dataTransfer.effectAllowed = 'move'
          drag(id)
          select('')
        }}
        onDragEnd={clear}
      >
        <GripVertical className="handle" size={16} />
        {t.parent ? (
          <button
            id={id}
            role="checkbox"
            aria-checked={!!t.done}
            aria-label={t.title}
            className="check"
            onClick={() => toggle(t)}
          >
            {!!t.done && <Check size={15} strokeWidth={3} />}
          </button>
        ) : (
          <Icon className="doc" size={18} />
        )}
        <div className="copy">
          {t.parent ? (
            <label className="label" htmlFor={id}>
              {t.title}
            </label>
          ) : (
            <strong>{t.title}</strong>
          )}
          <span>
            <Clock3 size={12} />
            {t.duration} 分钟
            {extra && t.parent && (
              <button className="unlink" onClick={link}>
                <Link2Off size={12} />
                解除关联
              </button>
            )}
          </span>
        </div>
        {!t.parent ? (
          <button className="attach" onClick={link}>
            <Link2 size={15} />
            关联到本周
          </button>
        ) : (
          <button
            className="when"
            aria-label={t.title + '改期'}
            aria-pressed={active}
            onClick={() => {
              select(active ? '' : id)
              say(active ? tip : '在下方选择新的日期。')
            }}
          >
            {days.find((_, i) => date(i) === t.date)}
            <ChevronDown size={14} />
          </button>
        )}
      </div>
    )
  }
  const hint = chosen
    ? '为「' + task(chosen).title + '」选择日期'
    : dragging === 'extra' && !assigned
      ? '拖到上方「跑通单篇论文检索」区域，松开即可关联。'
      : dragging
        ? '松开到下方日期格进行改期'
        : message
  const canLink = dragging === 'extra' && !assigned
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="identity">
            <img src="__ICON__" alt="" width="34" height="34" />
            无敌计划大王
          </div>
          <span className="badge">互动体验</span>
          <button
            className="reset"
            onClick={() => {
              clear()
              setHistory([initial])
              say('示例已重置。' + tip)
            }}
          >
            <RotateCcw size={15} />
            重置<span>示例</span>
          </button>
          <a className="primary" href={setup}>
            部署完整版
            <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <main className="wrap">
        <section className="intro">
          <h1>
            今天做的事，
            <wbr />
            离今年的目标<span>有多近？</span>
          </h1>
          <p>试着安排论文问答助手项目。仅限示例，刷新重置。</p>
        </section>
        <div className="layout">
          <section className="panel tree">
            <div className="heading">
              <GitFork size={19} />
              <h2>目标树</h2>
              <small>按最下层任务计数</small>
            </div>
            <div className="levels">
              {levels.map(([id, label, title], i) => {
                const stat = progress(tasks, id)
                return (
                  <div
                    className={
                      'level lv' +
                      i +
                      (canLink && id === 'week' ? ' eligible' : '') +
                      (id === 'week' && hover === 'week' ? ' over' : '')
                    }
                    key={id}
                    data-level={id}
                    {...(id === 'week' ? zone('week', link, canLink) : {})}
                  >
                    <span className="period">{label}</span>
                    <div className="levelcopy">
                      <span>{title}</span>
                      <div className="meter">
                        <i style={{ width: (100 * stat.done) / stat.total + '%' }} />
                      </div>
                    </div>
                    <b>
                      {stat.done}/{stat.total}
                    </b>
                  </div>
                )
              })}
            </div>
            <div className="insight">
              <CircleCheck size={18} />
              <div>
                <b>{finished ? '本周完成，接着做什么？' : '本月还要做什么？'}</b>
                <p>{levels[2][3]}。完成本周检索任务后，这一步仍会保留。</p>
              </div>
            </div>
          </section>
          <section className="panel workspace">
            <div className="heading">
              <CalendarDays size={19} />
              <h2>本周计划</h2>
              <button
                className="undo"
                disabled={history.length === 1}
                onClick={() => {
                  setHistory((h) => h.slice(0, -1))
                  clear()
                  say('已撤销上一步。')
                }}
              >
                <Undo2 size={16} />
                撤销
              </button>
            </div>
            <div
              className={'goal' + (canLink ? ' eligible' : '') + (hover === 'group' ? ' over' : '')}
              {...zone('group', link, canLink)}
            >
              <div className="goalname">
                {levels[3][2]}
                <b>
                  {week.done}/{week.total}
                </b>
              </div>
              {steps.map(([id]) => (task(id).parent ? row(id) : null))}
            </div>
            <div role="status" className="hint">
              {hint}
            </div>
            <div className="dates" role="group" aria-label="本周改期">
              {days.map((name, i) => (
                <button
                  key={i}
                  aria-label={name}
                  className={
                    (chosen && task(chosen).date === date(i) ? 'current ' : '') +
                    (hover === name ? 'over' : '')
                  }
                  disabled={(!chosen && !dragging) || canLink}
                  onClick={() => move(chosen, i)}
                  {...zone(name, () => move(dragging, i), !canLink)}
                >
                  {name}
                  <span>
                    {steps.map(([id]) =>
                      task(id).date === date(i) && task(id).parent ? (
                        <i className={task(id).done ? 'checked' : ''} key={id} />
                      ) : null,
                    )}
                  </span>
                </button>
              ))}
            </div>
            {!assigned && (
              <div className="extra">
                <small>
                  独立待办 · <span className="mouse">可拖到周目标上，或</span>点右侧关联
                </small>
                {row('extra')}
              </div>
            )}
          </section>
        </div>
        <section className="more">
          <div>
            <h2>想用自己的项目试试？</h2>
            <p>完整版支持自由创建计划、长期保存、跨设备同步、提醒和团队协作。</p>
          </div>
          <a href={repo + '#get-started'}>
            查看完整功能与安装方式 <ArrowUpRight size={16} />
          </a>
        </section>
        <footer>
          <a href={repo}>Mighty Planner · GitHub</a>
          <a href={repo + '/blob/main/LICENSE'}>仅限非商业使用</a>
        </footer>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Trial />)
