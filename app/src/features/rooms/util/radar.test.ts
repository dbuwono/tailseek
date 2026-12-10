import assert from 'node:assert/strict'
import test from 'node:test'

import { backoffMs, LAST_STEP } from './radar.ts'

test('backoff: 1, 2, 4, 8, 16, then 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
  assert.equal(backoffMs(LAST_STEP), 30000)
})
