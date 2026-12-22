import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderMillis, beijingDay } from '../src/beijing'
import { newTask, iso, toggleDone } from '../src/model'
test('北京时间跨日及季节转换，日期与提醒均不受设备时区影响', () => {
  for (const [wall, utc] of [
    ['2026-12-22T00:00', '2026-12-21T16:00:00Z'],
    ['2027-01-01T00:01', '2026-12-31T16:01:00Z'],
    ['2027-03-14T02:30', '2027-03-13T18:30:00Z'],
    ['2027-07-01T09:00', '2027-07-01T01:00:00Z'],
    ['2027-11-07T01:30', '2027-11-06T17:30:00Z'],
  ]) {
    assert.equal(reminderMillis(wall), Date.parse(utc))
    assert.equal(iso(new Date(utc)), wall.slice(0, 10))
  }
  assert.equal(beijingDay(Date.parse('2026-12-21T15:59:59Z')), '2026-12-21')
  for (const bad of ['', '2027-02-29T09:00', '2026-12-21T25:00', '2026-12-21T06:30Z'])
    assert(Number.isNaN(reminderMillis(bad)))
})
test('重复提醒沿用北京时间，不因美国夏令时平移', () => {
  const one = newTask({ title: '样例', date: '2027-03-13', repeat: 'daily', remind: '2027-03-13T09:00' })
  const two = toggleDone([one], one.id, Date.parse('2027-03-13T01:01:00Z')).find((t) => t.id !== one.id)!
  assert.equal(two.remind, '2027-03-14T09:00')
  assert.equal(reminderMillis(two.remind) - reminderMillis(one.remind), 86400000)
})
