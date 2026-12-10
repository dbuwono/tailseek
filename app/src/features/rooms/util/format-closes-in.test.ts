import assert from 'node:assert/strict'
import test from 'node:test'

import { formatClosesIn } from './format-closes-in.ts'

const now = Date.parse('2026-01-01T00:00:00Z')
const at = (min: number) => new Date(now + min * 60_000).toISOString()

test('one unit: minutes under an hour, hours under a day, else days', () => {
  assert.equal(formatClosesIn(at(5), now), 'closes in 5m')
  assert.equal(formatClosesIn(at(59), now), 'closes in 59m')
  assert.equal(formatClosesIn(at(60), now), 'closes in 1h')
  assert.equal(formatClosesIn(at(125), now), 'closes in 2h')
  assert.equal(formatClosesIn(at(23 * 60 + 29), now), 'closes in 23h')
  assert.equal(formatClosesIn(at(23 * 60 + 30), now), 'closes in 1d')
  // The QA header: 167h 57m left of a 7-day demo room.
  assert.equal(formatClosesIn(at(167 * 60 + 57), now), 'closes in 7d')
})

test('closed at or past the time, and for a bad date', () => {
  assert.equal(formatClosesIn(at(0), now), 'closed')
  assert.equal(formatClosesIn(at(-3), now), 'closed')
  assert.equal(formatClosesIn('garbage', now), 'closed')
})
