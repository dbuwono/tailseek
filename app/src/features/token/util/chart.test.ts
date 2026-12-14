import assert from 'node:assert/strict'
import { test } from 'node:test'

import { areaPath, chartXY, headlineChangePct, linePath, nearestIndex, scrubDate, seriesChangePct } from './chart.ts'

const POINTS = [
  [0, 10],
  [1000, 20],
  [4000, 15],
] as const

test('points sit by time across the width and by price between the pads', () => {
  const { xs, ys } = chartXY(POINTS, 400, 100, 10)
  assert.deepEqual(xs, [0, 100, 400])
  assert.deepEqual(ys, [90, 10, 50])
})

test('a flat series runs through the middle, and one point sits in the centre', () => {
  assert.deepEqual(
    chartXY(
      [
        [0, 5],
        [10, 5],
      ],
      100,
      60,
    ).ys,
    [30, 30],
  )
  assert.deepEqual(chartXY([[7, 5]], 100, 60), { xs: [50], ys: [30] })
  assert.deepEqual(chartXY([], 100, 60), { xs: [], ys: [] })
})

test('the line passes through every point with level control points, and the area closes at the bottom', () => {
  const line = linePath([0, 100, 400], [90, 10, 50])
  assert.equal(line, 'M0 90C50 90 50 10 100 10C250 10 250 50 400 50')
  assert.equal(areaPath(line, [0, 100, 400], 100), `${line}L400 100L0 100Z`)
  assert.equal(linePath([], []), '')
  assert.equal(areaPath('', [], 100), '')
})

test('the nearest point to a finger, also off both ends', () => {
  const xs = [0, 100, 400]
  assert.equal(nearestIndex(xs, -20), 0)
  assert.equal(nearestIndex(xs, 49), 0)
  assert.equal(nearestIndex(xs, 51), 1)
  assert.equal(nearestIndex(xs, 260), 2)
  assert.equal(nearestIndex(xs, 999), 2)
  assert.equal(nearestIndex([5], 80), 0)
  assert.equal(nearestIndex([], 80), -1)
})

test('the change runs from the first point to the scrubbed one', () => {
  assert.equal(seriesChangePct(POINTS), 50)
  assert.equal(seriesChangePct(POINTS, 1), 100)
  assert.equal(seriesChangePct(POINTS, 0), 0)
  assert.equal(seriesChangePct([[0, 10]]), null)
  assert.equal(seriesChangePct([]), null)
})

test('the scrub date is as fine as its range', () => {
  const at = new Date(2026, 10, 12, 14, 5).getTime()
  assert.equal(scrubDate(at, '24h'), '14:05')
  assert.equal(scrubDate(at, '7d'), '12 Nov, 14:05')
  assert.equal(scrubDate(at, '30d'), '12 Nov, 14:05')
  assert.equal(scrubDate(at, '1y'), '12 Nov 2026')
})

test('the headline change is the market figure for its range, and the line elsewhere', () => {
  const market = { change24hPct: -1.1, change7dPct: -7.8, change30dPct: null }
  assert.equal(headlineChangePct('24h', market, POINTS), -1.1)
  assert.equal(headlineChangePct('7d', market, POINTS), -7.8)
  assert.equal(headlineChangePct('30d', market, POINTS), 50)
  assert.equal(headlineChangePct('1y', market, POINTS), 50)
  assert.equal(headlineChangePct('24h', null, POINTS), 50)
})
