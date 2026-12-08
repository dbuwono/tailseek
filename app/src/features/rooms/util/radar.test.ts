import assert from 'node:assert/strict'
import test from 'node:test'

import type { VisibleMember } from '@tailseek/sdk'

import { backoffMs, pinPlace, radarPlaces, ringPlaces } from './radar.ts'

const member = (address: string, preset: 'open' | 'social', pinOn = true): VisibleMember => ({
  address,
  pinOn,
  holdings: [],
  preset,
  verified: false,
})

test('backoff: 1, 2, 4, 8, 16, then 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
})

test('ring: address order, even spacing, same spots when the input order changes', () => {
  const a = ringPlaces(['c', 'a', 'b', 'd'])
  const b = ringPlaces(['d', 'b', 'a', 'c'])
  assert.deepEqual([...a.keys()], ['a', 'b', 'c', 'd'])
  assert.deepEqual(a.get('b'), b.get('b'))
  const angle = (k: string) => Math.atan2(a.get(k)!.y, a.get(k)!.x)
  assert.ok(Math.abs(angle('b') - angle('a') - Math.PI / 2) < 1e-9)
})

test('pin: scaled to the radius, north is up, clamped inside the circle', () => {
  assert.deepEqual(pinPlace(50, 0, 100), { x: 0.5, y: 0 })
  assert.equal(pinPlace(0, 50, 100).y, -0.5)
  const far = pinPlace(1000, 1000, 100)
  assert.ok(Math.hypot(far.x, far.y) <= 0.92 + 1e-9)
  assert.ok(far.x > 0 && far.y < 0)
})

test('places: pinned Open members use the pin, others the ring', () => {
  const places = radarPlaces(
    [member('a', 'open'), member('b', 'open'), member('c', 'social')],
    { a: { dxM: 10, dyM: 0 }, c: { dxM: 99, dyM: 99 } },
    100,
  )
  assert.deepEqual(places.get('a'), { x: 0.1, y: 0 })
  assert.deepEqual(places.get('b'), ringPlaces(['b', 'c']).get('b'))
  assert.deepEqual(places.get('c'), ringPlaces(['b', 'c']).get('c'))
})

test('places: an Open member whose pin is off or absent goes to the ring, even with an old pin', () => {
  const off = member('a', 'open', false)
  const absent: VisibleMember = { address: 'b', holdings: [], preset: 'open', verified: false }
  const places = radarPlaces([off, absent], { a: { dxM: 10, dyM: 0 }, b: { dxM: 10, dyM: 0 } }, 100)
  assert.deepEqual(places.get('a'), ringPlaces(['a', 'b']).get('a'))
  assert.deepEqual(places.get('b'), ringPlaces(['a', 'b']).get('b'))
})
