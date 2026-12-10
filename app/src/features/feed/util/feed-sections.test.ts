import assert from 'node:assert/strict'
import test from 'node:test'

import { feedDay, feedHeading, feedSections } from './feed-sections.ts'

const now = new Date(2026, 11, 10, 9, 30)
const at = (...local: [number, number, number, number?, number?]) => new Date(...local).toISOString()

test('day group: by local calendar day, not by 24 hours', () => {
  assert.equal(feedDay(at(2026, 11, 10, 0, 0), now), 'TODAY')
  assert.equal(feedDay(at(2026, 11, 10, 23, 0), now), 'TODAY')
  assert.equal(feedDay(at(2026, 11, 9, 23, 59), now), 'YESTERDAY')
  assert.equal(feedDay(at(2026, 11, 9, 0, 0), now), 'YESTERDAY')
  assert.equal(feedDay(at(2026, 11, 8, 23, 59), now), 'THIS WEEK')
  assert.equal(feedDay(at(2026, 11, 4, 0, 0), now), 'THIS WEEK')
  assert.equal(feedDay(at(2026, 11, 3, 23, 59), now), 'EARLIER')
  assert.equal(feedDay('garbage', now), 'EARLIER')
})

test('day group crosses a month start', () => {
  const first = new Date(2026, 11, 1, 8)
  assert.equal(feedDay(at(2026, 10, 30, 12), first), 'YESTERDAY')
  assert.equal(feedDay(at(2026, 10, 25, 12), first), 'THIS WEEK')
  assert.equal(feedDay(at(2026, 10, 24, 12), first), 'EARLIER')
})

test('sections keep the order and leave out empty days', () => {
  const a = { at: at(2026, 11, 10, 8), id: 'a' }
  const b = { at: at(2026, 11, 10, 1), id: 'b' }
  const c = { at: at(2026, 11, 6, 12), id: 'c' }
  const d = { at: at(2026, 10, 1, 12), id: 'd' }
  assert.deepEqual(feedSections([a, b, c, d], now), [
    { data: [a, b], title: 'TODAY' },
    { data: [c], title: 'THIS WEEK' },
    { data: [d], title: 'EARLIER' },
  ])
  assert.deepEqual(feedSections([], now), [])
})

test('heading: sentence case, and the weekday of yesterday', () => {
  assert.deepEqual(feedHeading('TODAY', now), { primary: 'Today' })
  assert.deepEqual(feedHeading('THIS WEEK', now), { primary: 'This week' })
  assert.deepEqual(feedHeading('EARLIER', now), { primary: 'Earlier' })
  assert.deepEqual(feedHeading('YESTERDAY', now), { primary: 'Yesterday', secondary: 'Wed' })
  assert.deepEqual(feedHeading('YESTERDAY', new Date(2026, 11, 1, 8)), { primary: 'Yesterday', secondary: 'Mon' })
})
