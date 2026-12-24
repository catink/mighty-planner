import assert from 'node:assert/strict'
import test from 'node:test'
import { beijingDay } from '../src/beijing'
import { validData } from '../src/model'
import type { Data } from '../src/types'
import { muteReviewInvite, reviewInviteWindow } from '../src/reviewInviteWindow'

const data: Data = {
  version: 1,
  tasks: [],
  lists: [],
  habits: [],
  focus: [],
  reviews: { 'week-2026-12-21': '我的记录' },
}

test('annual invitation uses Beijing boundaries with seven catch-up days, never quarterly', () => {
  const at = (stamp: string) => reviewInviteWindow(beijingDay(Date.parse(stamp)), {})
  assert.equal(at('2026-12-30T15:59:59Z'), null)
  const offer = at('2026-12-30T16:00:00Z')
  assert.deepEqual(offer, { year: '2026', end: '2026-12-31', lastDay: '2027-01-07' })
  assert.deepEqual(at('2027-01-07T15:59:59Z'), offer)
  assert.equal(at('2027-01-07T16:00:00Z'), null)
  for (const date of ['2028-03-31', '2028-06-30', '2028-09-30', '2028-10-01']) {
    assert.equal(reviewInviteWindow(date, {}), null)
  }
})

test('snooze, dismiss and saved films do not repeat or suppress the next year', () => {
  const now = '2026-12-31'
  const first = reviewInviteWindow(now, data.reviews)!
  const later = muteReviewInvite(data, now)
  assert.equal(reviewInviteWindow(now, later.reviews), null)
  assert.deepEqual(reviewInviteWindow('2027-01-01', later.reviews), first)
  const dismissed = muteReviewInvite(later, first.lastDay)
  assert.ok(validData(dismissed))
  assert.equal(dismissed.reviews['week-2026-12-21'], '我的记录')
  assert.equal(reviewInviteWindow(first.lastDay, JSON.parse(JSON.stringify(dismissed)).reviews), null)
  assert.ok(reviewInviteWindow('2027-12-31', dismissed.reviews))
  assert.equal(reviewInviteWindow(now, { '@year-film-2026': '{}' }), null)
  assert.equal(reviewInviteWindow('2027-01-04', { '@year-film-2026': '{}' }), null)
  assert.ok(reviewInviteWindow(now, { 'year-2026-01-01': '年笔记' }))
})
