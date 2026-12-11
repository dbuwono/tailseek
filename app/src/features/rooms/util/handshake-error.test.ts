import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CONFIRM_RETRY_MS,
  handshakeErrorMessage,
  isTransientError,
  mayHaveSent,
  endedByUser,
  memoStep,
  NOT_ONCHAIN,
  SIGNING_CANCELLED,
  STILL_CHECKING,
  WALLET_NOT_SENT,
  WALLET_TIMED_OUT,
} from './handshake-error.ts'

const err = (message: string, code?: unknown) => Object.assign(new Error(message), { code })

test('each failure has its own line', () => {
  assert.equal(
    handshakeErrorMessage(err('Not enough SOL to pay transaction fees on this cluster.', 'insufficient_sol')),
    'Your wallet needs a little SOL for the fee.',
  )
  assert.equal(handshakeErrorMessage(err('declined', -3)), 'Signing cancelled.')
  assert.equal(handshakeErrorMessage(err('declined', -1)), 'Signing cancelled.')
  assert.equal(handshakeErrorMessage(err('x', 'wrong_signer')), 'Sign with your sign-in wallet.')
  assert.equal(handshakeErrorMessage(err('x', 'tx_used')), 'That transaction was already used.')
  assert.equal(handshakeErrorMessage(err('x', 'upstream_error')), 'Solana did not answer. Try again.')
  assert.equal(handshakeErrorMessage(err(NOT_ONCHAIN, 'tx_not_found')), NOT_ONCHAIN)
})

test('anything else gets the generic line', () => {
  assert.equal(handshakeErrorMessage(err('boom')), 'Handshake failed. Try again.')
  assert.equal(handshakeErrorMessage(err('Not enough SOL')), 'Handshake failed. Try again.')
  assert.equal(handshakeErrorMessage(undefined), 'Handshake failed. Try again.')
})

test('the confirm retries wait 2, 4 and 8 seconds', () => {
  assert.deepEqual(CONFIRM_RETRY_MS, [2000, 4000, 8000])
})

test('a wallet timeout says so, not failed', () => {
  assert.equal(handshakeErrorMessage(err('x', 'Timed out waiting for response')), WALLET_TIMED_OUT)
  assert.equal(handshakeErrorMessage(err('x', 'Timed out waiting for local association to be ready')), WALLET_TIMED_OUT)
  assert.equal(handshakeErrorMessage(err('x', 'Failed to end session')), WALLET_TIMED_OUT)
})

test('only a wallet that did not submit says it did not send', () => {
  assert.equal(handshakeErrorMessage(err('x', -4)), WALLET_NOT_SENT)
  assert.equal(handshakeErrorMessage(err(STILL_CHECKING)), STILL_CHECKING)
})

test('backing out of the wallet is a cancel', () => {
  assert.equal(
    handshakeErrorMessage(err('x', 'Session not established: Local association cancelled by user')),
    'Signing cancelled.',
  )
})

test('a memo is signed again only once its earlier send can no longer land', () => {
  assert.equal(memoStep({ found: false }), 'sign')
  assert.equal(memoStep({ found: true }), 'found')
  assert.equal(memoStep({ blockHeight: 200n, found: true, lastValidBlockHeight: 150n }), 'found')
  assert.equal(memoStep({ blockHeight: 100n, found: false, lastValidBlockHeight: 150n }), 'wait')
  assert.equal(memoStep({ blockHeight: 150n, found: false, lastValidBlockHeight: 150n }), 'wait')
  assert.equal(memoStep({ found: false, lastValidBlockHeight: 150n }), 'wait')
  assert.equal(memoStep({ blockHeight: 151n, found: false, lastValidBlockHeight: 150n }), 'sign')
})

test('once the wallet has the transaction, only definite pre-send codes skip the lookup', () => {
  for (const code of ['Timed out waiting for response', 'Failed to end session', -4, 'EUNSPECIFIED', 'SOMETHING_NEW'])
    assert.equal(mayHaveSent(err('x', code)), true, String(code))
  assert.equal(mayHaveSent(err('no code')), true)
  for (const code of [
    -1,
    -2,
    -3,
    -5,
    'Session not established: Local association cancelled by user',
    'Timed out waiting for local association to be ready',
    'ERROR_WALLET_NOT_FOUND',
  ])
    assert.equal(mayHaveSent(err('x', code)), false, String(code))
})

test('only a network or RPC failure is worth another refresh', () => {
  assert.equal(isTransientError(err('x', 'network')), true)
  assert.equal(isTransientError(err('x', 'upstream_error')), true)
  assert.equal(isTransientError(err(NOT_ONCHAIN, 'tx_not_found')), false)
  assert.equal(isTransientError(err('x', 'not_found')), false)
  assert.equal(isTransientError(undefined), false)
})

test('Seeker Connect: only codes thrown before the send skip the lookup', () => {
  for (const code of ['request-declined', 'cancelled', 'session-closed', 'wallet-error'])
    assert.equal(mayHaveSent(err('x', code)), true, code)
  for (const code of [
    'no-wallet-found',
    'association-failed',
    'authorization-declined',
    'not-configured',
    'no-activity',
    'invalid-argument',
  ])
    assert.equal(mayHaveSent(err('x', code)), false, code)
})

test('Seeker Connect codes get the matching line', () => {
  for (const code of ['authorization-declined', 'request-declined', 'cancelled'])
    assert.equal(handshakeErrorMessage(err('x', code)), 'Signing cancelled.', code)
  for (const code of ['association-failed', 'session-closed'])
    assert.equal(handshakeErrorMessage(err('x', code)), WALLET_TIMED_OUT, code)
  for (const code of ['wallet-error', 'no-wallet-found', 'not-configured', 'no-activity', 'invalid-argument'])
    assert.equal(handshakeErrorMessage(err('x', code)), 'Handshake failed. Try again.', code)
})

test('a wallet closed or declined by the person counts as a cancel, a timeout does not', () => {
  for (const code of ['cancelled', 'request-declined', 'session-closed', -3])
    assert.equal(endedByUser(err('x', code)), true)
  for (const code of ['Timed out waiting for response', -4, 'EUNSPECIFIED'])
    assert.equal(endedByUser(err('x', code)), false)
  assert.equal(handshakeErrorMessage(err(SIGNING_CANCELLED)), SIGNING_CANCELLED)
})
