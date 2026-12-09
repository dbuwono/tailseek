import assert from 'node:assert/strict'
import test from 'node:test'

import { formatClosesIn } from './format-closes-in.ts'

const now = Date.parse('2026-01-01T00:00:00Z')
const at = (min: number) => new Date(now + min * 60_000).toISOString()

test('hours and minutes, minutes only, and closed', () => {
  assert.equal(formatClosesIn(at(125), now), 'closes in 2h 5m')
  assert.equal(formatClosesIn(at(5), now), 'closes in 5m')
  assert.equal(formatClosesIn(at(60), now), 'closes in 1h 0m')
  assert.equal(formatClosesIn(at(0), now), 'closed')
  assert.equal(formatClosesIn(at(-3), now), 'closed')
  assert.equal(formatClosesIn('garbage', now), 'closed')
})
