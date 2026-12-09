import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CONFIRM_RETRY_MS,
  handshakeErrorMessage,
  isSessionClosed,
  isTransientError,
  NOT_ON_DEVNET,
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

test('a closed wallet session is told by name and code', () => {
  const closed = Object.assign(new Error('closed'), {
    code: 'ERROR_SESSION_CLOSED',
    name: 'SolanaMobileWalletAdapterError',
  })
  assert.equal(isSessionClosed(closed), true)
  assert.equal(isSessionClosed(err('x', 'ERROR_SESSION_CLOSED')), false)
  assert.equal(isSessionClosed(null), false)
})

test('only a network or devnet failure is worth another refresh', () => {
  assert.equal(isTransientError(err('x', 'network')), true)
  assert.equal(isTransientError(err('x', 'upstream_error')), true)
  assert.equal(isTransientError(err(NOT_ON_DEVNET, 'tx_not_found')), false)
  assert.equal(isTransientError(err('x', 'not_found')), false)
  assert.equal(isTransientError(undefined), false)
})
