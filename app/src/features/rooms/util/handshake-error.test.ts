import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CONFIRM_RETRY_MS,
  handshakeErrorMessage,
  isTransientError,
  mayHaveSent,
  memoStep,
  NOT_ON_DEVNET,
  STILL_CHECKING,
  WALLET_NOT_SENT,
  WALLET_TIMED_OUT,
} from './handshake-error.ts'

const err = (message: string, code?: unknown) => Object.assign(new Error(message), { code })

test('each failure has its own line', () => {
  assert.equal(
    handshakeErrorMessage(err('Not enough SOL to pay transaction fees on this cluster.')),
    'Your wallet needs devnet SOL.',
  )
  assert.equal(handshakeErrorMessage(err('declined', -3)), 'Signing cancelled.')
  assert.equal(handshakeErrorMessage(err('declined', -1)), 'Signing cancelled.')
  assert.equal(handshakeErrorMessage(err('x', 'wrong_signer')), 'Sign with your sign-in wallet.')
  assert.equal(handshakeErrorMessage(err('x', 'tx_used')), 'That transaction was already used.')
  assert.equal(handshakeErrorMessage(err('x', 'upstream_error')), 'Devnet did not answer. Try again.')
  assert.equal(handshakeErrorMessage(err(NOT_ON_DEVNET, 'tx_not_found')), NOT_ON_DEVNET)
})

test('anything else gets the generic line', () => {
  assert.equal(handshakeErrorMessage(err('boom')), 'Handshake failed. Try again.')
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

test('only failures that can follow a send are looked up on devnet', () => {
  assert.equal(mayHaveSent(err('x', 'Timed out waiting for response')), true)
  assert.equal(mayHaveSent(err('x', 'Failed to end session')), true)
  assert.equal(mayHaveSent(err('x', 'ERROR_SESSION_CLOSED')), false)
  assert.equal(mayHaveSent(err('x', -4)), true)
  assert.equal(mayHaveSent(err('x', 'Timed out waiting for local association to be ready')), false)
  assert.equal(mayHaveSent(err('x', -3)), false)
  assert.equal(mayHaveSent(err('Timed out waiting for response')), false)
  assert.equal(mayHaveSent(null), false)
})

test('only a network or devnet failure is worth another refresh', () => {
  assert.equal(isTransientError(err('x', 'network')), true)
  assert.equal(isTransientError(err('x', 'upstream_error')), true)
  assert.equal(isTransientError(err(NOT_ON_DEVNET, 'tx_not_found')), false)
  assert.equal(isTransientError(err('x', 'not_found')), false)
  assert.equal(isTransientError(undefined), false)
})
