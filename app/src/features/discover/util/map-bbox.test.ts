import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toBbox } from './map-bbox.ts'

test('snaps outward to the 0.1 degree grid', () => {
  assert.deepEqual(toBbox([106.7992 - 0.001, -6.2256 - 0.001, 106.7992, -6.2256]), [106.7, -6.3, 106.8, -6.2])
})

test('a pan inside one cell gives the same box', () => {
  assert.deepEqual(toBbox([106.71, -6.29, 106.79, -6.21]), toBbox([106.72, -6.28, 106.78, -6.22]))
})

test('a box already on the grid stays put', () => {
  assert.deepEqual(toBbox([106.7, -6.3, 106.8, -6.2]), [106.7, -6.3, 106.8, -6.2])
})

test('clamps a zoomed-out view to the world', () => {
  assert.deepEqual(toBbox([-250, -95, 250, 95]), [-180, -90, 180, 90])
})

test('a view with nothing left, or not finite, is null', () => {
  assert.equal(toBbox([170, 0, 170, 1]), null)
  assert.equal(toBbox([180, 0, 200, 1]), null)
  assert.equal(toBbox([0, 0, Number.NaN, 1]), null)
})

test('the box depends only on the cells the view touches, not where in them it sits', () => {
  assert.deepEqual(toBbox([106.701, -6.299, 106.702, -6.298]), [106.7, -6.3, 106.8, -6.2])
  assert.deepEqual(toBbox([106.798, -6.202, 106.799, -6.201]), [106.7, -6.3, 106.8, -6.2])
})
