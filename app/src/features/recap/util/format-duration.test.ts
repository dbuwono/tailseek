import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDuration } from './format-duration.ts'

const FROM = '2026-12-10T10:00:00.000Z'
const at = (mins: number) => new Date(new Date(FROM).getTime() + mins * 60_000).toISOString()

test('duration: minutes, hours and days, without a zero part', () => {
  assert.equal(formatDuration(FROM, at(0)), '0m')
  assert.equal(formatDuration(FROM, at(45)), '45m')
  assert.equal(formatDuration(FROM, at(180)), '3h')
  assert.equal(formatDuration(FROM, at(200)), '3h 20m')
  assert.equal(formatDuration(FROM, at(1440)), '1d')
  assert.equal(formatDuration(FROM, at(1440 * 2 + 250)), '2d 4h')
})

test('duration: an open room counts up to now; a bad or reversed time gives a dash', () => {
  assert.equal(formatDuration(FROM, null, new Date(at(75)).getTime()), '1h 15m')
  assert.equal(formatDuration(FROM, at(-5)), '—')
  assert.equal(formatDuration('nope', at(5)), '—')
})
