import assert from 'node:assert/strict'
import test from 'node:test'

import { storyLine } from './story-line.ts'

const token = (holders: number, avgHoldDays: number | null) => ({ avgHoldDays, holders, symbol: 'JUP', token: 'jup' })

test('story line: both parts, months from 60 days', () => {
  assert.equal(
    storyLine({ memberCount: 5, roomPnlPct: 12.4, sharedBag: [token(3, 120)] }),
    'Avg hold 4 mo · room +12% vs market',
  )
  assert.equal(
    storyLine({ memberCount: 3, roomPnlPct: -3.2, sharedBag: [token(3, 23)] }),
    'Avg hold 23 d · room −3% vs market',
  )
})

test('story line: hidden below 3 members or with no part', () => {
  assert.equal(storyLine({ memberCount: 2, roomPnlPct: 12, sharedBag: [token(3, 120)] }), null)
  assert.equal(storyLine({ memberCount: 3, roomPnlPct: null, sharedBag: [] }), null)
  assert.equal(storyLine({ memberCount: 3, roomPnlPct: null, sharedBag: [token(3, null)] }), null)
})

test('story line: a null part is left out', () => {
  assert.equal(storyLine({ memberCount: 3, roomPnlPct: null, sharedBag: [token(3, 23)] }), 'Avg hold 23 d')
  assert.equal(storyLine({ memberCount: 3, roomPnlPct: 0.2, sharedBag: [] }), 'Room 0% vs market')
})

test('story line: hold is weighted by holders and skips tokens without a hold', () => {
  // (3 × 10 + 9 × 50) / 12 = 40; the null token adds no days and no holders.
  assert.equal(
    storyLine({ memberCount: 9, roomPnlPct: null, sharedBag: [token(3, 10), token(9, 50), token(6, null)] }),
    'Avg hold 40 d',
  )
})

test('story line: days up to 59, then months; under a day', () => {
  const hold = (days: number) => storyLine({ memberCount: 3, roomPnlPct: null, sharedBag: [token(3, days)] })
  assert.equal(hold(59.4), 'Avg hold 59 d')
  assert.equal(hold(59.6), 'Avg hold 2 mo')
  assert.equal(hold(60), 'Avg hold 2 mo')
  assert.equal(hold(0.2), 'Avg hold <1 d')
})
