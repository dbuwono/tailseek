import assert from 'node:assert/strict'
import test from 'node:test'

// The node test runner cannot load the sdk index, so the geo file is imported directly.
import { distanceM } from '../../../../../packages/sdk/src/geo.ts'
import { circlePolygon } from './circle-polygon.ts'

const center = { lat: -6.2, lng: 106.8 }

test('the ring is closed and has steps + 1 points', () => {
  const ring = circlePolygon(center, 250, 48).coordinates[0]
  assert.equal(ring.length, 49)
  assert.deepEqual(ring[0], ring[48])
})

test('every point is within 1% of the radius', () => {
  for (const [lng, lat] of circlePolygon(center, 250).coordinates[0]) {
    assert.ok(Math.abs(distanceM(center, { lat, lng }) - 250) <= 2.5)
  }
})

test('coordinates are [lng, lat]', () => {
  const [lng, lat] = circlePolygon(center, 250).coordinates[0][0]
  assert.ok(Math.abs(lng - 106.8) < 0.01)
  assert.ok(Math.abs(lat + 6.2) < 0.01)
})
