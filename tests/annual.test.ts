import test from 'node:test'
import assert from 'node:assert/strict'
import { annualFacts } from '../personal/lib/annualFacts.mjs'
import { localFilm, scenesFor, savedFilm } from '../src/annual'
import { newTask } from '../src/model'
import type { Data } from '../src/types'
test('Beijing year uses only completed leaves, no notes, removed items or adjacent dates', () => {
  const start = Date.parse('2025-12-31T16:00Z'),
    end = Date.parse('2026-12-31T16:00Z')
  const data: Data = {
    version: 1,
    reviews: { old: 'secret' },
    habits: [],
    focus: [],
    lists: [],
    tasks: [],
  }
  assert.equal(annualFacts(data, 2026), null)
  data.tasks = [
    newTask({ id: 'goal', title: 'parent', done: start }),
    newTask({ title: 'first', parent: 'goal', notes: 'secret', done: start }),
    newTask({ title: 'last', done: end - 1 }),
    newTask({ title: 'gone', deleted: 1, done: start }),
    newTask({ title: 'old', done: start - 1 }),
    newTask({ title: 'future', done: end }),
  ]
  const f = annualFacts(data, 2026)!
  assert.equal(f.count, 2)
  assert.equal(f.days, 2)
  assert.deepEqual(f.highlights, ['first', 'last'])
  assert(!JSON.stringify(f).includes('secret'))
  const film = localFilm(2026, f)
  assert.deepEqual(savedFilm(JSON.stringify(film), 2026), film)
  assert.equal(savedFilm(JSON.stringify(film), 2027), null)
  assert.equal(scenesFor(film).length, 6)
})
