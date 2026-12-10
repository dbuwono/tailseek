import assert from 'node:assert/strict'
import test from 'node:test'

import { radarAngle, radarPick, radarRing, spreadAngles } from './people-radar.ts'

const TAU = Math.PI * 2
const person = (address: string, common = 0, waved = false) => ({ address, common, waved })
const crowd = (n: number, common = 0, prefix = 'p') =>
  Array.from({ length: n }, (_, i) => person(`${prefix}${i}`, common))

/** The smallest distance between two neighbours on the circle. */
function smallestGap(angles: readonly number[]): number {
  const sorted = [...angles].sort((a, b) => a - b)
  return Math.min(...sorted.map((a, i) => (sorted[(i + 1) % sorted.length]! - a + TAU) % TAU || TAU))
}

test('a wave or 3 tokens in common is a best match, 1 or 2 is some, none is the room', () => {
  assert.equal(radarRing(person('a', 3)), 'best')
  assert.equal(radarRing(person('a', 0, true)), 'best')
  assert.equal(radarRing(person('a', 2)), 'some')
  assert.equal(radarRing(person('a', 1)), 'some')
  assert.equal(radarRing(person('a', 0)), 'room')
})

test('a small room shows everyone and no +N', () => {
  const people = [person('a', 4), person('b', 1), person('c'), person('d', 0, true)]
  const { best, dots, more, room, some } = radarPick(people)
  assert.deepEqual(
    best.map((p) => p.address),
    ['d', 'a'],
  )
  assert.deepEqual(
    some.map((p) => p.address),
    ['b'],
  )
  assert.deepEqual(
    room.map((p) => p.address),
    ['c'],
  )
  assert.equal(dots.length, 0)
  assert.equal(more, 0)
})

test('a small room with nobody in common shows faces on the outer ring', () => {
  const { best, dots, more, room, some } = radarPick(crowd(10))
  assert.deepEqual([best.length, some.length, room.length, dots.length, more], [0, 0, 10, 0, 0])
})

test('past 10 people with nothing in common, the outer ring turns to dots', () => {
  const { dots, more, room } = radarPick(crowd(11))
  assert.deepEqual([room.length, dots.length, more], [0, 11, 0])
})

test('a crowd is capped at 12 faces and 24 dots, the rest is the +N', () => {
  const people = [...crowd(20, 5, 'b'), ...crowd(300, 1, 's'), ...crowd(2000, 0, 'r')]
  const { best, dots, more, some } = radarPick(people)
  assert.equal(best.length, 5)
  assert.equal(some.length, 7)
  assert.equal(dots.length, 24)
  assert.equal(more, 2320 - 36)
  // Best matches past the 5 take the next faces, before anyone with less in common.
  assert.ok(some.every((p) => p.common === 5))
  assert.equal(new Set([...best, ...some, ...dots].map((p) => p.address)).size, 36)
})

test('a wave comes before any number of tokens in common', () => {
  const { best } = radarPick([...crowd(9, 9), person('waver', 0, true)])
  assert.equal(best[0]!.address, 'waver')
})

test('the pick does not depend on the order people arrive in', () => {
  const people = [...crowd(8, 4, 'b'), ...crowd(30, 2, 's'), ...crowd(60, 0, 'r')]
  const names = (pick: ReturnType<typeof radarPick>) =>
    [pick.best, pick.some, pick.dots].map((r) => r.map((p) => p.address))
  assert.deepEqual(names(radarPick([...people].reverse())), names(radarPick(people)))
})

test('the angle of an address is stable and inside the circle', () => {
  assert.equal(radarAngle('rina.skr'), radarAngle('rina.skr'))
  for (const p of crowd(50)) assert.ok(radarAngle(p.address) >= 0 && radarAngle(p.address) < TAU)
})

test('angles on a ring keep the minimum gap, also across the wrap', () => {
  for (const n of [2, 5, 12, 24]) {
    const gap = TAU / n / 1.2
    const angles = spreadAngles(
      crowd(n).map((p) => p.address),
      gap,
    )
    assert.equal(angles.length, n)
    assert.ok(smallestGap(angles) >= gap - 1e-9, `${n} people keep ${gap}`)
    assert.ok(angles.every((a) => a >= 0 && a < TAU))
  }
})

test('people who already have room keep their hashed angle', () => {
  const addresses = crowd(3).map((p) => p.address)
  spreadAngles(addresses, 0).forEach((a, i) => assert.ok(Math.abs(a - radarAngle(addresses[i]!)) < 1e-9))
  assert.ok(Math.abs(spreadAngles(['solo'], 1)[0]! - radarAngle('solo')) < 1e-9)
  assert.deepEqual(spreadAngles([], 1), [])
})

test('more people than fit share the ring equally', () => {
  const angles = spreadAngles(
    crowd(10).map((p) => p.address),
    TAU,
  )
  assert.ok(Math.abs(smallestGap(angles) - TAU / 10) < 1e-9)
})

test('the spread is the same whatever order the addresses come in', () => {
  const addresses = crowd(9).map((p) => p.address)
  const forward = spreadAngles(addresses, 0.5)
  const backward = spreadAngles([...addresses].reverse(), 0.5).reverse()
  forward.forEach((a, i) => assert.ok(Math.abs(a - backward[i]!) < 1e-9))
})
