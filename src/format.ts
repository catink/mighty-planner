import { reminderMillis } from './beijing'
import type { Task, Slot, Span, Repeat } from './types'
import { bounds, periodLabel, today, addDays } from './model'
export const spans: Record<Span, string> = {
  day: '日',
  week: '周',
  month: '月',
  quarter: '季',
  year: '年',
  range: '自定义',
  inbox: '收集箱',
}
export const levels = Object.keys(spans).filter((s) => s !== 'inbox') as Span[]
export const slots: Record<Slot, string> = {
  morning: '上午',
  afternoon: '下午',
  evening: '晚上',
  any: '不限时段',
}
export const repeats: Record<Repeat, string> = {
  none: '不重复',
  daily: '每天',
  weekdays: '周一至周五',
  weekly: '每周',
  biweekly: '每两周',
  monthly: '每月',
  quarterly: '每季度',
  yearly: '每年',
}
export const urgency = ['无优先级', '低优先级', '中优先级', '高优先级']
export const colors = [
  '#5481f9',
  '#a174e8',
  '#26b49b',
  '#f0a33a',
  '#ea6972',
  '#e083bb',
  '#479bac',
  '#838ca3',
]
export const dayOf = (d: string) => '日一二三四五六'[new Date(d + 'T12:00:00').getDay()]
export const md = (d: string) => Number(d.slice(5, 7)) + '月' + Number(d.slice(8)) + '日'
export const short = (d: string) =>
  d === today()
    ? '今天'
    : d === addDays(today(), 1)
      ? '明天'
      : d === addDays(today(), -1)
        ? '昨天'
        : d.slice(0, 4) === today().slice(0, 4)
          ? md(d)
          : d
export const timeText = (min: number) =>
  min >= 60
    ? Math.floor(min / 60) + ' 小时' + (min % 60 ? ' ' + (min % 60) + ' 分钟' : '')
    : min + ' 分钟'
export function when(t: Task) {
  if (t.span === 'inbox') return '收集箱'
  if (t.span === 'day')
    return short(t.date) + (t.time ? ' ' + t.time : t.slot !== 'any' ? ' ' + slots[t.slot] : '')
  return periodLabel(t.span, t.date, t.end)
}
export const ends = (t: Task) => (t.span === 'inbox' ? '' : bounds(t.span, t.date, t.end)[1])
export const late = (t: Task) => !t.done && !t.deleted && !!t.deadline && t.deadline < today()
export const range = (n: number) => Array.from({ length: n }, (_, i) => i)
export const sortTasks = (a: Task, b: Task) =>
  Number(!!a.done) - Number(!!b.done) ||
  a.date.localeCompare(b.date) ||
  (a.time || '25').localeCompare(b.time || '25') ||
  a.order - b.order
export function clashes(t: Task, tasks: Task[]) {
  if (!t.date || !t.time || t.done || t.span !== 'day') return []
  const start = reminderMillis(t.date + 'T' + t.time),
    end = start + Math.max(t.duration, 1) * 60000
  return tasks.filter((x) => {
    if (x.deleted || x.done || !x.time || x.span !== 'day' || x.id === t.id) return false
    const a = reminderMillis(x.date + 'T' + x.time)
    return a < end && a + Math.max(x.duration, 1) * 60000 > start
  })
}
