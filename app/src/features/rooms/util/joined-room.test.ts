import assert from 'node:assert/strict'
import test from 'node:test'

import { seedJoined } from './joined-room.ts'

const room = { closesAt: '2026-01-01T10:00:00Z', id: 'a', isPublic: true, lat: 1, lng: 2, name: 'A', radiusM: 50 }
const at = Date.parse('2026-01-01T09:00:00Z')

test('seeds an empty room view for the stored room', () => {
  const seed = seedJoined(room, 'a', at)
  assert.equal(seed?.room, room)
  assert.deepEqual(seed?.members, [])
})

test('nothing for another room, a closed room or junk', () => {
  assert.equal(seedJoined(room, 'b', at), undefined)
  assert.equal(seedJoined(room, 'a', Date.parse('2026-01-01T10:00:00Z')), undefined)
  assert.equal(seedJoined(undefined, 'a', at), undefined)
  assert.equal(seedJoined({ id: 'a' }, 'a', at), undefined)
})
