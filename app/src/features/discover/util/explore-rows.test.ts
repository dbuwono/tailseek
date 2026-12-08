import assert from 'node:assert/strict'
import { test } from 'node:test'

import { exploreRows } from './explore-rows.ts'

const room = (id: string, lat: number, memberCount: number, radiusM = 100) => ({
  id,
  lat,
  lng: 0,
  memberCount,
  name: id,
  radiusM,
})

test('inside rooms come first, then by distance', () => {
  const rooms = [room('far', 0.02, 1), room('near', 0.005, 1), room('in', 0.0001, 1, 500)]
  const rows = exploreRows(rooms, { lat: 0, lng: 0 }, 0)
  assert.deepEqual(
    rows.map((r) => r.room.id),
    ['in', 'near', 'far'],
  )
  assert.deepEqual(
    rows.map((r) => r.inside),
    [true, false, false],
  )
})

test('with no fix the fullest room is first and none are inside', () => {
  const rows = exploreRows([room('a', 0, 2), room('b', 0, 9)], null, 0)
  assert.deepEqual(
    rows.map((r) => r.room.id),
    ['b', 'a'],
  )
  assert.ok(rows.every((r) => r.distanceM === null && !r.inside))
})
