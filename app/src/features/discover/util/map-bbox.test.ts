import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toBbox } from './map-bbox.ts'

test('rounds to 3 decimals', () => {
  assert.deepEqual(toBbox([106.70041, -6.30049, 106.9, -6.1]), [106.7, -6.3, 106.9, -6.1])
})

test('clamps a zoomed-out view to the world', () => {
  assert.deepEqual(toBbox([-250, -95, 250, 95]), [-180, -90, 180, 90])
})

test('a view with nothing left, or not finite, is null', () => {
  assert.equal(toBbox([170, 0, 170, 1]), null)
  assert.equal(toBbox([180, 0, 200, 1]), null)
  assert.equal(toBbox([0, 0, Number.NaN, 1]), null)
})
