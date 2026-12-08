import { MAX_ACCURACY_M, isInside, type JoinError, type LatLng } from '@tailseek/sdk'

import { iso } from '../http'

export type Fix = LatLng & { accuracyM: number; mocked: boolean }
export type JoinRoom = { center: LatLng; radiusM: number; closesAt: string; closedAt: string | null }

const METERS_PER_RADIAN = 6_371_000
const RAD = Math.PI / 180

/**
 * The join check, in the spec order: a closed room first, then a mocked fix, then a coarse fix, then the distance. A
 * room is closed from `closesAt` on, even before the sweep sets `closedAt`.
 */
export function checkJoin(fix: Fix, room: JoinRoom, now: number): JoinError | null {
  if (room.closedAt !== null || iso(now) >= room.closesAt) return 'room_closed'
  if (fix.mocked) return 'mocked_location'
  if (fix.accuracyM > MAX_ACCURACY_M) return 'coarse_location'
  if (!isInside(fix, room.center, room.radiusM, fix.accuracyM)) return 'outside_radius'
  return null
}

/** Meters east (`dxM`) and north (`dyM`) of the center. A flat projection is exact enough inside 500 m. */
export function offsetM(center: LatLng, p: LatLng): { dxM: number; dyM: number } {
  return {
    dxM: (p.lng - center.lng) * RAD * METERS_PER_RADIAN * Math.cos(center.lat * RAD),
    dyM: (p.lat - center.lat) * RAD * METERS_PER_RADIAN,
  }
}
