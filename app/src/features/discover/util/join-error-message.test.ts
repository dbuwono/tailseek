import assert from 'node:assert/strict'
import test from 'node:test'

import type { JoinError } from '@tailseek/sdk'

import { joinErrorMessage } from './join-error-message.ts'

test('every join error has its own non-empty message', () => {
  const codes: JoinError[] = ['room_closed', 'mocked_location', 'coarse_location', 'outside_radius']
  const messages = codes.map(joinErrorMessage)
  assert.ok(messages.every((m) => m.length > 0))
  assert.equal(new Set(messages).size, codes.length)
})
