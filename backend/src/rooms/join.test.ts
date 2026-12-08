import { expect, test } from 'bun:test'

import { checkJoin, offsetM } from './join'

const now = Date.parse('2026-12-09T10:00:00Z')
const later = new Date(now + 3_600_000).toISOString()
const center = { lat: -6.2, lng: 106.8166 }
const METERS_PER_DEGREE = 111_194.93
const at = (metersNorth: number) => ({ lat: center.lat + metersNorth / METERS_PER_DEGREE, lng: center.lng })
const room = { center, radiusM: 50, closesAt: later }

test('join check order and indoor rule', () => {
  expect(checkJoin({ ...at(80), accuracyM: 40, mocked: false }, room, now)).toBeNull()
  expect(checkJoin({ ...at(80), accuracyM: 20, mocked: false }, room, now)).toBe('outside_radius')
  expect(checkJoin({ ...at(10), accuracyM: 101, mocked: false }, room, now)).toBe('coarse_location')
  expect(checkJoin({ ...at(10), accuracyM: 5, mocked: true }, room, now)).toBe('mocked_location')
  expect(
    checkJoin({ ...at(10), accuracyM: 5, mocked: false }, { ...room, closesAt: new Date(now).toISOString() }, now),
  ).toBe('room_closed')
})

test('a room past closesAt wins over every location error', () => {
  const closed = { ...room, closesAt: new Date(now - 1).toISOString() }
  expect(checkJoin({ ...at(900), accuracyM: 500, mocked: true }, closed, now)).toBe('room_closed')
})

test('offsetM gives meters east and north of the center', () => {
  const north = offsetM(center, at(100))
  expect(north.dyM).toBeCloseTo(100, 0)
  expect(north.dxM).toBeCloseTo(0, 5)
  const east = offsetM(center, { lat: center.lat, lng: center.lng + 0.001 })
  expect(east.dxM).toBeGreaterThan(110)
  expect(east.dxM).toBeLessThan(111)
  expect(east.dyM).toBeCloseTo(0, 5)
})

test('offsetM wraps at the antimeridian', () => {
  const offset = offsetM({ lat: 0, lng: 179.9995 }, { lat: 0, lng: -179.9995 })
  expect(offset.dxM).toBeCloseTo(111.19, 1)
})
