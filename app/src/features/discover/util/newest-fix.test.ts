import assert from 'node:assert/strict'
import test from 'node:test'

import { newestFix } from './newest-fix.ts'

test('the fix that started last wins, whatever order they finish in', () => {
  const old = { at: 1, id: 'old' }
  const fresh = { at: 2, id: 'fresh' }
  assert.equal(newestFix(null, old), old)
  assert.equal(newestFix(old, fresh), fresh)
  assert.equal(newestFix(fresh, old), fresh)
})
