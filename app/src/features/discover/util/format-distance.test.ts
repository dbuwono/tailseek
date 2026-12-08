import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDistance } from './format-distance.ts'

test('metres under a kilometre, kilometres above, and no "1000 m"', () => {
  assert.equal(formatDistance(120.2), '120 m away')
  assert.equal(formatDistance(1400), '1.4 km away')
  assert.equal(formatDistance(999.6), '1.0 km away')
})
