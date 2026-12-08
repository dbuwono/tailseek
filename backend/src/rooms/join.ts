import { MAX_ACCURACY_M, isInside, type JoinError, type LatLng } from '@tailseek/sdk'

import { iso } from '../http'

export type Fix = LatLng & { accuracyM: number; mocked: boolean }
export type JoinRoom = { center: LatLng; radiusM: number; closesAt: string }

const METERS_PER_RADIAN = 6_371_000
const RAD = Math.PI / 180

/**
 * The join check of a room that still has its center, in the spec order: past `closesAt` first (the sweep may not
 * have run yet), then a mocked fix, then a coarse fix, then the distance. A room whose center is gone is closed; the
 * caller answers that before it calls this.
 */
export function checkJoin(fix: Fix, room: JoinRoom, now: number): JoinError | null {
  if (iso(now) >= room.closesAt) return 'room_closed'
  if (fix.mocked) return 'mocked_location'
  if (fix.accuracyM > MAX_ACCURACY_M) return 'coarse_location'
  if (!isInside(fix, room.center, room.radiusM, fix.accuracyM)) return 'outside_radius'
  return null
}

/**
 * Meters east (`dxM`) and north (`dyM`) of the center. A flat projection is exact enough inside 500 m. The longitude
 * difference wraps at ±180, so a room on the antimeridian gets small offsets.
 */
export function offsetM(center: LatLng, p: LatLng): { dxM: number; dyM: number } {
  const dLng = ((p.lng - center.lng + 540) % 360) - 180
  return {
    dxM: dLng * RAD * METERS_PER_RADIAN * Math.cos(center.lat * RAD),
    dyM: (p.lat - center.lat) * RAD * METERS_PER_RADIAN,
  }
}
