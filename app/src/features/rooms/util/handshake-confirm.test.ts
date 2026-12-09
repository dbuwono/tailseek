import assert from 'node:assert/strict'
import test from 'node:test'

import type { HandshakeStatus } from '@tailseek/sdk'

import { ApiError } from '../../auth/data-access/api-fetch.ts'
import { confirmWithRetry, keepComplete } from './handshake-confirm.ts'
import { NOT_ON_DEVNET } from './handshake-error.ts'

/** A `post` that answers `tx_not_found` `misses` times, then `status`; it counts its calls. */
function poster(misses: number, status: HandshakeStatus = 'waiting') {
  let calls = 0
  const post = async () => {
    calls++
    if (calls <= misses) throw new ApiError('tx_not_found', 'not yet')
    return { status }
  }
  return { calls: () => calls, post }
}

function waiter() {
  const waited: number[] = []
  return { wait: async (ms: number) => void waited.push(ms), waited }
}

test('answers at once when the server sees the transaction', async () => {
  const { calls, post } = poster(0, 'complete')
  const { wait, waited } = waiter()
  assert.equal(await confirmWithRetry(post, wait), 'complete')
  assert.equal(calls(), 1)
  assert.deepEqual(waited, [])
})

test('asks again after 2 and 4 seconds while the transaction is not found', async () => {
  const { calls, post } = poster(2)
  const { wait, waited } = waiter()
  assert.equal(await confirmWithRetry(post, wait), 'waiting')
  assert.equal(calls(), 3)
  assert.deepEqual(waited, [2000, 4000])
})

test('after 2, 4 and 8 seconds it gives up with tx_not_found', async () => {
  const { calls, post } = poster(99)
  const { wait, waited } = waiter()
  await assert.rejects(confirmWithRetry(post, wait), { code: 'tx_not_found', message: NOT_ON_DEVNET })
  assert.equal(calls(), 4)
  assert.deepEqual(waited, [2000, 4000, 8000])
})

test('any other failure is thrown without retrying', async () => {
  const { wait, waited } = waiter()
  await assert.rejects(
    confirmWithRetry(() => Promise.reject(new ApiError('wrong_signer', 'x')), wait),
    { code: 'wrong_signer' },
  )
  assert.deepEqual(waited, [])
})

test('a complete handshake is never taken back to waiting', () => {
  const done = { handshakeId: 'h', signature: 's', status: 'complete' as const }
  const late = { handshakeId: 'h', signature: 's', status: 'waiting' as const }
  assert.equal(keepComplete(done, late), done)
  assert.equal(keepComplete(late, done), done)
  assert.equal(keepComplete(null, late), late)
})
