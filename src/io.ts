import { reminderMillis } from './beijing'
import { hosted, record } from './device'
import type { Data, Task } from './types'
import { validData, addDays, bounds } from './model'

import { empty } from './examples'
export { empty, demo } from './examples'

export const bridge = (window as any).webkit?.messageHandlers?.native
export async function native(action: string, payload: unknown = ''): Promise<string> {
  return bridge.postMessage({ action, payload })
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
