import assert from 'node:assert/strict'
import test from 'node:test'

import { ApiError } from '../data-access/api-fetch.ts'
import { describeSignInError, errorLine, isWalletCanceled, WrongAccountError } from './sign-in-error.ts'

test('a closed wallet is not an error to scold', () => {
  for (const error of [
    new Error('CancellationException: x'),
    new Error('Local association cancelled by user'),
    new Error('authorization request failed'),
    Object.assign(new Error('x'), { code: 'ERROR_ASSOCIATION_CANCELLED' }),
    { message: 'Local association cancelled by user' },
    { code: 'Session not established: Local association cancelled by user' },
    { code: 'authorization-declined' },
    { code: 'request-declined' },
    { code: 'cancelled' },
  ]) {
    assert.equal(isWalletCanceled(error), true)
    assert.equal(describeSignInError(error).title, 'You closed the wallet')
  }
  assert.equal(isWalletCanceled(new Error('boom')), false)
})

test('server codes map to fixed lines', () => {
  assert.equal(describeSignInError(new ApiError('network', 'x')).title, 'Offline')
  assert.equal(describeSignInError(new ApiError('nonce_expired', 'x')).title, 'Request timed out')
  assert.equal(describeSignInError(new ApiError('nonce_used', 'x')).title, 'Request timed out')
  assert.equal(describeSignInError(new ApiError('bad_signature', 'x')).title, "Can't verify")
  assert.equal(describeSignInError(new WrongAccountError()).title, 'Another account signed')
})

test('anything else never shows its own text', () => {
  for (const error of [new Error('secret stack text'), new ApiError('internal', 'secret server text'), 'x', null]) {
    const { text } = describeSignInError(error)
    assert.equal(text, 'Something went wrong. Try again.')
  }
})

test('read and save errors are offline or generic', () => {
  assert.match(errorLine(new ApiError('network', 'x')), /connection/)
  assert.equal(errorLine(new Error('raw')), 'Something went wrong. Try again.')
})
