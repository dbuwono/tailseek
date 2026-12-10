import assert from 'node:assert/strict'
import test from 'node:test'

import { fearGreedBand } from './fear-greed.ts'

test('a value falls in its fifth of the scale', () => {
  assert.deepEqual(fearGreedBand(0), { index: 0, label: 'Extreme fear' })
  assert.deepEqual(fearGreedBand(39.9), { index: 1, label: 'Fear' })
  assert.deepEqual(fearGreedBand(50), { index: 2, label: 'Neutral' })
  assert.deepEqual(fearGreedBand(62), { index: 3, label: 'Greed' })
  assert.deepEqual(fearGreedBand(100), { index: 4, label: 'Extreme greed' })
})

test('a value off the scale stays on the bar', () => {
  assert.equal(fearGreedBand(-5).index, 0)
  assert.equal(fearGreedBand(140).index, 4)
})
