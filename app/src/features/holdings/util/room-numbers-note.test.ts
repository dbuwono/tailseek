import assert from 'node:assert/strict'
import test from 'node:test'

import { roomNumbersNote } from './room-numbers-note.ts'

const bonk = { avgHoldDays: 38, holders: 5, symbol: 'BONK', token: 'bonk' }

test('a pulse with a Shared Bag waits for a price, not for holders', () => {
  assert.equal(roomNumbersNote('pulse', { sharedBag: [bonk] }), 'Waiting for the first price.')
  assert.equal(roomNumbersNote('pulse', { sharedBag: [] }), 'Starts when 3 holders share a token.')
})

test('the room PnL waits for 3 members with a PnL', () => {
  assert.equal(roomNumbersNote('pnl', { sharedBag: [bonk] }), 'Shows once 3 members have a PnL.')
})
