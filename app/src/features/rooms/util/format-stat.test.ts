import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDays, formatDrawdown, formatSignedPct, formatWhole } from './format-stat.ts'

test('signed percent: sign, decimals, dash for null, no "-0.0"', () => {
  assert.equal(formatSignedPct(2.456, 1), '+2.5%')
  assert.equal(formatSignedPct(-0.5, 2), '-0.50%')
  assert.equal(formatSignedPct(0, 1), '0.0%')
  assert.equal(formatSignedPct(-0.001, 2), '0.00%')
  assert.equal(formatSignedPct(null, 2), '—')
})

test('whole and days: dash for null', () => {
  assert.equal(formatWhole(54.4), '54')
  assert.equal(formatWhole(null), '—')
  assert.equal(formatDays(null), '—')
  assert.equal(formatDays(3.14), '3.1')
  assert.equal(formatDays(42.4), '42')
})

test('drawdown fraction shows as a whole percent', () => {
  assert.equal(formatDrawdown(0.6), '60%')
  assert.equal(formatDrawdown(null), '—')
})
