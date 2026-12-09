import assert from 'node:assert/strict'
import test from 'node:test'

import { ownedRoom, seedJoined, shouldClear } from './joined-room.ts'

const room = { closesAt: '2026-01-01T10:00:00Z', id: 'a', isPublic: true, lat: 1, lng: 2, name: 'A', radiusM: 50 }
const stored = { address: 'me', room }
const at = Date.parse('2026-01-01T09:00:00Z')

test('seeds an empty room view for the stored room of this account', () => {
  const seed = seedJoined(stored, 'me', 'a', at)
  assert.equal(seed?.room, room)
  assert.deepEqual(seed?.members, [])
})

test('nothing for another account, another room, a closed room or junk', () => {
  assert.equal(seedJoined(stored, 'you', 'a', at), undefined)
  assert.equal(seedJoined(stored, null, 'a', at), undefined)
  assert.equal(seedJoined(stored, 'me', 'b', at), undefined)
  assert.equal(seedJoined(stored, 'me', 'a', Date.parse('2026-01-01T10:00:00Z')), undefined)
  assert.equal(seedJoined(undefined, 'me', 'a', at), undefined)
  assert.equal(seedJoined(room, 'me', 'a', at), undefined)
})

test('ownedRoom needs the same address', () => {
  assert.equal(ownedRoom(stored, 'me'), room)
  assert.equal(ownedRoom(stored, 'you'), undefined)
})

test('shouldClear: any room with no id, else only the same id', () => {
  assert.equal(shouldClear(stored), true)
  assert.equal(shouldClear(stored, 'a'), true)
  assert.equal(shouldClear(stored, 'b'), false)
  assert.equal(shouldClear(undefined), false)
})
