import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toBbox } from './map-bbox.ts'

test('a small view gives its centre cell and the 8 around it', () => {
  assert.deepEqual(toBbox([106.7992 - 0.001, -6.2256 - 0.001, 106.7992, -6.2256]), [106.6, -6.4, 106.9, -6.1])
})

test('a view that crosses a cell edge gives the same box as one inside the centre cell', () => {
  const inside = toBbox([106.72, -6.28, 106.74, -6.26])
  assert.deepEqual(toBbox([106.745, -6.28, 106.765, -6.26]), inside)
  assert.deepEqual(toBbox([106.7, -6.28, 106.72, -6.26]), inside)
})

test('a view that crosses a corner gives the same box for every user position in the centre cell', () => {
  const inside = toBbox([106.72, -6.28, 106.74, -6.26])
  assert.deepEqual(toBbox([106.7, -6.3, 106.72, -6.28]), inside)
  assert.deepEqual(toBbox([106.76, -6.24, 106.78, -6.22]), inside)
})

test('a view wider than the block is snapped outward', () => {
  assert.deepEqual(toBbox([106.55, -6.45, 107.05, -5.95]), [106.5, -6.5, 107.1, -5.9])
})

test('a box already on the grid stays inside its block', () => {
  assert.deepEqual(toBbox([106.7, -6.3, 106.8, -6.2]), [106.6, -6.4, 106.9, -6.1])
})

test('clamps a zoomed-out view to the world', () => {
  assert.deepEqual(toBbox([-250, -95, 250, 95]), [-180, -90, 180, 90])
})

test('a view with nothing left, or not finite, is null', () => {
  assert.equal(toBbox([170, 0, 170, 1]), null)
  assert.equal(toBbox([180, 0, 200, 1]), null)
  assert.equal(toBbox([0, 0, Number.NaN, 1]), null)
})
