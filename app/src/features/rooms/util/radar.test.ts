import assert from 'node:assert/strict'
import test from 'node:test'

import { backoffMs, LAST_STEP, ringPlaces } from './radar.ts'

test('backoff: 1, 2, 4, 8, 16, then 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
  assert.equal(backoffMs(LAST_STEP), 30000)
})

test('ring: address order, even spacing, same spots when the input order changes', () => {
  const a = ringPlaces(['c', 'a', 'b', 'd'])
  const b = ringPlaces(['d', 'b', 'a', 'c'])
  assert.deepEqual([...a.keys()], ['a', 'b', 'c', 'd'])
  assert.deepEqual(a.get('b'), b.get('b'))
  const angle = (k: string) => Math.atan2(a.get(k)!.y, a.get(k)!.x)
  assert.ok(Math.abs(angle('b') - angle('a') - Math.PI / 2) < 1e-9)
})
