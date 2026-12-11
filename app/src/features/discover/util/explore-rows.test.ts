import assert from 'node:assert/strict'
import { test } from 'node:test'

import { exploreRows, nearestRows } from './explore-rows.ts'

const room = (id: string, lat: number, radiusM = 100) => ({
  description: null,
  id,
  lat,
  lng: 0,
  memberCount: 1,
  name: id,
  radiusM,
  topToken: null,
})
const ids = (rows: { room: { id: string } }[]) => rows.map((r) => r.room.id)

test('the map rooms you are inside go first and leave the paged list', () => {
  const inside = room('in', 0.0001, 500)
  const paged = [room('new', 0.02), inside, room('old', 0.005)]
  const rows = exploreRows(paged, [inside, room('map-far', 0.5)], { lat: 0, lng: 0 }, 0)
  assert.deepEqual(ids(rows), ['in', 'new', 'old'])
  assert.deepEqual(
    rows.map((r) => r.inside),
    [true, false, false],
  )
})

test('a paged room the map also loaded shows the map head count, so the list and the pin agree', () => {
  const stale = { ...room('a', 0.02), memberCount: 5 }
  const polled = { ...room('a', 0.02), memberCount: 4 }
  for (const fix of [{ lat: 0, lng: 0 }, null]) {
    const rows = exploreRows([stale, room('b', 0.03)], [polled], fix, 0)
    assert.deepEqual(
      rows.map((r) => r.room.memberCount),
      [4, 1],
    )
  }
})

test('the paged order is kept and distances are labels only', () => {
  const rows = exploreRows([room('far', 0.02), room('near', 0.005)], [], { lat: 0, lng: 0 }, 0)
  assert.deepEqual(ids(rows), ['far', 'near'])
  assert.ok(rows.every((r) => r.distanceM !== null))
})

test('a paged room you are inside is marked inside even when the map never saw it', () => {
  const rows = exploreRows([room('a', 0.02), room('in', 0.0001, 500)], [], { lat: 0, lng: 0 }, 0)
  assert.deepEqual(ids(rows), ['a', 'in'])
  assert.equal(rows[1].inside, true)
})

test('with no fix the order is the paged order and none are inside', () => {
  const rows = exploreRows([room('a', 0), room('b', 0)], [room('a', 0)], null, 0)
  assert.deepEqual(ids(rows), ['a', 'b'])
  assert.ok(rows.every((r) => r.distanceM === null && !r.inside))
})

test('the nearest rows: inside first, then by distance, and no more than asked', () => {
  const rows = exploreRows(
    [room('far', 0.02), room('mid', 0.01), room('in', 0.0001, 500), room('near', 0.005)],
    [],
    { lat: 0, lng: 0 },
    0,
  )
  assert.deepEqual(ids(nearestRows(rows, 3)), ['in', 'near', 'mid'])
  assert.deepEqual(ids(nearestRows(rows, 10)), ['in', 'near', 'mid', 'far'])
  assert.deepEqual(nearestRows([], 3), [])
})

test('the nearest rows: with no fix the newest come first, in list order', () => {
  const rows = exploreRows([room('a', 0.02), room('b', 0), room('c', 0.01), room('d', 0)], [], null, 0)
  assert.deepEqual(ids(nearestRows(rows, 3)), ['a', 'b', 'c'])
})
