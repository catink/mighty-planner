import { ReviewInvite } from './ReviewInvite'
import { useState, useRef, useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Search,
  Users,
  UserRound,
  Plus,
  CalendarDays,
  ListChecks,
  Star,
  Inbox,
  CheckCheck,
  CalendarRange,
  Network,
  Timer,
  Settings2,
  Trash2,
  ChartColumn,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Check,
  Flag,
  RotateCcw,
  SlidersHorizontal,
  List,
  LayoutGrid,
  Repeat2,
  Bell,
  CornerDownLeft,
  Clock3,
  PanelLeft,
  GitFork,
  Undo2,
  Ellipsis,
  CalendarCheck2,
  X,
  NotebookTabs,
  Columns3,
  CalendarPlus2,
  CircleHelp,
  ArrowUpRight,
  ListPlus,
} from 'lucide-react'
import {
  addDays,
  addMonths,
  descendants,
  inPeriod,
  newTask,
  parseQuick,
  periodLabel,
  progress,
  reconcile,
  samePlanPeriod,
  today,
  toggleDone,
} from './model'
import {
  spans,
  levels,
  slots,
  timeText,
  when,
  short,
  dayOf,
  md,
  late,
  ends,
  sortTasks,
  urgency,
  clashes,
} from './format'
import { bridge, load, demo, native, reminders, save } from './io'
import { Planner, Rail, type PlannerProps } from './Planner'
import { canAttach, changeLinks, acceptsPlans, type LinkChanges } from './hierarchy'
import { GoalShelf, LinkDialog } from './GoalShelf'
import { DateDropBar } from './DateDropBar'
import { useGoalDrag } from './useGoalDrag'
import { ChildStart } from './ChildPeriod'
import { Editor, Named, Dialog } from './Editor'
import { ListPicker } from './ListPicker'
import { FocusPanel, Settings, Review, Habits, clock, initTimer } from './Tools'
import type { Span, Task, Slot, Data } from './types'
import logo from './logo.svg'
import { permitted, PairScreen } from './Pair'
import { hosted, personalSite } from './device'
import { PlanSync, type Status } from './sync'
import { CloudPanel, CloudBadge } from './CloudPanel'
import { MobileNav } from './Mobile'
import './style.css'
import './cloud.css'
import './mobile.css'
import './netlify.css'
import './goals.css'
import { registerUpdates, useNewVersion } from './AppUpdate'
import { DueAlerts } from './DueAlerts'
import { Teams } from './Teams'
import { readInvite } from './team'
import { trial } from './trialMode'
let incoming = readInvite()

const pages: Record<string, string> = {
  inbox: '收集箱',
  soon: '最近 7 天',
  star: '重要计划',
  all: '全部计划',
  done: '已完成',
  trash: '回收站',
  tree: '目标树',
  habits: '习惯打卡',
  focus: '专注计时',
  review: '统计复盘',
  search: '搜索计划',
  due: '临近截止',
  past: '往期未完成',
  board: '看板',
}
const mainNav = [
  ['plan', CalendarDays],
  ['inbox', Inbox],
  ['soon', CalendarRange],
  ['star', Star],
  ['all', ListChecks],
  ['done', CheckCheck],
] as const
const extras = [
  ['tree', Network],
  ['board', Columns3],
  ['habits', CalendarCheck2],
  ['focus', Timer],
  ['review', ChartColumn],
] as const
const names = {
  day: '日计划',
  week: '周计划',
  month: '月计划',
  quarter: '季度计划',
  year: '年度计划',
  range: '自定义计划',
  inbox: '收集箱',
}
const colors = ['', '#5190e9', '#f1a339', '#ed6363']
const fresh = () => crypto.randomUUID()
function App({ initial, firstTeam }: { initial: Data; firstTeam: string }) {
  const available = useNewVersion()
  const [shared, share] = useState(!!incoming || !!firstTeam)
  const [startTeam, chooseTeam] = useState(firstTeam)
  const [invitation, receiveCode] = useState(incoming)
  useEffect(() => {
    const handle = () => {
      const v = readInvite()
      if (v) {
        receiveCode(v)
        share(true)
      }
    }
    window.addEventListener('hashchange', handle)
    return () => window.removeEventListener('hashchange', handle)
  }, [])
  const [data, setData] = useState(initial),
    personal = useRef<Data | null>(trial ? initial : null),
    inDemo = !!personal.current
  const [now, setNow] = useState(today()),
    [date, setDate] = useState(today()),
    [end, setEnd] = useState(addDays(today(), 6))
  const [part, selectPart] = useState<Slot | ''>('')
  const [span, setSpan] = useState<Span>('day'),
    [page, setPage] = useState('plan'),
    [showList, setListView] = useState(false)
  const [batch, setBatch] = useState('')
  const [batchList, setBatchList] = useState('')
  // undefined follows the current list/filter, whereas '' explicitly chooses no list.
  const [quickList, setQuickList] = useState<string>()
  const quickInput = useRef<HTMLInputElement>(null)
  const [modal, setModal] = useState(''),
    [editor, setEditor] = useState<{ task: Task; openReminder: boolean } | null>(null),
    [target, setTarget] = useState(''),
    [hidden, hide] = useState(false)
  const [query, search] = useState(''),
    [quick, type] = useState(''),
    [filterList, chooseList] = useState(''),
    [tag, setTag] = useState(''),
    [priority, rank] = useState(''),
    [showDone, show] = useState(true),
    [sort, sortBy] = useState('')
  const editTask = editor?.task
  function edit(task: Task | null, openReminder = false) {
    setEditor(task ? { task, openReminder } : null)
  }
  const [msg, message] = useState(''),
    [resetId, setResetId] = useState(''),
    [error, fail] = useState(''),
    [filter, filters] = useState(false),
    [timer, setTimer] = useState(initTimer),
    [remaining, setRemaining] = useState(1500)
  const [closed, fold] = useState<Set<string>>(new Set())
  const timerId = useRef(0),
    undo = useRef<Data[]>([]),
    fileVersion = useRef(0),
    main = useRef<HTMLElement>(null),
    input = useRef<HTMLInputElement>(null)
  const [syncStatus, setSyncStatus] = useState<Status>({
    phase: 'local',
    label: '云同步',
    detail: '',
    at: 0,
    linked: false,
  })
  const sync = useRef<PlanSync | null>(null)
  const editing = useRef(false)
  editing.current =
    (shared && syncStatus.phase === 'ready') || !!editTask || (!!modal && modal !== 'sync') || inDemo
  useEffect(() => {
    if (!hosted && !bridge) return
    const engine = new PlanSync(
      initial,
      setSyncStatus,
      async (d) => {
        undo.current = []
        await write(d, true)
      },
      () => editing.current || !!document.activeElement?.closest('.review textarea'),
    )
    sync.current = engine
    engine.start()
    return () => engine.stop()
  }, [])
  const wasShared = useRef(shared)
  useEffect(() => {
    if (wasShared.current && !shared && syncStatus.phase === 'ready') sync.current?.refresh()
    wasShared.current = shared
  }, [shared])
  const tasks = useMemo(() => data.tasks.filter((t) => !t.deleted), [data.tasks])
  const parents = useMemo(() => new Set(tasks.map((t) => t.parent)), [tasks])
  const listsById = useMemo(() => new Map(data.lists.map((list) => [list.id, list])), [data.lists])
  const byId = useMemo(() => new Map(data.tasks.map((t) => [t.id, t])), [data.tasks])
  const list = data.lists.find((l) => page === 'list-' + l.id)
  const defaultList = list?.id || (listsById.has(filterList) ? filterList : '')
  const quickListId =
    quickList === '' || (quickList && listsById.has(quickList)) ? quickList : defaultList
  const batchListId = listsById.has(batchList) ? batchList : ''
  const plan = page === 'plan',
    day = plan && span === 'day',
    isToday = day && date === now,
    rail = day && !showList
  const tool = ['habits', 'focus', 'review'].includes(page),
    canAdd = !tool && !['done', 'trash'].includes(page)
  const filtersOn = !!(filterList || tag || priority || sort || !showDone)
  const resetTask = byId.get(resetId)
  function tell(x: string, reminderId = '') {
    message(x)
    setResetId(reminderId)
    clearTimeout(timerId.current)
    timerId.current = window.setTimeout(() => message(''), reminderId ? 8000 : 3600)
  }
  function close() {
    setModal('')
    edit(null)
    setTarget('')
    setBatch('')
  }
  function reset() {
    setQuickList(undefined)
    chooseList('')
    setTag('')
    rank('')
    sortBy('')
    show(true)
  }
  function go(s: Span, d: string, z?: string, keep = false) {
    if (!d) return
    if (!keep) selectPart('')
    setSpan(s)
    setDate(d)
    setPage('plan')
    setEnd(z && z >= d ? z : addDays(d, 6))
    filters(false)
    setListView(false)
    if (!plan) reset()
  }
  const [annualPeriod, setAnnualPeriod] = useState<{ span: 'year'; date: string }>()
  function see(p: string) {
    setAnnualPeriod(undefined)
    reset()
    filters(false)
    setPage(p)
    if (p === 'plan') go('day', today())
    if (p === 'search') {
      search('')
      setTimeout(() => input.current?.focus(), 10)
    }
  }
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0
  }, [date, span, page])
  function schedule(d: Data) {
    if (!bridge) return
    native('reminders', reminders(d))
      .then((x) => {
        if (x === 'denied') tell('请在系统设置中允许「无敌计划大王」发送通知')
      })
      .catch(() => tell('提醒设置失败，请检查系统通知权限'))
  }
  useEffect(() => {
    schedule(initial)
  }, [])
  async function write(next: Data, remote = false) {
    setData(next)
    if (personal.current) return
    const key = ++fileVersion.current
    sync.current?.changed(next)
    try {
      await save(next)
      if (key === fileVersion.current) {
        fail('')
        schedule(next)
        sync.current?.saved(next)
      }
    } catch (e) {
      if (key === fileVersion.current) fail('尚未保存 · ' + String(e))
      if (remote) throw e
    }
  }
  function commit(next: Data, msg = '') {
    if (trial && next.tasks.length > initial.tasks.length + trial.limit) {
      tell('体验版最多新增 ' + trial.limit + ' 项，重置后可重新体验')
      return false
    }
    if (undo.current.length >= 30) undo.current.shift()
    undo.current.push(data)
    write(next)
    if (msg) tell(msg)
    return true
  }
  function revert() {
    const last = undo.current.pop()
    if (last) {
      write(last)
      tell('已撤销')
    }
  }
  function mutate(next: Task[], msg = '') {
    return commit({ ...data, tasks: reconcile(next) }, msg)
  }
  function patch(t: Task, p: Partial<Task>, msg = '') {
    mutate(
      data.tasks.map((x) => (x.id === t.id ? { ...x, ...p } : x)),
      msg,
    )
  }
  function sample() {
    if (trial) {
      if (confirm('重置会清除本次修改，恢复示例计划。继续吗？')) location.reload()
      return
    }
    close()
    setTimer(initTimer)
    undo.current = []
    see('plan')
    type('')
    message('')
    fold(new Set())
    if (inDemo) {
      setData(personal.current!)
      personal.current = null
    } else {
      personal.current = data
      setData(demo())
    }
  }
  function preset(p: Partial<Task>): Partial<Task> {
    const scope = p.span || (plan ? span : page === 'inbox' ? 'inbox' : page === 'tree' ? 'year' : 'day')
    const d = scope === 'inbox' ? '' : p.date || (plan ? date : now)
    return {
      slot: scope === 'day' && day && part ? part : 'any',
      list: defaultList,
      starred: page === 'star',
      priority: priority ? (+priority as Task['priority']) : 0,
      tags: tag ? [tag] : [],
      ...p,
      span: scope,
      date: d,
      end: scope === 'range' ? p.end || end : '',
    }
  }
  function add(p: Partial<Task> = {}) {
    filters(false)
    if (page === 'habits') {
      setTarget('')
      setModal('habit')
      return
    }
    edit(newTask(preset(p)))
  }
  function child(t: Task) {
    if (closed.has(t.id)) {
      const next = new Set(closed)
      next.delete(t.id)
      fold(next)
    }
    if (t.span === 'week') {
      message('')
      setTarget(t.id)
      setModal('child-period')
      return
    }
    const s: Span = (
      {
        year: 'quarter',
        quarter: 'month',
        month: 'week',
        day: 'day',
        range: 'day',
        inbox: 'inbox',
      } as const
    )[t.span]
    add({ span: s, parent: t.id, date: t.date, list: t.list })
  }
  function linkPlans(goalId: string, changes: LinkChanges) {
    const next = changeLinks(data.tasks, goalId, changes)
    if (next === data.tasks) {
      tell('计划已变化，请重新选择')
      return
    }
    const addCount = [...changes.values()].filter(Boolean).length
    if (addCount && closed.has(goalId)) {
      const nextClosed = new Set(closed)
      nextClosed.delete(goalId)
      fold(nextClosed)
    }
    const goalTitle = byId.get(goalId)?.title || '目标'
    const label =
      addCount === 0
        ? '已解除关联，原计划已保留'
        : changes.size === 1
          ? '已关联到「' + (goalTitle.length > 21 ? goalTitle.slice(0, 20) + '…' : goalTitle) + '」'
          : '已更新 ' + changes.size + ' 项关联'
    mutate(next, label)
  }
  const dateDrop = useGoalDrag({
    dateTask: (id) => {
      const t = byId.get(id)
      return t?.span === 'day' && !t.deleted && !t.done ? { id, date: t.date, title: t.title } : null
    },
    reschedule: (id, date) => move(id, date),
    enabled: !shared && !modal && !editTask && page !== 'trash',
    canAttach: (childId, goalId) => canAttach(byId, childId, goalId),
    attach: (childId, goalId) => linkPlans(goalId, new Map([[childId, true]])),
  })
  function move(id: string, d: string, slot?: Slot) {
    const t = byId.get(id)
    if (!t) return
    if (
      t.span !== 'day' &&
      t.span !== 'inbox' &&
      !confirm('将' + names[t.span] + '改为日计划？子计划会保留原来的时间。')
    )
      return
    const period = { span: 'day' as const, date: d, end: '' }
    const clear = !!t.remind && !samePlanPeriod(t, period)
    patch(t, {
      ...period,
      slot: slot || t.slot,
      time: slot && slot !== t.slot ? '' : t.time,
      anchor: t.date === d ? t.anchor : '',
      order: Date.now(),
      remind: clear ? '' : t.remind,
    })
    if (clear) tell('已改到' + short(d) + '，原提醒已取消', id)
    else tell('已安排到' + short(d) + (slot ? slots[slot] : ''))
  }
  function remove(t: Task) {
    const below = descendants(data.tasks, t.id)
    if (below.length && !confirm('将此计划与 ' + below.length + ' 项下级计划一起移入回收站？')) return
    const ids = new Set([t.id, ...below.map((x) => x.id)]),
      stamp = Date.now()
    mutate(
      data.tasks.map((x) => (ids.has(x.id) ? { ...x, deleted: stamp } : x)),
      '已移到回收站',
    )
    close()
  }
  function restore(t: Task) {
    const ids = new Set([t.id])
    let parent = byId.get(t.parent)
    while (parent?.deleted) {
      ids.add(parent.id)
      parent = byId.get(parent.parent)
    }
    mutate(
      data.tasks.map((x) => (ids.has(x.id) || x.deleted === t.deleted ? { ...x, deleted: 0 } : x)),
      '已恢复计划及关联层级',
    )
  }
  function startFocus(t: Task) {
    if ((timer.until || timer.left !== timer.minutes * 60) && !confirm('是否结束当前专注并切换计划？'))
      return
    setTimer({ ...initTimer, task: t.id })
    setRemaining(1500)
    see('focus')
  }
  function persist(t: Task, children: Task[], open?: Task) {
    const original = byId.get(t.id)
    const next = [
      ...(original ? data.tasks.map((x) => (x.id === t.id ? t : x)) : [...data.tasks, t]),
      ...children,
    ]
    if (!mutate(next)) return
    if (original?.remind && !t.remind && !samePlanPeriod(original, t)) tell('已改期，原提醒已取消', t.id)
    else tell(original ? '已保存修改' : '已添加到' + when(t))
    edit(open || null)
  }
  function quickDraft(text: string, listId: string) {
    const parsed = parseQuick(text)
    if (parsed.slot && !parsed.span) parsed.span = 'day'
    return { ...parsed, list: listId }
  }
  function clearQuick() {
    type('')
    setQuickList(undefined)
  }
  const bulk =
    modal === 'batch'
      ? batch
          .split(/\r?\n/)
          .map((x) => x.trim().replace(/^(?:[-*•·]|\d+[.)、])\s+/, ''))
          .filter(Boolean)
          .map((text) => {
            const draft = quickDraft(text, batchListId)
            return newTask(preset({ ...draft, title: draft.title || text }))
          })
      : []
  function beginBatch(lines: string) {
    setBatchList(quickListId)
    setBatch(lines)
    setModal('batch')
  }
  function quickAdd() {
    const text = quick.trim()
    if (!text) return
    const draft = quickDraft(text, quickListId)
    if (!draft.title) {
      add({ ...draft, title: text })
    } else {
      const t = newTask(preset(draft))
      const selected = listsById.get(t.list)
      const destination = selected?.name || (defaultList ? '无清单' : '')
      if (!mutate([...data.tasks, t], '已添加到' + when(t) + (destination ? ' · ' + destination : '')))
        return
    }
    clearQuick()
  }
  function toggle(t: Task) {
    const next = toggleDone(data.tasks, t.id)
    commit(
      { ...data, tasks: next },
      next.length > data.tasks.length
        ? '已完成，下一次已安排到' + when(next[next.length - 1])
        : t.done
          ? '已重新打开'
          : '已完成',
    )
  }
  useEffect(() => {
    const clockId = setInterval(() => {
      const d = today()
      if (d !== now) {
        if (isToday) setDate(d)
        setNow(d)
      }
    }, 15000)
    return () => clearInterval(clockId)
  }, [now, isToday])
  useEffect(() => {
    if (!timer.until) {
      setRemaining(timer.left)
      return
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((timer.until - Date.now()) / 1000))
      setRemaining(left)
      if (!left) {
        clearInterval(id)
        const t = byId.get(timer.task)
        commit(
          {
            ...data,
            focus: [
              ...data.focus,
              {
                task: t?.id || '',
                title: t?.title || '自由专注',
                at: timer.until,
                minutes: timer.minutes,
              },
            ],
          },
          '专注结束，休息一下吧',
        )
        setTimer({ ...timer, left: timer.minutes * 60, until: 0 })
      }
    }
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [timer, data])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.filmPlayer[open]')) return
      if (shared || modal || editTask || e.isComposing) return
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)
      if (e.key === 'Escape') {
        filters(false)
        if (page === 'search') see('plan')
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        see('search')
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
        e.preventDefault()
        add()
      }
      if (typing) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault()
        revert()
      }
      if (e.key === '/' && !e.metaKey) {
        e.preventDefault()
        see('search')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function jump(step: number) {
    const unit =
      span === 'week'
        ? 7
        : span === 'range'
          ? Math.round((Date.parse(end) - Date.parse(date)) / 86400000) + 1
          : 1
    const d =
      span === 'day' || span === 'week' || span === 'range'
        ? addDays(date, step * unit)
        : addMonths(date, step * (span === 'year' ? 12 : span === 'quarter' ? 3 : 1))
    const list = showList
    go(span, d, span === 'range' ? addDays(end, step * unit) : undefined, true)
    setListView(list)
  }
  const matches = (t: Task, p: string) => {
    switch (p) {
      case 'plan':
        return inPeriod(t, span, date, end) && (!part || (t.span === 'day' && t.slot === part))
      case 'star':
        return t.starred
      case 'inbox':
        return t.span === 'inbox'
      case 'soon':
        return (
          (inPeriod(t, 'range', now, addDays(now, 6)) && (t.span === 'day' || t.span === 'range')) ||
          (!!t.deadline && t.deadline >= now && t.deadline <= addDays(now, 6))
        )
      case 'due':
        return !!t.deadline && t.deadline <= addDays(now, 6) && !t.done
      case 'past':
        return !!ends(t) && ends(t) < now && !t.done
      case 'done':
        return !!t.done
      case 'trash':
        return !!t.deleted
      case 'search':
        return [
          t.title,
          t.notes,
          ...t.tags.map((x) => '#' + x),
          data.lists.find((l) => l.id === t.list)?.name || '',
          when(t),
          t.date,
          t.deadline,
        ]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      default:
        return list ? t.list === list.id : true
    }
  }
  const items = (page === 'trash' ? data.tasks : tasks)
    .filter(
      (t) =>
        matches(t, page) &&
        (showDone || page === 'done' || !t.done) &&
        (!filterList || t.list === filterList) &&
        (!priority || t.priority === +priority) &&
        (!tag || t.tags.includes(tag)),
    )
    .sort((a, b) =>
      page === 'done'
        ? b.done - a.done
        : page === 'trash'
          ? b.deleted - a.deleted
          : sort === 'priority'
            ? b.priority - a.priority || sortTasks(a, b)
            : sort === 'deadline' || page === 'due'
              ? (a.deadline || 'z').localeCompare(b.deadline || 'z')
              : sort === 'latest'
                ? b.created - a.created
                : sortTasks(a, b),
    )
  const active = items.filter((t) => !t.done),
    done = items.length - active.length,
    minutes = active.reduce((acc, t) => acc + t.duration, 0)
  const tags = [...new Set(tasks.flatMap((t) => t.tags))]
  const caption = plan
    ? isToday
      ? '今日计划'
      : span === 'day'
        ? md(date)
        : span === 'range'
          ? '自定义计划'
          : periodLabel(span, date)
    : list?.name || pages[page]
  function checkbox(t: Task) {
    return (
      <button
        aria-label={(t.done ? '重新打开 ' : '完成 ') + t.title}
        title={t.done ? '重新打开' : '完成'}
        className="check"
        style={t.done ? {} : { borderColor: colors[t.priority] }}
        onClick={() => toggle(t)}
      >
        {!!t.done && <Check />}
      </button>
    )
  }
  function row(t: Task, compact = false, depth = 0): ReactNode {
    const cat = listsById.get(t.list)
    const amount = parents.has(t.id) ? progress(tasks, t.id) : null
    const up = byId.get(t.parent)
    const meta = day && !showList && t.span === 'day' ? t.time : when(t)
    return (
      <div
        key={t.id}
        data-plan-id={!t.deleted ? t.id : undefined}
        data-goal-id={acceptsPlans(t) ? t.id : undefined}
        draggable={!t.deleted}
        style={
          {
            '--list-color': cat?.color,
            marginInlineStart: depth ? Math.min(depth, 3) * (compact ? 6 : 16) : undefined,
          } as CSSProperties
        }
        onDragStart={(e) => {
          e.dataTransfer.setData('text/shixu', t.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        className={'task ' + (t.done ? 'completed ' : '') + (compact ? 'compact' : '')}
        title={t.title + ' · ' + when(t) + (t.notes ? '\n' + t.notes : '')}
      >
        {t.deleted ? (
          <button title="恢复" className="icon" onClick={() => restore(t)}>
            <RotateCcw />
          </button>
        ) : (
          checkbox(t)
        )}
        <button className="taskTitle" onClick={() => (t.deleted ? restore(t) : edit(t))}>
          {compact
            ? t.time && <small>{t.time}</small>
            : day && t.time && !showList && <time>{t.time}</time>}
          <span className="taskText">{t.title}</span>
          {compact && up && !up.deleted && (
            <GitFork className="compactRelation" aria-label={'上级计划 · ' + up.title} />
          )}
          {compact ? null : (
            <>
              {t.priority > 0 && <Flag color={colors[t.priority]} fill={colors[t.priority]} />}
              {t.repeat !== 'none' && <Repeat2 />}
              {t.remind && <Bell />}
              {amount && (
                <small className="subCount">
                  <GitFork />
                  {amount.done}/{amount.total}
                </small>
              )}
              {!compact && !!t.duration && <small>{t.duration} 分钟</small>}
              {!!t.tags.length && (
                <small className="tag">
                  #{t.tags[0]}
                  {t.tags.length > 1 ? ' +' + (t.tags.length - 1) : ''}
                </small>
              )}
            </>
          )}
        </button>
        {!compact && (
          <>
            {up && !up.deleted && page !== 'tree' && (
              <button className="parentLink" onClick={() => edit(up)} title={'上级计划 · ' + up.title}>
                <GitFork />
                <span>{up.title}</span>
              </button>
            )}
            {t.deadline && <small className={late(t) ? 'danger' : ''}>{short(t.deadline)}截止</small>}
            {meta && (!day || showList || t.span !== 'day') && (
              <small className="dateMeta">{meta}</small>
            )}
          </>
        )}
        {cat && (
          <button type="button" className="cat" title={cat.name} onClick={() => see('list-' + cat.id)}>
            <i style={{ background: cat.color }} />
            <span>{cat.name}</span>
          </button>
        )}
        {!compact && !t.deleted && (
          <div className="actions">
            {page === 'tree' && t.repeat === 'none' && (
              <button title="拆分子计划" className="icon" onClick={() => child(t)}>
                <Plus />
              </button>
            )}
            {['inbox', 'due', 'past'].includes(page) && (
              <button title="安排到今天" className="icon" onClick={() => move(t.id, now)}>
                <CalendarPlus2 />
              </button>
            )}
            <button
              title={t.starred ? '取消重要' : '标为重要'}
              className={'icon favorite ' + (t.starred ? 'gold' : '')}
              onClick={() => patch(t, { starred: !t.starred })}
            >
              <Star fill={t.starred ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}
      </div>
    )
  }
  function tree() {
    const shown = new Set(items.map((t) => t.id)),
      children = new Map<string, Task[]>()
    for (const t of items) {
      const key = shown.has(t.parent) ? t.parent : ''
      if (!children.has(key)) children.set(key, [])
      children.get(key)!.push(t)
    }
    const branch = (root: string, depth: number): ReactNode =>
      (children.get(root) || []).map((t) => (
        <div className="branch" key={t.id}>
          <div className="line">
            {children.has(t.id) ? (
              <button
                className="icon"
                title="折叠或展开"
                onClick={() => {
                  const c = new Set(closed)
                  if (c.has(t.id)) c.delete(t.id)
                  else c.add(t.id)
                  fold(c)
                }}
              >
                {closed.has(t.id) ? <ChevronRight /> : <ChevronDown />}
              </button>
            ) : (
              <span className="stub" />
            )}
            <span className="lvl">{spans[t.span]}</span>
            {row(t)}
          </div>
          {!closed.has(t.id) && children.has(t.id) && depth < 100 && (
            <div className="nested">{branch(t.id, depth + 1)}</div>
          )}
        </div>
      ))
    return (
      <div className="tree">
        <p>点击计划右侧的 ＋ 逐级拆分。完成最后一个子计划时，上级会自动完成。</p>
        {branch('', 0)}
      </div>
    )
  }
  function board() {
    const groups = [
      ['待安排', 'inbox'],
      ['今天', 'today'],
      ['其他日期', 'other'],
      ['已完成', 'finished'],
    ]
    const col = (t: Task) =>
      t.done
        ? 'finished'
        : t.span === 'inbox'
          ? 'inbox'
          : t.span === 'day' && t.date === now
            ? 'today'
            : 'other'
    return (
      <div className="board">
        {groups.map(([l, g]) => {
          const all = items.filter((t) => col(t) === g)
          return (
            <section
              key={g}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const t = byId.get(e.dataTransfer.getData('text/shixu'))
                if (!t || g === col(t)) return
                if (g === 'finished') {
                  toggle(t)
                  return
                }
                if (t.done) {
                  tell('请先取消完成，再拖动改期')
                  return
                }
                if (g === 'today') move(t.id, now)
                if (g === 'inbox')
                  edit({ ...t, span: 'inbox', date: '', end: '', time: '', slot: 'any', repeat: 'none' })
                if (g === 'other') edit({ ...t, date: addDays(now, 1), span: 'day', end: '' })
              }}
            >
              <div className="line">
                <h3>{l}</h3>
                <small>{all.length}</small>
                {g !== 'finished' && (
                  <button
                    className="icon"
                    onClick={() =>
                      add({
                        span: g === 'inbox' ? 'inbox' : 'day',
                        date: g === 'other' ? addDays(now, 1) : now,
                      })
                    }
                  >
                    <Plus />
                  </button>
                )}
              </div>
              {all.map((t) => (
                <div className="boardCard" key={t.id}>
                  {row(t, true)}
                  <small>{when(t)}</small>
                </div>
              ))}
            </section>
          )
        })}
      </div>
    )
  }
  const planner: PlannerProps = {
    part,
    selectPart,
    span,
    date,
    end,
    items,
    tasks,
    listsById,
    goals: (goals) => (
      <GoalShelf
        key={span + date}
        span={span}
        goals={goals}
        all={tasks}
        visible={new Set(items.map((t) => t.id))}
        lists={listsById}
        edit={edit}
        checkbox={checkbox}
        add={() => add({ span, date })}
        mark={(t) => patch(t, { starred: !t.starred })}
        seeList={(id) => see('list-' + id)}
        manage={(t) => {
          setTarget(t.id)
          setModal('links')
        }}
        unlink={(t, goal) => linkPlans(goal.id, new Map([[t.id, false]]))}
      />
    ),
    row,
    go,
    edit,
    move,
    add,
    showList,
    see,
  }
  const named =
    modal === 'habit'
      ? data.habits.find((h) => h.id === target)
      : data.lists.find((l) => l.id === target)
  function nameSave(name: string, color: string) {
    const id = target || fresh()
    if (modal === 'habit') {
      const h = { id, color, title: name, days: data.habits.find((h) => h.id === id)?.days || [] }
      commit({
        ...data,
        habits: target ? data.habits.map((x) => (x.id === id ? h : x)) : [...data.habits, h],
      })
    } else {
      const l = { id, color, name }
      commit({
        ...data,
        lists: target ? data.lists.map((x) => (x.id === id ? l : x)) : [...data.lists, l],
      })
    }
    close()
  }
  function nameRemove() {
    if (modal === 'habit') {
      if (!confirm('确定删除这个习惯及其打卡记录？')) return
      commit({ ...data, habits: data.habits.filter((x) => x.id !== target) }, '已删除习惯')
    } else {
      if (!confirm('确定删除清单？计划会保留在全部计划中。')) return
      commit(
        {
          ...data,
          lists: data.lists.filter((x) => x.id !== target),
          tasks: data.tasks.map((t) => (t.list === target ? { ...t, list: '' } : t)),
        },
        '已删除清单',
      )
      see('all')
    }
    close()
  }
  if (shared && personalSite)
    return (
      <Teams
        key={invitation}
        initial={startTeam}
        invite={invitation}
        back={() => {
          share(false)
          chooseTeam('')
          receiveCode('')
        }}
      />
    )
  const parsed = quickDraft(quick.trim(), quickListId)
  const timed = day ? items.filter((t) => t.time && !t.done).sort(sortTasks) : []
  const conflicts = timed.filter((t, i) => clashes(t, timed.slice(0, i)).length > 0)
  return (
    <div className={'app ' + (hidden ? 'noSide' : '')}>
      {!hidden && (
        <aside className="side">
          <div className="brand">
            <img src={logo} />
            <b>无敌计划大王</b>
          </div>
          {personalSite && (!inDemo || trial) && (
            <div className="tm-tabs tm-personal">
              <button aria-pressed="true" onClick={() => see('plan')}>
                <UserRound />
                个人
              </button>
              <button aria-pressed="false" onClick={() => share(true)}>
                <Users />
                团队
              </button>
            </div>
          )}
          <button className="searchBtn" onClick={() => see('search')}>
            <Search />
            搜索计划
            <span className="fill" />
            <kbd>⌘ K</kbd>
          </button>
          <nav>
            {mainNav.map(([k, Icon]) => {
              const count =
                k === 'plan'
                  ? tasks.filter((t) => inPeriod(t, 'day', now) && !t.done).length
                  : tasks.filter((t) => matches(t, k) && (k === 'done' || !t.done)).length
              return (
                <button
                  key={k}
                  className={'nav nav-' + k + (page === k ? ' active' : '')}
                  onClick={() => see(k)}
                >
                  <Icon />
                  {k === 'plan' ? '时间规划' : pages[k]}
                  {count > 0 && <small>{count}</small>}
                </button>
              )
            })}
            <div className="groupHead">计划工具</div>
            {extras.map(([k, Icon]) => (
              <button
                key={k}
                data-view={k}
                className={'nav' + (page === k ? ' active' : '')}
                onClick={() => see(k)}
              >
                <Icon />
                {pages[k]}
                {k === 'focus' && !!timer.until && <small className="link">{clock(remaining)}</small>}
              </button>
            ))}
            <div className="groupHead">
              我的清单
              <button className="icon" title="新建清单" onClick={() => setModal('list')}>
                <Plus />
              </button>
            </div>
            {data.lists.map((l) => (
              <div className={'line listNav' + (list === l ? ' active' : '')} key={l.id}>
                <button className="nav" onClick={() => see('list-' + l.id)}>
                  <i style={{ background: l.color }} />
                  <span>{l.name}</span>
                </button>
                <button
                  className="icon"
                  title={'编辑' + l.name + '清单'}
                  onClick={() => {
                    setTarget(l.id)
                    setModal('list')
                  }}
                >
                  <Ellipsis />
                </button>
              </div>
            ))}
          </nav>
          <div className="sideBottom">
            <button className={'nav' + (page === 'trash' ? ' active' : '')} onClick={() => see('trash')}>
              <Trash2 />
              回收站
            </button>
            <button className="nav" onClick={() => setModal('settings')}>
              <Settings2 />
              设置与备份{available && <small className="link">有新版</small>}
            </button>
          </div>
        </aside>
      )}
      <div className="workspace">
        {trial && (
          <trial.Bar
            remaining={trial.limit + initial.tasks.length - data.tasks.length}
            tasks={tasks}
            weekId={initial.tasks.find((t) => t.span === 'week')?.id || ''}
            date={date}
            view={plan ? (showList || filtersOn || part ? 'filtered' : span) : page}
            overlay={editTask ? 'edit' : modal === 'links' ? 'links-' + target : modal}
            resume={(d, linked) => {
              reset()
              hide(false)
              go(linked ? 'week' : 'day', d)
            }}
            reset={sample}
            info={() => setModal('settings')}
          />
        )}
        {inDemo && !trial && (
          <div className="demo">
            正在体验示例，退出后丢弃示例中的更改
            <button onClick={sample}>
              退出示例 <X />
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="demo danger">
            {error}
            <button onClick={() => write(data)}>重试</button>
            <button onClick={() => setModal('settings')}>导出</button>
          </div>
        )}
        {plan && !inDemo && !modal && !editTask && (
          <ReviewInvite
            data={data}
            today={now}
            commit={commit}
            open={(span, date) => {
              see('review')
              setAnnualPeriod({ span, date })
            }}
          />
        )}
        <div className="toolbar">
          <div className="line left">
            <button className="icon sidebarToggle" title="切换侧栏" onClick={() => hide(!hidden)}>
              <PanelLeft />
            </button>
            {plan ? (
              <>
                <button className="todayBtn" onClick={() => go('day', today())}>
                  今天
                </button>
                <button className="icon" aria-label="上一期" onClick={() => jump(-1)}>
                  <ChevronLeft />
                </button>
                <button className="icon" aria-label="下一期" onClick={() => jump(1)}>
                  <ChevronRight />
                </button>
              </>
            ) : (
              <button className="back" onClick={() => see('plan')}>
                <ChevronLeft />
                时间规划
              </button>
            )}
          </div>
          {plan && (
            <div className="segments scope">
              {levels.map((s) => (
                <button
                  key={s}
                  title={names[s]}
                  className={s === span ? 'sel' : ''}
                  onClick={() => go(s, date, s === 'range' && span === 'range' ? end : undefined)}
                >
                  {spans[s]}
                </button>
              ))}
            </div>
          )}
          <div className="line right">
            {!inDemo && (bridge || hosted) && (
              <CloudBadge
                state={syncStatus}
                open={() => {
                  message('')
                  setModal('sync')
                }}
              />
            )}
            {undo.current.length > 0 && (
              <button className="icon" title="撤销上一步" onClick={revert}>
                <Undo2 />
              </button>
            )}
            {canAdd && (
              <button className="primary" onClick={() => add()}>
                <Plus />
                新建计划
              </button>
            )}
            {page === 'habits' && (
              <button className="primary" onClick={() => add()}>
                <Plus />
                新建习惯
              </button>
            )}
          </div>
        </div>
        <div className="content">
          <main ref={main}>
            <div className={'sheet ' + (day ? 'daily' : '')}>
              <header>
                <div className="heading">
                  <h1>{caption}</h1>
                  {day && (
                    <span>
                      {isToday ? md(date) + '  ' : date.slice(0, 4) + '年  '}星期{dayOf(date)}
                    </span>
                  )}
                </div>
                {!tool && (
                  <div className="line headActions">
                    {day && (
                      <select
                        className={'partPicker ' + (part ? 'link' : '')}
                        aria-label="查看时段"
                        value={part}
                        onChange={(e) => selectPart(e.target.value as Slot | '')}
                      >
                        <option value="">全天</option>
                        {Object.entries(slots).map(([s, name]) => (
                          <option key={s} value={s}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                    {page !== 'trash' && (
                      <div
                        className="counter"
                        title={'已完成 ' + done + ' 项，共 ' + items.length + ' 项'}
                      >
                        <div
                          className="ring"
                          style={{
                            background:
                              'conic-gradient(var(--blue) ' +
                              (items.length ? (100 * done) / items.length : 0) +
                              '%,var(--track) 0%)',
                          }}
                        />
                        <b>
                          {done} / {items.length}
                        </b>
                        {minutes > 0 && <small>{timeText(minutes)}</small>}
                      </div>
                    )}
                    {plan && span !== 'range' && (
                      <button
                        className="icon"
                        title={showList ? '切换到日历视图' : '切换到列表视图'}
                        onClick={() => setListView(!showList)}
                      >
                        {showList ? <LayoutGrid /> : <List />}
                      </button>
                    )}
                    <button
                      className={'icon ' + (filtersOn ? 'link' : '')}
                      title="筛选和排序"
                      onClick={() => filters(!filter)}
                    >
                      <SlidersHorizontal />
                    </button>
                  </div>
                )}
              </header>
              {filter && !tool && (
                <div className="filterBar">
                  <select
                    aria-label="筛选清单"
                    value={filterList}
                    onChange={(e) => {
                      chooseList(e.target.value)
                      setQuickList(undefined)
                    }}
                  >
                    <option value="">所有清单</option>
                    {data.lists.map((l) => (
                      <option value={l.id} key={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="筛选标签" value={tag} onChange={(e) => setTag(e.target.value)}>
                    <option value="">所有标签</option>
                    {tags.map((x) => (
                      <option value={x} key={x}>
                        #{x}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="筛选优先级"
                    value={priority}
                    onChange={(e) => rank(e.target.value)}
                  >
                    <option value="">所有优先级</option>
                    {urgency.map((x, i) => (
                      <option key={x} value={i}>
                        {x}
                      </option>
                    ))}
                  </select>
                  <select aria-label="排序" value={sort} onChange={(e) => sortBy(e.target.value)}>
                    <option value="">计划时间</option>
                    <option value="priority">优先级</option>
                    <option value="deadline">截止时间</option>
                    <option value="latest">最近添加</option>
                  </select>
                  {page !== 'done' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={showDone}
                        onChange={(e) => show(e.target.checked)}
                      />
                      显示已完成
                    </label>
                  )}
                  <button className="link" onClick={reset}>
                    重置
                  </button>
                </div>
              )}
              {plan && span === 'range' && (
                <div className="range">
                  <input
                    type="date"
                    aria-label="从"
                    value={date}
                    onChange={(e) => go('range', e.target.value, end)}
                  />
                  至
                  <input
                    type="date"
                    aria-label="到"
                    value={end}
                    min={date}
                    onChange={(e) => {
                      if (e.target.value >= date) setEnd(e.target.value)
                    }}
                  />
                </div>
              )}
              {page === 'search' ? (
                <div className="quick">
                  <Search />
                  <input
                    autoFocus
                    ref={input}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder="搜索标题、备注、清单、日期或 #标签"
                  />
                  {query && (
                    <button className="icon" onClick={() => search('')}>
                      <X />
                    </button>
                  )}
                </div>
              ) : (
                canAdd && (
                  <form
                    className="quick"
                    onSubmit={(e) => {
                      e.preventDefault()
                      quickAdd()
                    }}
                  >
                    <Plus />
                    <input
                      ref={quickInput}
                      aria-label="快速添加"
                      onPaste={(e) => {
                        const text = e.clipboardData.getData('text')
                        if (text.trim().includes('\n')) {
                          e.preventDefault()
                          beginBatch(text)
                        }
                      }}
                      placeholder="快速添加计划"
                      enterKeyHint="done"
                      value={quick}
                      onChange={(e) => type(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229))
                          e.preventDefault()
                      }}
                    />
                    <ListPicker
                      label="快速添加清单"
                      lists={data.lists}
                      value={quickListId}
                      empty={defaultList ? '无清单' : '清单'}
                      onChange={(id) => {
                        setQuickList(id)
                        quickInput.current?.focus({ preventScroll: true })
                      }}
                    />
                    <button
                      className="batchIcon"
                      type="button"
                      title="批量添加"
                      onClick={() => beginBatch(quick)}
                    >
                      <ListPlus />
                    </button>
                    <button type="submit" title="快速添加" disabled={!quick.trim()}>
                      <CornerDownLeft />
                    </button>
                  </form>
                )
              )}
              {canAdd && page !== 'search' && !!quick.trim() && (
                <div className="quickInfo">
                  <CalendarDays />
                  {when(newTask(preset(parsed)))} {parsed.duration && timeText(parsed.duration)}{' '}
                  {parsed.priority && urgency[parsed.priority]}{' '}
                  {parsed.tags?.map((x) => '#' + x).join(' ')}
                  <button
                    onClick={() => {
                      add(parsed)
                      clearQuick()
                    }}
                  >
                    补充详情 <ArrowUpRight />
                  </button>
                </div>
              )}
              {conflicts.length > 0 && (
                <button className="collision" onClick={() => edit(conflicts[0])}>
                  <Clock3 />
                  {conflicts[0].time}「{conflicts[0].title}」与其他安排重叠，点击调整
                  <ChevronRight />
                </button>
              )}
              {plan ? (
                <Planner {...planner} />
              ) : page === 'habits' ? (
                <Habits
                  data={data}
                  commit={commit}
                  edit={(h) => {
                    setTarget(h?.id || '')
                    setModal('habit')
                  }}
                />
              ) : page === 'focus' ? (
                <FocusPanel data={data} state={timer} set={setTimer} remaining={remaining} />
              ) : page === 'review' ? (
                <Review
                  key={annualPeriod?.date}
                  initialPeriod={annualPeriod}
                  data={data}
                  commit={commit}
                  demo={inDemo}
                  cloud={!inDemo && personalSite && syncStatus.linked}
                />
              ) : page === 'board' ? (
                board()
              ) : (
                <>
                  {page === 'tree' ? tree() : <div className="listView">{items.map((t) => row(t))}</div>}
                  {!items.length && (
                    <div className="empty">
                      <div>
                        <NotebookTabs />
                      </div>
                      <h3>
                        {filtersOn || page === 'search'
                          ? '没有匹配的计划'
                          : page === 'trash'
                            ? '回收站是空的'
                            : page === 'done'
                              ? '还没有已完成的计划'
                              : '这里还没有计划'}
                      </h3>
                      {canAdd && page !== 'search' && (
                        <button className="link" onClick={() => add()}>
                          <Plus />
                          添加计划
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
              {plan && !tasks.length && !inDemo && (
                <div className="intro">
                  <button onClick={sample}>
                    <CircleHelp />
                    体验一组示例计划
                    <ArrowUpRight />
                  </button>
                </div>
              )}
            </div>
          </main>
          {rail && <Rail {...planner} />}
        </div>
      </div>
      <DueAlerts
        tasks={data.tasks}
        blocked={!!modal || !!editTask || inDemo}
        openTask={(t) => edit(t)}
      />
      {dateDrop.tray && <DateDropBar {...dateDrop} tray={dateDrop.tray} />}
      <MobileNav
        teams={personalSite && (!inDemo || trial) ? () => share(true) : undefined}
        page={page}
        span={span}
        date={date}
        go={go}
        see={see}
        add={() => add()}
        revealSide={() => hide(false)}
      />
      {modal === 'sync' && sync.current && (
        <CloudPanel client={sync.current} state={syncStatus} close={close} notify={tell} />
      )}
      {modal === 'child-period' && byId.get(target)?.span === 'week' && (
        <Dialog label="新建子计划" close={close}>
          <ChildStart
            date={byId.get(target)!.date}
            create={(choice) => {
              close()
              add({ ...choice, parent: target, list: byId.get(target)!.list })
            }}
          />
        </Dialog>
      )}
      {modal === 'links' && byId.has(target) && (
        <LinkDialog
          goal={byId.get(target)!}
          tasks={tasks}
          index={byId}
          lists={listsById}
          close={close}
          create={() => {
            close()
            child(byId.get(target)!)
          }}
          apply={(changes) => {
            linkPlans(target, changes)
            close()
          }}
        />
      )}
      {modal === 'batch' && (
        <Dialog wide label="批量添加计划" close={close}>
          <div className="bulk">
            <div className="batchDestination">
              <span>所有计划加入</span>
              <ListPicker
                label="批量添加清单"
                lists={data.lists}
                value={batchListId}
                onChange={setBatchList}
                empty="无清单"
              />
            </div>
            <p>每行一项。没有写日期的计划沿用当前视图。</p>
            <textarea
              rows={6}
              autoFocus
              placeholder={'明天上午 准备会议材料\n下周 整理文件\n本季度 读完三本书'}
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
            />
            {bulk.map((t, i) => (
              <div className="line" key={i}>
                <small>{when(t)}</small>
                <span>{t.title}</span>
                <small>{t.tags.map((x) => '#' + x).join(' ')}</small>
              </div>
            ))}
          </div>
          <div className="footer">
            <span className="fill" />
            <button onClick={close}>取消</button>
            <button
              className="primary"
              disabled={!bulk.length}
              onClick={() => {
                if (!mutate([...data.tasks, ...bulk], '已添加 ' + bulk.length + ' 项计划')) return
                close()
                clearQuick()
              }}
            >
              添加 {bulk.length} 项
            </button>
          </div>
        </Dialog>
      )}
      {editTask && (
        <Editor
          key={editTask.id}
          task={editTask}
          openReminder={editor?.openReminder}
          data={data}
          close={close}
          persist={persist}
          remove={() => remove(editTask)}
          focus={startFocus}
        />
      )}
      {(modal === 'list' || modal === 'habit') && (
        <Named
          label={(target ? '编辑' : '新建') + (modal === 'list' ? '清单' : '习惯')}
          initial={
            named ? { name: 'name' in named ? named.name : named.title, color: named.color } : undefined
          }
          save={nameSave}
          close={close}
          remove={named ? nameRemove : undefined}
        />
      )}
      {modal === 'settings' && trial && <trial.Info close={close} />}
      {modal === 'settings' && !trial && (
        <Settings
          available={available}
          canRefresh={
            syncStatus.phase === 'ready' && !timer.until && !quick.trim() && !error && !editTask
          }
          data={data}
          close={close}
          inDemo={inDemo}
          sample={sample}
          notify={tell}
          restore={(d) => {
            commit(d, '已恢复备份')
            close()
            setTimer(initTimer)
            see('plan')
          }}
        />
      )}
      {msg && (
        <div
          className={trial && msg.startsWith('体验版') ? 'toast trialWarning' : 'toast'}
          role="status"
        >
          <span>{msg}</span>
          {resetTask && !resetTask.deleted && !resetTask.remind && !editTask && !modal && (
            <button
              onClick={() => {
                message('')
                edit(resetTask, true)
              }}
            >
              重设提醒
            </button>
          )}
          {undo.current.length > 0 && msg !== '已撤销' && !(trial && msg.startsWith('体验版')) && (
            <button onClick={revert}>撤销</button>
          )}
          <button aria-label="关闭提示" onClick={() => message('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
registerUpdates()
const root = createRoot(document.getElementById('root')!)
function launch(firstTeam = '') {
  load()
    .then((data) => root.render(<App initial={data} firstTeam={firstTeam} />))
    .catch((e) =>
      root.render(
        <div className="fatal">
          <h1>无法载入计划</h1>
          <p>{String(e)}</p>
          <p>已保留原文件，请检查数据目录和 Backups 中的历史版本。</p>
          {bridge && (
            <button className="primary" onClick={() => native('reveal')}>
              打开数据目录
            </button>
          )}
        </div>,
      ),
    )
}
if (personalSite && hosted) {
  root.render(<div className="fatal">正在连接无敌计划大王…</div>)
  permitted()
    .then((ok) =>
      ok
        ? launch()
        : root.render(
            <PairScreen
              invite={incoming}
              onReady={(id) => {
                if (id) incoming = ''
                launch(id)
              }}
            />,
          ),
    )
    .catch(() =>
      root.render(
        <PairScreen
          invite={incoming}
          onReady={(id) => {
            if (id) incoming = ''
            launch(id)
          }}
        />,
      ),
    )
} else launch()
