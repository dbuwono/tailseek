import { MAX_ACCURACY_M, isInside, type JoinError, type LatLng } from '@tailseek/sdk'

import { iso } from '../http'

export type Fix = LatLng & { accuracyM: number; mocked: boolean }
export type JoinRoom = { center: LatLng; radiusM: number; closesAt: string }

const METERS_PER_RADIAN = 6_371_000
const RAD = Math.PI / 180

/** Check closing time first because the sweep may not have caught up. */
export function checkJoin(fix: Fix, room: JoinRoom, now: number): JoinError | null {
  if (iso(now) >= room.closesAt) return 'room_closed'
  if (fix.mocked) return 'mocked_location'
  if (fix.accuracyM > MAX_ACCURACY_M) return 'coarse_location'
  if (!isInside(fix, room.center, room.radiusM, fix.accuracyM)) return 'outside_radius'
  return null
}

/** Wrap longitude differences so rooms near the antimeridian get local offsets. */
export function offsetM(center: LatLng, p: LatLng): { dxM: number; dyM: number } {
  const dLng = ((p.lng - center.lng + 540) % 360) - 180
  return {
    dxM: dLng * RAD * METERS_PER_RADIAN * Math.cos(center.lat * RAD),
    dyM: (p.lat - center.lat) * RAD * METERS_PER_RADIAN,
  }
}
