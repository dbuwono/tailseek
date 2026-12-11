import assert from 'node:assert/strict'
import test from 'node:test'

import type { PublicRoom } from '@tailseek/sdk'

import { pickRoom } from './pick-room.ts'

const room = (id: string, lat: number, radiusM: number): PublicRoom => ({
  description: null,
  id,
  lat,
  lng: 0,
  memberCount: 1,
  name: id,
  radiusM,
  topToken: null,
})
// 0.001 degrees of latitude is about 111 m.
const fix = { lat: 0, lng: 0 }

test('overlapping circles give both in inside', () => {
  const { inside } = pickRoom([room('a', 0.0005, 100), room('b', -0.0005, 100)], fix, 5)
  assert.deepEqual(inside.map((r) => r.id).sort(), ['a', 'b'])
})

test('a fix outside every circle has no inside and the closest room as nearest', () => {
  const { inside, nearest } = pickRoom([room('far', 0.01, 50), room('near', 0.005, 50)], fix, 5)
  assert.deepEqual(inside, [])
  assert.equal(nearest?.id, 'near')
})

test('an empty list has no nearest', () => {
  assert.deepEqual(pickRoom([], fix, 5), { inside: [], nearest: null, ranked: [] })
})

test('ranked lists every room nearest first with its distance', () => {
  const { ranked } = pickRoom([room('far', 0.01, 50), room('near', 0.005, 50)], fix, 5)
  assert.deepEqual(
    ranked.map((r) => r.room.id),
    ['near', 'far'],
  )
  assert.ok(ranked[0].distanceM > 500 && ranked[0].distanceM < ranked[1].distanceM)
})
