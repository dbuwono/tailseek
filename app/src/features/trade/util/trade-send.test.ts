import assert from 'node:assert/strict'
import test from 'node:test'

import { confirmSent, heldStep, type SignatureState, tradeFailure } from './trade-send.ts'

const err = (message: string, code?: unknown) => Object.assign(new Error(message), { code })

test('a decline before the send is a cancel; a refusal that is not the person is not sent', () => {
  for (const code of [-3, -1, 'Session not established: Local association cancelled by user', 'authorization-declined'])
    assert.equal(tradeFailure(err('x', code)), 'cancelled', String(code))
  for (const code of [-2, -5, 'ERROR_WALLET_NOT_FOUND', 'no-wallet-found'])
    assert.equal(tradeFailure(err('x', code)), 'not_sent', String(code))
})

test('a close that can come after the send is held like any send that may have gone', () => {
  for (const code of ['request-declined', 'cancelled', 'session-closed'])
    assert.equal(tradeFailure(err('x', code)), 'check', code)
})

test('a held swap waits until its blockhash is past landing on the trailing RPC, unless the balance moved', () => {
  const swap = { before: 500n, lastValidBlockHeight: 1_000n }
  assert.equal(heldStep(swap, 900n, 500n), 'wait')
  assert.equal(heldStep(swap, 1_001n, 500n), 'wait')
  assert.equal(heldStep(swap, 1_030n, 500n), 'wait')
  assert.equal(heldStep(swap, 1_031n, 500n), 'gone')
  assert.equal(heldStep(swap, 900n, 750n), 'landed')
  assert.equal(heldStep(swap, 2_000n, 0n), 'landed')
})

test('a stale blockhash is expired, whatever the code', () => {
  assert.equal(tradeFailure(err('Transaction simulation failed: Blockhash not found', -4)), 'expired')
  assert.equal(tradeFailure(err('block height exceeded', 'wallet-error')), 'expired')
})

test('anything else may have sent', () => {
  for (const code of [-4, 'Timed out waiting for response', 'wallet-error', 'EUNSPECIFIED', undefined])
    assert.equal(tradeFailure(err('x', code)), 'check', String(code))
  assert.equal(tradeFailure(undefined), 'check')
})

/** Runs `confirmSent` over fixed answers, one per poll. */
function confirmOver(heights: bigint[], states: SignatureState[]) {
  let i = 0
  const waits: number[] = []
  const done = confirmSent({
    blockHeight: async () => heights[Math.min(i, heights.length - 1)]!,
    lastValidBlockHeight: 100n,
    status: async () => states[Math.min(i++, states.length - 1)] ?? null,
    wait: async (ms) => waits.push(ms),
  })
  return done.then((outcome) => ({ outcome, waits: waits.length }))
}

test('confirmed or finalized ends the wait; processed keeps waiting', async () => {
  assert.deepEqual(
    await confirmOver(
      [90n],
      [null, { err: null, confirmationStatus: 'processed' }, { err: null, confirmationStatus: 'confirmed' }],
    ),
    { outcome: 'confirmed', waits: 2 },
  )
  assert.deepEqual(await confirmOver([90n], [{ err: null, confirmationStatus: 'finalized' }]), {
    outcome: 'confirmed',
    waits: 0,
  })
})

test('an onchain error is a failure', async () => {
  assert.equal(
    (await confirmOver([90n], [{ err: { InstructionError: [3, 'x'] }, confirmationStatus: 'confirmed' }])).outcome,
    'failed',
  )
})

test('no status once the height passed the last valid one is expired; at it, it still waits', async () => {
  assert.deepEqual(await confirmOver([100n, 101n], [null, null]), { outcome: 'expired', waits: 1 })
  assert.equal((await confirmOver([101n], [{ err: null, confirmationStatus: 'confirmed' }])).outcome, 'confirmed')
})
