import assert from 'node:assert/strict'
import test from 'node:test'

import { beatStep, walkedOut } from './presence.ts'

test('only the inside to outside change asks for an immediate heartbeat', () => {
  assert.equal(walkedOut(true, false), true)
  assert.equal(walkedOut(true, true), false)
  assert.equal(walkedOut(false, false), false)
  assert.equal(walkedOut(false, true), false)
})

test('a heartbeat the server answers with you still in confirms the room, also a restored one', () => {
  assert.equal(beatStep(null, true, true), 'confirm')
  assert.equal(beatStep(null, false, false), 'confirm')
})

test('a timed-out member rejoins only inside a room joined in this run', () => {
  assert.equal(beatStep('timeout', true, false), 'rejoin')
  assert.equal(beatStep('timeout', false, false), 'clear')
  // restored from storage: the server dropped you, so the app stops saying "You're in" and waits for a tap on Join
  assert.equal(beatStep('timeout', true, true), 'clear')
})

test('outside or closed always clears', () => {
  assert.equal(beatStep('outside', true, false), 'clear')
  assert.equal(beatStep('closed', true, false), 'clear')
})
