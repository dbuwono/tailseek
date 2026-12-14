import assert from 'node:assert/strict'
import test from 'node:test'

import { formatDistance } from './format-distance.ts'

test('metres under a kilometre, one decimal under 10 km, whole kilometres above', () => {
  assert.equal(formatDistance(120.2), '120 m away')
  assert.equal(formatDistance(1400), '1.4 km away')
  assert.equal(formatDistance(999.6), '1.0 km away')
  assert.equal(formatDistance(9940), '9.9 km away')
  assert.equal(formatDistance(9960), '10 km away')
  assert.equal(formatDistance(11_706_200), '11,706 km away')
})
