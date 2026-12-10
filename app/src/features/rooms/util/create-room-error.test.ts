import assert from 'node:assert/strict'
import test from 'node:test'

import { FixTimeoutError, FixUnavailableError } from '../../discover/util/join-failure-message.ts'
import { createRoomErrorMessage } from './create-room-error.ts'

const apiError = (code: string, message: string) => Object.assign(new Error(message), { code })

test('forbidden, not_verified and bad_radius use the server message', () => {
  for (const code of ['forbidden', 'not_verified', 'bad_radius', 'bad_description'])
    assert.equal(createRoomErrorMessage(apiError(code, `server says ${code}`)), `server says ${code}`)
})

test('anything else gets the generic line', () => {
  const generic = "Couldn't create. Try again."
  assert.equal(createRoomErrorMessage(apiError('network', "Can't reach the server.")), generic)
  assert.equal(createRoomErrorMessage(apiError('bad_request', 'Send name')), generic)
  assert.equal(createRoomErrorMessage(new Error('boom')), generic)
  assert.equal(createRoomErrorMessage('x'), generic)
})

test('a missing fix says what to do', () => {
  assert.match(createRoomErrorMessage(new FixUnavailableError()), /Location is off/)
  assert.match(createRoomErrorMessage(new FixTimeoutError()), /location/)
})
