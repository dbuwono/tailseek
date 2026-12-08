import assert from 'node:assert/strict'
import test from 'node:test'

import { walkedOut } from './presence.ts'

test('only the inside to outside change asks for an immediate heartbeat', () => {
  assert.equal(walkedOut(true, false), true)
  assert.equal(walkedOut(true, true), false)
  assert.equal(walkedOut(false, false), false)
  assert.equal(walkedOut(false, true), false)
})
