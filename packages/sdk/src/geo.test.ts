import assert from 'node:assert/strict'
import test from 'node:test'

import { distanceM, isInside } from './geo.ts'

const center = { lat: -6.2, lng: 106.8166 }
const metresPerDegree = 111_195
const south = (m: number) => ({ lat: center.lat - m / metresPerDegree, lng: center.lng })

test('100 m south is 100 m', () => {
  assert.ok(Math.abs(distanceM(center, south(100)) - 100) < 1)
})

test('accuracy widens the radius by at most 100 m', () => {
  assert.equal(isInside(south(80), center, 50, 40), true)
  assert.equal(isInside(south(80), center, 50, 20), false)
  assert.equal(isInside(south(140), center, 50, 500), true)
  assert.equal(isInside(south(200), center, 50, 500), false)
})
