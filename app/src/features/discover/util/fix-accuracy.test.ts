import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

import { fixAccuracy, raceTimeout, UNKNOWN_ACCURACY_M } from './fix-accuracy.ts'

test('a missing accuracy is the worst case, a real one is kept', () => {
  assert.equal(fixAccuracy(null), UNKNOWN_ACCURACY_M)
  assert.equal(fixAccuracy(undefined), UNKNOWN_ACCURACY_M)
  assert.equal(fixAccuracy(0), 0)
  assert.equal(fixAccuracy(12), 12)
})

test('work that settles in time wins', async () => {
  assert.equal(await raceTimeout(Promise.resolve(1), 1000, () => new Error('late')), 1)
})

test('work that is too slow rejects with the timeout error', async () => {
  await assert.rejects(
    raceTimeout(new Promise(() => {}), 5, () => new Error('late')),
    /late/,
  )
})

test('the timer is cleared once the work settles', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const clear = mock.method(globalThis, 'clearTimeout')
  try {
    await raceTimeout(Promise.resolve(1), 60_000, () => new Error('late'))
    assert.equal(clear.mock.callCount(), 1)
  } finally {
    mock.restoreAll()
    mock.timers.reset()
  }
})
