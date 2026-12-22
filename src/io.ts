import { reminderMillis } from './beijing'
import { hosted, record } from './device'
import type { Data, Task } from './types'
import { validData, today, newTask, addDays, bounds } from './model'

export const bridge = (window as any).webkit?.messageHandlers?.native
export async function native(action: string, payload: unknown = ''): Promise<string> {
  return bridge.postMessage({ action, payload })
}
export function empty(): Data {
  return {
    version: 1,
    tasks: [],
    lists: [
      { id: 'work', name: '工作', color: '#5481f9' },
      { id: 'learn', name: '学习', color: '#a174e8' },
      { id: 'life', name: '生活', color: '#26b49b' },
    ],
    reviews: {},
    habits: [],
    focus: [],
  }
}
export function decode(text: string) {
  const d = JSON.parse(text)
  if (!validData(d)) throw Error('数据格式或计划关系异常，未覆盖原有内容')
  return d
}
const key = 'shixu-plans-v1'
export async function load() {
  const raw = bridge ? await native('load') : hosted ? await record('plans') : localStorage.getItem(key)
  if (raw) return decode(raw)
  // An absent local file must not act as a request to wipe the cloud copy.
  const prior = bridge ? await native('cloudStateGet') : hosted ? await record('head') : ''
  if (prior) {
    const snap = JSON.parse(prior)
    if (validData(snap.data)) {
      await save(snap.data)
      return snap.data
    }
    throw Error('同步记录异常，请先检查本机备份')
  }
  return empty()
}
export async function save(data: Data) {
  const text = JSON.stringify(data)
  if (!validData(data)) throw Error('有字段或计划关系不合法，请撤销刚才的更改')
  if (bridge) await native('save', text)
  else if (hosted) await record('plans', text)
  else localStorage.setItem(key, text)
}
export function reminders(data: Data) {
  return data.tasks
    .filter((t) => t.remind && !t.done && !t.deleted)
    .map((t) => ({ at: reminderMillis(t.remind), title: t.title, id: t.id }))
    .filter((r) => r.at > Date.now())
    .sort((a, b) => a.at - b.at)
}
export async function download(name: string, text: string) {
  if (bridge) return native('export', { name, text })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return 'ok'
}
export function calendar(tasks: Task[]) {
  const esc = (s: string) =>
    s
      .replaceAll('\\', '\\\\')
      .replace(/\r\n?|\n/g, '\\n')
      .replace(/[,;]/g, '\\$&')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const date = (d: string) => d.replaceAll('-', '')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Shixu//Planner 1.0//ZH',
    'CALSCALE:GREGORIAN',
    ...tasks
      .filter((t) => !t.deleted && !t.done && t.span !== 'inbox')
      .flatMap((t) => {
        const [start, end] = bounds(t.span, t.date, t.end)
        const dates = t.time
          ? [
              'DTSTART:' +
                new Date(reminderMillis(t.date + 'T' + t.time))
                  .toISOString()
                  .replace(/[-:]/g, '')
                  .slice(0, 15) +
                'Z',
              'DURATION:PT' + (t.duration || 30) + 'M',
            ]
          : ['DTSTART;VALUE=DATE:' + date(start), 'DTEND;VALUE=DATE:' + date(addDays(end, 1))]
        return [
          'BEGIN:VEVENT',
          'UID:' + t.id + '@shixu.local',
          'DTSTAMP:' + stamp,
          ...dates,
          'SUMMARY:' + esc(t.title),
          'DESCRIPTION:' + esc(t.notes),
          'END:VEVENT',
        ]
      }),
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
export function demo() {
  const d = empty(),
    now = today()
  const make = (title: string, opts: Partial<Task> = {}) => {
    const t = newTask({ title, date: now, list: 'work', ...opts })
    d.tasks.push(t)
    return t.id
  }
  const y = make('出版第一本摄影集', { span: 'year', starred: true })
  const q = make('完成全书初稿', { span: 'quarter', parent: y })
  const m = make('完成城市篇', { span: 'month', parent: q })
  const w = make('整理城市夜景专题', { span: 'week', parent: m })
  make('筛选 20 张街头夜景照片', {
    slot: 'morning',
    time: '09:30',
    duration: 45,
    parent: w,
    priority: 3,
    starred: true,
    tags: ['摄影'],
  })
  make('联系印刷工作室', { slot: 'morning', time: '10:30', duration: 20, done: Date.now() })
  make('和设计师确认封面', {
    slot: 'afternoon',
    time: '14:00',
    duration: 60,
    deadline: now,
    tags: ['设计'],
  })
  make('写照片的配文', { slot: 'afternoon', duration: 30, parent: w })
  make('沿江散步，拍一组蓝调时刻', { list: 'life', slot: 'evening', time: '18:30', duration: 40 })
  make('读半小时《看不见的城市》', { list: 'learn', repeat: 'daily', duration: 30 })
  make('调整照片顺序', { date: addDays(now, 1), parent: w })
  make('周末去看摄影展', { date: addDays(now, 4), list: 'life' })
  make('查一下装帧工艺', { date: '', span: 'inbox' })
  d.habits = [
    {
      id: 'exercise',
      title: '拉伸 10 分钟',
      color: '#26b49b',
      days: [-3, -2, -1].map((n) => addDays(now, n)),
    },
  ]
  return d
}
