import assert from 'node:assert/strict'
import test from 'node:test'

import {
  type Disc,
  faceBadges,
  faceCircles,
  type FaceLook,
  labelCircles,
  placeRing,
  radarPick,
  radarRing,
} from './people-radar.ts'

const TAU = Math.PI * 2
const person = (address: string, common = 0, waved = false) => ({ address, common, waved })
const crowd = (n: number, common = 0, prefix = 'p') =>
  Array.from({ length: n }, (_, i) => person(`${prefix}${i}`, common))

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

const orb = (size = 44, extra: Partial<FaceLook> = {}): FaceLook => ({
  coin: 18,
  coins: 2,
  met: false,
  more: 1,
  size,
  verified: true,
  waved: false,
  ...extra,
})
const faces = (n: number, look = orb()) => crowd(n).map((p) => ({ address: p.address, look }))

/** The least clear space between any two of the groups of circles. */
function leastRoom(groups: readonly (readonly Disc[])[]): number {
  let least = Infinity
  groups.forEach((a, i) =>
    groups.slice(i + 1).forEach((b) => {
      for (const p of a) for (const q of b) least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y) - p.r - q.r)
    }),
  )
  return least
}

const BEST = { between: 8, label: 66, r: 72 }

test('a ring spreads its faces evenly, whatever order they come in', () => {
  const people = faces(4)
  const spots = placeRing(people, BEST, [])
  const angles = spots.map((s) => s.angle).sort((a, b) => a - b)
  angles.forEach((a, i) => assert.ok(Math.abs(((angles[(i + 1) % 4]! - a + TAU) % TAU) - TAU / 4) < 1e-9))
  const reversed = placeRing([...people].reverse(), BEST, []).reverse()
  spots.forEach((s, i) => assert.ok(Math.abs(s.angle - reversed[i]!.angle) < 1e-9))
})

test('up to 5 badged best matches keep the gap from each other, the centre orb and the ring label', () => {
  const me: Disc = { r: 26, x: 0, y: 0 }
  const label = labelCircles(BEST.r, BEST.label)
  for (const n of [1, 2, 3, 4, 5])
    for (const prefix of ['a', 'b', 'c']) {
      const people = crowd(n, 0, prefix).map((p) => ({ address: p.address, look: orb() }))
      const spots = placeRing(people, BEST, [me, ...label])
      const covers = people.map((p, i) => faceCircles(p.look, spots[i]!))
      assert.ok(leastRoom([[me, ...label], ...covers]) >= BEST.between - 1e-9, `${n} best matches`)
    }
})

test('the coins hug the rim on the side away from you, and the pill sits flush after them', () => {
  for (const angle of [0, 1, 2.5, 4, 5.5]) {
    const badges = faceBadges(orb(), angle)
    for (const b of badges.filter((b) => b.kind === 'coin' || b.kind === 'more'))
      assert.ok(b.x * Math.cos(angle) + b.y * Math.sin(angle) > 0)
    const [first, second, pill] = badges
    assert.ok(Math.abs(Math.hypot(first!.x, first!.y) - (22 + 3)) < 1e-9)
    assert.ok(Math.abs(Math.hypot(second!.x - first!.x, second!.y - first!.y) - 12) < 0.2)
    const gap = Math.hypot(pill!.x - second!.x, pill!.y - second!.y) - 9 - pill!.w / 2
    assert.ok(gap < 0.5, `pill gap ${gap}`)
  }
})

test('a crowd too big for its ring still gets even spacing', () => {
  const spots = placeRing(faces(12, orb(38)), { between: 8, label: 92, r: 70 }, [])
  const angles = spots.map((s) => s.angle).sort((a, b) => a - b)
  const gaps = angles.map((a, i) => (angles[(i + 1) % 12]! - a + TAU) % TAU)
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < TAU / 12 + 1e-9)
})
