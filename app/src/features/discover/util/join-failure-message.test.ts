import assert from 'node:assert/strict'
import test from 'node:test'

import { FixTimeoutError, FixUnavailableError, joinFailureMessage } from './join-failure-message.ts'

const coded = (code: string) => Object.assign(new Error('x'), { code })

test('a join error code shows its own copy', () => {
  assert.equal(joinFailureMessage(coded('outside_radius')), 'You are outside this room. Walk into its circle to join.')
  assert.equal(joinFailureMessage(coded('room_closed')), 'This room has closed.')
})

test('a fix timeout asks for a window', () => {
  assert.equal(joinFailureMessage(new FixTimeoutError()), 'Could not get a precise location. Try again near a window.')
})

test('any other failure is the generic line', () => {
  for (const e of [coded('network'), coded('internal'), new Error('boom'), 'nope', null]) {
    assert.equal(joinFailureMessage(e), 'Could not join. Try again.')
  }
})

test('location off asks to allow it', () => {
  assert.equal(joinFailureMessage(new FixUnavailableError()), 'Location is off. Allow it to join.')
})
