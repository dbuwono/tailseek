import assert from 'node:assert/strict'
import test from 'node:test'

import { gridToPaths, joinGlyphs } from './pixel-grid.ts'

test('one path per colour, empty cells skipped', () => {
  const paths = gridToPaths(['ab.', '.a.'], { a: '#111111', b: '#222222' })
  assert.deepEqual(paths, [
    { d: 'M0 0h1v1h-1zM1 1h1v1h-1z', fill: '#111111' },
    { d: 'M1 0h1v1h-1z', fill: '#222222' },
  ])
})

test('characters without a colour are left out', () => {
  assert.deepEqual(gridToPaths(['xa'], { a: '#111111' }), [{ d: 'M1 0h1v1h-1z', fill: '#111111' }])
})

test('glyphs are joined with one empty column', () => {
  assert.deepEqual(
    joinGlyphs([
      ['#', '#'],
      ['##', '.#'],
    ]),
    ['#.##', '#..#'],
  )
})
